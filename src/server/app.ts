import crypto from 'crypto';
import express, { type Express, type Response } from 'express';
import { and, asc, desc, eq, gt, inArray, lt, or } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../db/index.ts';
import {
  allocations,
  auditEvents,
  changeRequests,
  faqs,
  galleryItems,
  inquiries,
  outboxEvents,
  packages,
  payments,
  quotes,
  reservations,
  spaces,
  testimonials,
  tourRequests,
  users,
  type GuestRsvpSummary,
  type RunOfShowItem,
  type VendorRecord,
} from '../db/schema.ts';
import { ensureSeeded } from '../db/seed.ts';
import { optionalAuth, requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  calculateServerEstimate,
  checkAvailability,
  computeBufferedIntervalUtc,
  getAllocationsToCreate,
  getConflictingResourceSlugs,
  reconcileExpiredHoldsTx,
  recordAuditAndOutboxTx,
} from '../services/bookingEngine.ts';
import { runEventHallChatbot, type ChatTurnMessage } from './geminiChatbot.ts';
import {
  getStandaloneCatalogPayload,
  getStandalonePublicSchedule,
  syncStandaloneUser,
} from './standaloneStore.ts';
import {
  standaloneAcceptQuote,
  standaloneAdminBlackout,
  standaloneAdminCreateQuote,
  standaloneAdminExtendHold,
  standaloneAdminManualReservation,
  standaloneAdminOverview,
  standaloneAdminRefund,
  standaloneAdminReleaseBlackout,
  standaloneAdminResolveChangeRequest,
  standaloneAdminUpdateGallery,
  standaloneAdminUpdateInquiry,
  standaloneAdminUpdateReservationStatus,
  standaloneAdminUpdateTour,
  standaloneAdminUpdateUserRole,
  standaloneAuthSync,
  standaloneAvailability,
  standaloneCancelReservation,
  standaloneChangeRequest,
  standaloneCheckoutPayment,
  standaloneChecklist,
  standaloneCreateInquiry,
  standaloneCreateTour,
  standaloneEstimate,
  standaloneIcs,
  standaloneLookupInquiry,
  standaloneMeOverview,
  standalonePlanning,
} from './standaloneHandlers.ts';

const OWNER_ADMIN_EMAIL = 'gondalzainab34@gmail.com';

async function syncUser(uid: string, email: string, fullName = '') {
  const normalizedEmail = email.trim().toLowerCase();
  const isOwnerAdmin = normalizedEmail === OWNER_ADMIN_EMAIL;

  const existing = await db.select().from(users).where(eq(users.uid, uid));
  if (existing[0]) {
    if (isOwnerAdmin && existing[0].role !== 'admin') {
      const [updated] = await db
        .update(users)
        .set({ role: 'admin', email: normalizedEmail, updatedAt: new Date() })
        .where(eq(users.uid, uid))
        .returning();
      return updated;
    }
    return existing[0];
  }

  const [created] = await db
    .insert(users)
    .values({
      uid,
      email: normalizedEmail,
      fullName: fullName || normalizedEmail.split('@')[0] || 'Guest',
      role: isOwnerAdmin ? 'admin' : 'customer',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: normalizedEmail,
        updatedAt: new Date(),
      },
    })
    .returning();
  return created;
}

function isStaffRole(role: string): boolean {
  return role === 'coordinator' || role === 'manager' || role === 'admin';
}

function isManagerOrAdmin(role: string): boolean {
  return role === 'manager' || role === 'admin';
}

function makeReqId(): string {
  return crypto.randomBytes(6).toString('hex');
}

function sendError(res: Response, status: number, message: string, details?: unknown) {
  res.status(status).json({
    error: message,
    requestId: makeReqId(),
    ...(details ? { details } : {}),
  });
}

function sanitizeText(val: unknown, maxLen = 500): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/v1/health', (_req, res) => {
    const dbConfigured = isDatabaseConfigured();
    res.json({
      ok: true,
      service: 'eventhall-api',
      dbConfigured,
      mode: dbConfigured ? 'cloudsql' : 'standalone',
    });
  });

  // Ensure catalog seed lazily on API requests (never eager on startup)
  app.use('/api', async (req: AuthRequest & { catalogFallback?: boolean }, res, next) => {
    if (!isDatabaseConfigured()) {
      next();
      return;
    }
    try {
      await ensureSeeded();
      next();
    } catch (err) {
      console.error('Database initialization error:', err);
      // Never block public catalog or public availability calendar on transient DB startup errors
      if (req.path === '/v1/catalog' || req.path === '/v1/public-schedule') {
        req.catalogFallback = true;
        next();
        return;
      }
      sendError(res, 503, 'Service temporarily unavailable while initializing venue catalog.');
    }
  });

  // ---------------------------------------------------------------------------
  // PUBLIC DISCOVERY & AVAILABILITY ENDPOINTS
  // ---------------------------------------------------------------------------
  app.get('/api/v1/catalog', async (req: AuthRequest & { catalogFallback?: boolean }, res) => {
    if (!isDatabaseConfigured() || req.catalogFallback) {
      res.json(getStandaloneCatalogPayload());
      return;
    }
    try {
      const [spaceRows, galleryRows, packageRows, faqRows, testimonialRows] = await Promise.all([
        db.select().from(spaces).where(eq(spaces.published, true)).orderBy(asc(spaces.sortOrder)),
        db.select().from(galleryItems).where(eq(galleryItems.published, true)).orderBy(asc(galleryItems.sortOrder)),
        db.select().from(packages).where(eq(packages.published, true)).orderBy(asc(packages.sortOrder)),
        db.select().from(faqs).where(eq(faqs.published, true)).orderBy(asc(faqs.sortOrder)),
        db.select().from(testimonials).where(eq(testimonials.published, true)),
      ]);

      if (spaceRows.length === 0) {
        res.json(getStandaloneCatalogPayload());
        return;
      }

      res.json({
        spaces: spaceRows,
        gallery: galleryRows,
        packages: packageRows,
        faqs: faqRows,
        testimonials: testimonialRows,
      });
    } catch (err) {
      console.error('GET /api/v1/catalog failed, serving curated venue catalog fallback:', err);
      res.json(getStandaloneCatalogPayload());
    }
  });

  app.get('/api/v1/public-schedule', async (req: AuthRequest & { catalogFallback?: boolean }, res) => {
    const spaceSlug = sanitizeText(req.query.spaceSlug, 60);
    if (!isDatabaseConfigured() || req.catalogFallback) {
      res.json(getStandalonePublicSchedule(spaceSlug || undefined));
      return;
    }
    try {
      await db.transaction(async (tx) => {
        await reconcileExpiredHoldsTx(tx);
      });

      const relevantSlugs = spaceSlug ? getConflictingResourceSlugs(spaceSlug) : null;
      const rows = relevantSlugs
        ? await db
            .select({
              resourceSlug: allocations.resourceSlug,
              eventDate: allocations.eventDate,
              allocationType: allocations.allocationType,
              bufferedStartUtc: allocations.bufferedStartUtc,
              bufferedEndUtc: allocations.bufferedEndUtc,
            })
            .from(allocations)
            .where(and(eq(allocations.active, true), inArray(allocations.resourceSlug, relevantSlugs)))
        : await db
            .select({
              resourceSlug: allocations.resourceSlug,
              eventDate: allocations.eventDate,
              allocationType: allocations.allocationType,
              bufferedStartUtc: allocations.bufferedStartUtc,
              bufferedEndUtc: allocations.bufferedEndUtc,
            })
            .from(allocations)
            .where(eq(allocations.active, true));

      res.json({ blocks: rows });
    } catch (err) {
      console.error('GET /api/v1/public-schedule failed, serving schedule fallback:', err);
      res.json(getStandalonePublicSchedule(spaceSlug || undefined));
    }
  });

  app.get('/api/v1/availability', async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneAvailability(req, res);
      return;
    }
    try {
      const spaceSlug = sanitizeText(req.query.spaceSlug, 60);
      const eventDate = sanitizeText(req.query.eventDate, 12);
      const startTime = sanitizeText(req.query.startTime, 10) || '17:00';
      const endTime = sanitizeText(req.query.endTime, 10) || '22:00';
      const layoutPreference = sanitizeText(req.query.layoutPreference, 40) || 'banquet';
      const guestCount = Number(req.query.guestCount ?? 80);

      if (!spaceSlug || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
        sendError(res, 422, 'Please provide a valid space and event date (YYYY-MM-DD).');
        return;
      }
      if (!Number.isFinite(guestCount) || guestCount < 1 || guestCount > 1000) {
        sendError(res, 422, 'Guest count must be between 1 and 1,000.');
        return;
      }

      const result = await checkAvailability({
        spaceSlug,
        eventDate,
        startTime,
        endTime,
        guestCount,
        layoutPreference,
      });

      res.json(result);
    } catch (err) {
      console.error('GET /api/v1/availability failed:', err);
      sendError(res, 422, err instanceof Error ? err.message : 'Unable to check availability.');
    }
  });

  app.post('/api/v1/estimate', async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneEstimate(req, res);
      return;
    }
    try {
      const spaceSlug = sanitizeText(req.body?.spaceSlug, 60);
      const packageSlug = sanitizeText(req.body?.packageSlug, 60) || undefined;
      const addOnIds = Array.isArray(req.body?.addOnIds)
        ? req.body.addOnIds.filter((x: unknown): x is string => typeof x === 'string').slice(0, 12)
        : [];
      const hours = Number(req.body?.hours ?? 6);

      if (!spaceSlug) {
        sendError(res, 422, 'Space selection is required for an estimate.');
        return;
      }

      const estimate = await calculateServerEstimate({
        spaceSlug,
        packageSlug,
        addOnIds,
        hours: Number.isFinite(hours) ? Math.min(18, Math.max(2, hours)) : 6,
      });

      res.json(estimate);
    } catch (err) {
      console.error('POST /api/v1/estimate failed:', err);
      sendError(res, 422, err instanceof Error ? err.message : 'Unable to compute estimate.');
    }
  });

  app.post('/api/v1/inquiries', optionalAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneCreateInquiry(req, res);
      return;
    }
    try {
      const contactName = sanitizeText(req.body?.contactName, 120);
      const contactEmail = sanitizeText(req.body?.contactEmail, 160).toLowerCase();
      const contactPhone = sanitizeText(req.body?.contactPhone, 40);
      const eventType = sanitizeText(req.body?.eventType, 80);
      const spaceSlug = sanitizeText(req.body?.spaceSlug, 60);
      const layoutPreference = sanitizeText(req.body?.layoutPreference, 40) || 'banquet';
      const packageSlug = sanitizeText(req.body?.packageSlug, 60) || null;
      const selectedAddOnIds = Array.isArray(req.body?.selectedAddOnIds)
        ? req.body.selectedAddOnIds.filter((x: unknown): x is string => typeof x === 'string').slice(0, 12)
        : [];
      const eventDate = sanitizeText(req.body?.eventDate, 12);
      const startTime = sanitizeText(req.body?.startTime, 10);
      const endTime = sanitizeText(req.body?.endTime, 10);
      const guestCount = Number(req.body?.guestCount ?? 0);
      const notes = sanitizeText(req.body?.notes, 1500);
      const marketingConsent = Boolean(req.body?.marketingConsent);
      const termsAccepted = Boolean(req.body?.termsAccepted);
      const idempotencyKey = sanitizeText(req.body?.idempotencyKey, 80) || null;

      if (!contactName || !isValidEmail(contactEmail) || !contactPhone) {
        sendError(res, 422, 'Please provide your name, a valid email address, and a phone number.');
        return;
      }
      if (!eventType || !spaceSlug || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
        sendError(res, 422, 'Event type, space selection, and date are required.');
        return;
      }
      if (!termsAccepted) {
        sendError(res, 422, 'Please accept the booking inquiry terms to proceed.');
        return;
      }
      if (!Number.isFinite(guestCount) || guestCount < 1 || guestCount > 1000) {
        sendError(res, 422, 'Guest count must be between 1 and 1,000.');
        return;
      }

      if (idempotencyKey) {
        const existing = await db
          .select()
          .from(inquiries)
          .where(eq(inquiries.idempotencyKey, idempotencyKey));
        if (existing[0]) {
          res.status(200).json({ inquiry: existing[0], duplicate: true });
          return;
        }
      }

      const availability = await checkAvailability({
        spaceSlug,
        eventDate,
        startTime,
        endTime,
        guestCount,
        layoutPreference,
      });

      if (!availability.available) {
        res.status(409).json({
          error: availability.conflictReason || 'Requested room and time window is unavailable.',
          alternatives: availability.alternatives,
          requestId: makeReqId(),
        });
        return;
      }

      const referenceCode = `INQ-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const [created] = await db.transaction(async (tx) => {
        const [inq] = await tx
          .insert(inquiries)
          .values({
            referenceCode,
            userUid: req.user?.uid ?? null,
            contactName,
            contactEmail,
            contactPhone,
            eventType,
            spaceSlug,
            layoutPreference,
            packageSlug,
            selectedAddOnIds,
            eventDate,
            startTime,
            endTime,
            guestCount,
            notes,
            marketingConsent,
            termsAccepted,
            status: 'new',
            idempotencyKey,
          })
          .returning();

        await recordAuditAndOutboxTx(
          tx,
          {
            actorEmail: contactEmail,
            actorRole: 'customer',
            entityType: 'inquiry',
            entityId: referenceCode,
            action: 'inquiry_submitted',
            afterJson: { spaceSlug, eventDate, guestCount },
          },
          {
            eventType: 'inquiry.acknowledged',
            recipientEmail: contactEmail,
            subject: `Inquiry Received (${referenceCode}) — EventHall`,
            payloadJson: {
              referenceCode,
              eventDate,
              spaceSlug,
              note: 'This request does not reserve the date until a formal quote is accepted and confirmed.',
            },
          },
        );
        return [inq];
      });

      res.status(201).json({ inquiry: created });
    } catch (err) {
      console.error('POST /api/v1/inquiries failed:', err);
      sendError(res, 500, 'Failed to submit inquiry.');
    }
  });

  app.post('/api/v1/tour-requests', async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneCreateTour(req, res);
      return;
    }
    try {
      const contactName = sanitizeText(req.body?.contactName, 120);
      const contactEmail = sanitizeText(req.body?.contactEmail, 160).toLowerCase();
      const contactPhone = sanitizeText(req.body?.contactPhone, 40);
      const spaceSlug = sanitizeText(req.body?.spaceSlug, 60);
      const preferredDate = sanitizeText(req.body?.preferredDate, 12);
      const preferredTime = sanitizeText(req.body?.preferredTime, 10);
      const eventType = sanitizeText(req.body?.eventType, 80) || 'Private Tour';
      const notes = sanitizeText(req.body?.notes, 1000);

      if (!contactName || !isValidEmail(contactEmail) || !spaceSlug || !preferredDate) {
        sendError(res, 422, 'Name, valid email, space, and preferred date are required.');
        return;
      }

      const referenceCode = `TOUR-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`;
      const [tour] = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(tourRequests)
          .values({
            referenceCode,
            contactName,
            contactEmail,
            contactPhone: contactPhone || 'Not provided',
            spaceSlug,
            preferredDate,
            preferredTime: preferredTime || '14:00',
            eventType,
            notes,
            status: 'pending',
          })
          .returning();

        await recordAuditAndOutboxTx(
          tx,
          {
            actorEmail: contactEmail,
            actorRole: 'customer',
            entityType: 'tour_request',
            entityId: referenceCode,
            action: 'tour_requested',
          },
          {
            eventType: 'tour.requested',
            recipientEmail: contactEmail,
            subject: `Private Tour Request (${referenceCode}) — EventHall`,
            payloadJson: { referenceCode, spaceSlug, preferredDate, preferredTime },
          },
        );
        return [row];
      });

      res.status(201).json({ tour });
    } catch (err) {
      console.error('POST /api/v1/tour-requests failed:', err);
      sendError(res, 500, 'Failed to submit tour request.');
    }
  });

  app.get('/api/v1/inquiries/lookup', async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneLookupInquiry(req, res);
      return;
    }
    try {
      const ref = sanitizeText(req.query.referenceCode, 40).toUpperCase();
      const email = sanitizeText(req.query.email, 160).toLowerCase();
      if (!ref || !isValidEmail(email)) {
        sendError(res, 422, 'Both reference code and matching email address are required.');
        return;
      }

      const [inq] = await db
        .select()
        .from(inquiries)
        .where(and(eq(inquiries.referenceCode, ref), eq(inquiries.contactEmail, email)));

      if (!inq) {
        sendError(res, 404, 'No matching inquiry found for that reference and email.');
        return;
      }

      const quoteRows = await db
        .select()
        .from(quotes)
        .where(eq(quotes.inquiryId, inq.id))
        .orderBy(desc(quotes.version));

      res.json({ inquiry: inq, quotes: quoteRows });
    } catch (err) {
      console.error('GET /api/v1/inquiries/lookup failed:', err);
      sendError(res, 500, 'Lookup failed.');
    }
  });

  // ---------------------------------------------------------------------------
  // AUTH & CUSTOMER SELF-SERVICE PORTAL (/api/v1/auth, /api/v1/me, /api/v1/quotes, /api/v1/payments)
  // ---------------------------------------------------------------------------
  app.post('/api/v1/auth/sync', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneAuthSync(req, res);
      return;
    }
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const name = typeof req.user!.name === 'string' ? req.user!.name : '';
      const userRecord = await syncUser(uid, email, name);
      res.json({ user: userRecord });
    } catch (err) {
      console.error('POST /api/v1/auth/sync failed:', err);
      sendError(res, 500, 'Failed to synchronize account.');
    }
  });

  app.get('/api/v1/me/overview', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneMeOverview(req, res);
      return;
    }
    try {
      const uid = req.user!.uid;
      const email = (req.user!.email ?? '').toLowerCase();
      const userRecord = await syncUser(uid, email, typeof req.user!.name === 'string' ? req.user!.name : '');

      await db.transaction(async (tx) => {
        await reconcileExpiredHoldsTx(tx);
      });

      const myInquiries = await db
        .select()
        .from(inquiries)
        .where(or(eq(inquiries.userUid, uid), eq(inquiries.contactEmail, email)))
        .orderBy(desc(inquiries.createdAt));

      const inqIds = myInquiries.map((i) => i.id);
      const myQuotes =
        inqIds.length > 0
          ? await db.select().from(quotes).where(inArray(quotes.inquiryId, inqIds)).orderBy(desc(quotes.createdAt))
          : [];

      const myReservations = await db
        .select()
        .from(reservations)
        .where(or(eq(reservations.userUid, uid), eq(reservations.customerEmail, email)))
        .orderBy(desc(reservations.createdAt));

      const resIds = myReservations.map((r) => r.id);
      const myPayments =
        resIds.length > 0
          ? await db.select().from(payments).where(inArray(payments.reservationId, resIds)).orderBy(desc(payments.createdAt))
          : [];

      const myChangeRequests =
        resIds.length > 0
          ? await db
              .select()
              .from(changeRequests)
              .where(inArray(changeRequests.reservationId, resIds))
              .orderBy(desc(changeRequests.createdAt))
          : [];

      const myMessages = await db
        .select()
        .from(outboxEvents)
        .where(eq(outboxEvents.recipientEmail, email))
        .orderBy(desc(outboxEvents.createdAt))
        .limit(20);

      res.json({
        user: userRecord,
        inquiries: myInquiries,
        quotes: myQuotes,
        reservations: myReservations,
        payments: myPayments,
        changeRequests: myChangeRequests,
        messages: myMessages,
      });
    } catch (err) {
      console.error('GET /api/v1/me/overview failed:', err);
      sendError(res, 500, 'Failed to load your event portal.');
    }
  });

  app.post('/api/v1/quotes/:id/accept', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneAcceptQuote(req, res);
      return;
    }
    try {
      const quoteId = Number(req.params.id);
      if (!Number.isInteger(quoteId) || quoteId <= 0) {
        sendError(res, 422, 'Invalid quote identifier.');
        return;
      }

      const uid = req.user!.uid;
      const email = (req.user!.email ?? '').toLowerCase();
      const userRecord = await syncUser(uid, email);

      const outcome = await db.transaction(async (tx) => {
        const [quote] = await tx.select().from(quotes).where(eq(quotes.id, quoteId));
        if (!quote) {
          return { status: 404 as const, error: 'Quote not found.' };
        }
        const [inq] = await tx.select().from(inquiries).where(eq(inquiries.id, quote.inquiryId));
        if (!inq) {
          return { status: 404 as const, error: 'Associated inquiry not found.' };
        }

        const isOwner = inq.userUid === uid || inq.contactEmail.toLowerCase() === email;
        if (!isOwner && !isStaffRole(userRecord.role)) {
          return { status: 403 as const, error: 'You do not have permission to accept this quote.' };
        }
        if (quote.status !== 'sent') {
          return {
            status: 409 as const,
            error: `This quote version (${quote.status}) can no longer be accepted. Please request a fresh quote.`,
          };
        }
        if (new Date(quote.expiresAt).getTime() <= Date.now()) {
          await tx.update(quotes).set({ status: 'expired' }).where(eq(quotes.id, quote.id));
          return {
            status: 409 as const,
            error: 'This quote has expired. Our team can issue an updated quote version.',
          };
        }

        const lockSlugs = getConflictingResourceSlugs(quote.spaceSlug).sort();
        await tx
          .select({ id: spaces.id })
          .from(spaces)
          .where(inArray(spaces.slug, lockSlugs))
          .orderBy(asc(spaces.slug))
          .for('update');

        await reconcileExpiredHoldsTx(tx);

        const [space] = await tx.select().from(spaces).where(eq(spaces.slug, quote.spaceSlug));
        if (!space) {
          return { status: 404 as const, error: 'Venue space not found.' };
        }

        const interval = computeBufferedIntervalUtc(
          quote.eventDate,
          quote.startTime,
          quote.endTime,
          space.setupBufferMinutes,
          space.cleanupBufferMinutes,
        );

        const conflicts = await tx
          .select({ id: allocations.id })
          .from(allocations)
          .where(
            and(
              eq(allocations.active, true),
              inArray(allocations.resourceSlug, lockSlugs),
              lt(allocations.bufferedStartUtc, interval.bufferedEndUtc),
              gt(allocations.bufferedEndUtc, interval.bufferedStartUtc),
            ),
          );

        if (conflicts.length > 0) {
          return {
            status: 409 as const,
            error: 'Another confirmed reservation or hold was placed on this space before acceptance. Please contact staff for alternative dates.',
          };
        }

        const now = new Date();
        const holdExpiresAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);
        const bookingRef = `EVH-${now.getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
        const balanceDueDateObj = new Date(interval.eventStartUtc.getTime() - 14 * 86400000);
        const balanceDueDate = balanceDueDateObj.toISOString().slice(0, 10);

        await tx
          .update(quotes)
          .set({ status: 'accepted', acceptedAt: now, acceptedByEmail: email })
          .where(eq(quotes.id, quote.id));

        await tx
          .update(inquiries)
          .set({ status: 'converted', updatedAt: now })
          .where(eq(inquiries.id, inq.id));

        const initialStatus = quote.depositRequiredCents > 0 ? 'held' : 'awaiting_payment';
        const [reservation] = await tx
          .insert(reservations)
          .values({
            bookingRef,
            inquiryId: inq.id,
            quoteId: quote.id,
            userUid: inq.userUid ?? uid,
            customerName: inq.contactName,
            customerEmail: inq.contactEmail,
            spaceSlug: quote.spaceSlug,
            eventType: inq.eventType,
            layoutPreference: inq.layoutPreference,
            guestCount: quote.guestCount,
            eventDate: quote.eventDate,
            startTime: quote.startTime,
            endTime: quote.endTime,
            eventStartUtc: interval.eventStartUtc,
            eventEndUtc: interval.eventEndUtc,
            bufferedStartUtc: interval.bufferedStartUtc,
            bufferedEndUtc: interval.bufferedEndUtc,
            status: initialStatus,
            holdExpiresAt,
            totalCents: quote.totalCents,
            depositDueCents: quote.depositRequiredCents,
            depositPaidCents: 0,
            balanceDueCents: quote.totalCents,
            balanceDueDate,
            policySnapshot: quote.termsSnapshot,
            checklist: [
              { id: 'c1', title: 'Complete Deposit Checkout Before Hold Expiry', dueLabel: 'Within 48 hours', completed: false },
              { id: 'c2', title: 'Approve Seating & Floor Plan Configuration', dueLabel: '21 days prior', completed: false },
              { id: 'c3', title: 'Submit Caterer Certificate of Insurance', dueLabel: '14 days prior', completed: false },
              { id: 'c4', title: 'Confirm Final Guest Count', dueLabel: '10 days prior', completed: false },
            ],
            documents: [
              { id: `qt-${quote.id}`, title: `Accepted Quote ${quote.quoteNumber}`, docType: 'contract', updatedAt: now.toISOString() },
            ],
          })
          .returning();

        const allocSlugs = getAllocationsToCreate(quote.spaceSlug);
        await tx.insert(allocations).values(
          allocSlugs.map((slug) => ({
            resourceSlug: slug,
            reservationId: reservation.id,
            allocationType: 'hold',
            eventDate: quote.eventDate,
            bufferedStartUtc: interval.bufferedStartUtc,
            bufferedEndUtc: interval.bufferedEndUtc,
            active: true,
            expiresAt: holdExpiresAt,
            createdByEmail: email,
          })),
        );

        await recordAuditAndOutboxTx(
          tx,
          {
            actorEmail: email,
            actorRole: userRecord.role,
            entityType: 'quote',
            entityId: quote.quoteNumber,
            action: 'quote_accepted_hold_created',
            afterJson: { bookingRef, holdExpiresAt: holdExpiresAt.toISOString() },
          },
          {
            eventType: 'reservation.held',
            recipientEmail: inq.contactEmail,
            subject: `48-Hour Hold Active (${bookingRef}) — Complete Deposit`,
            payloadJson: { bookingRef, holdExpiresAt: holdExpiresAt.toISOString(), depositRequiredCents: quote.depositRequiredCents },
          },
        );

        return { status: 201 as const, reservation };
      });

      if ('error' in outcome && outcome.error) {
        sendError(res, outcome.status, outcome.error);
        return;
      }

      res.status(201).json({ reservation: outcome.reservation });
    } catch (err) {
      console.error('POST /api/v1/quotes/:id/accept failed:', err);
      sendError(res, 500, 'Failed to accept quote.');
    }
  });

  app.post('/api/v1/payments/checkout', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneCheckoutPayment(req, res);
      return;
    }
    try {
      const reservationId = Number(req.body?.reservationId);
      const paymentType = req.body?.paymentType === 'balance' ? 'balance' : 'deposit';
      const idempotencyKey = sanitizeText(req.body?.idempotencyKey, 80) || makeReqId();
      const simulateOutcome = req.body?.simulateOutcome === 'failed' ? 'failed' : 'succeeded';

      if (!Number.isInteger(reservationId) || reservationId <= 0) {
        sendError(res, 422, 'Valid reservationId is required.');
        return;
      }

      const uid = req.user!.uid;
      const email = (req.user!.email ?? '').toLowerCase();
      const userRecord = await syncUser(uid, email);

      // Step 1: Create pending payment session under transactional hold & ownership checks
      const sessionOutcome = await db.transaction(async (tx) => {
        const existingPay = await tx
          .select()
          .from(payments)
          .where(eq(payments.idempotencyKey, idempotencyKey));
        if (existingPay[0]) {
          return { status: 200 as const, payment: existingPay[0], reservation: null };
        }

        const [resRow] = await tx.select().from(reservations).where(eq(reservations.id, reservationId));
        if (!resRow) {
          return { status: 404 as const, error: 'Reservation not found.' };
        }

        const isOwner = resRow.userUid === uid || resRow.customerEmail.toLowerCase() === email;
        if (!isOwner && !isStaffRole(userRecord.role)) {
          return { status: 403 as const, error: 'Forbidden.' };
        }

        await reconcileExpiredHoldsTx(tx);

        const [freshRes] = await tx.select().from(reservations).where(eq(reservations.id, reservationId));
        if (!freshRes) {
          return { status: 404 as const, error: 'Reservation not found.' };
        }

        if (paymentType === 'deposit') {
          if (freshRes.status === 'expired' || freshRes.status === 'canceled') {
            return {
              status: 409 as const,
              error: `Cannot pay deposit: reservation is ${freshRes.status}. Please request a new quote.`,
            };
          }
          if (freshRes.holdExpiresAt && freshRes.holdExpiresAt.getTime() <= Date.now() && freshRes.status === 'held') {
            return {
              status: 409 as const,
              error: 'Your 48-hour hold has expired. Staff must verify availability before payment.',
            };
          }
        }

        const amountCents =
          paymentType === 'deposit'
            ? Math.max(0, freshRes.depositDueCents - freshRes.depositPaidCents)
            : freshRes.balanceDueCents;

        if (amountCents <= 0) {
          return { status: 422 as const, error: 'No remaining amount due for this payment type.' };
        }

        const providerRef = `PAY-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        const [payment] = await tx
          .insert(payments)
          .values({
            reservationId: freshRes.id,
            providerRef,
            amountCents,
            currency: 'USD',
            paymentType,
            status: 'pending',
            idempotencyKey,
          })
          .returning();

        return { status: 201 as const, payment, reservation: freshRes };
      });

      if ('error' in sessionOutcome && sessionOutcome.error) {
        sendError(res, sessionOutcome.status, sessionOutcome.error);
        return;
      }
      if (!('payment' in sessionOutcome) || !sessionOutcome.payment) {
        sendError(res, 500, 'Payment session initialization failed.');
        return;
      }

      // Step 2: Reconcile verified settlement atomically (revalidates slot inside transaction)
      const paymentId = sessionOutcome.payment.id;
      const settlementOutcome = await db.transaction(async (tx) => {
        const [payRow] = await tx.select().from(payments).where(eq(payments.id, paymentId));
        if (!payRow) return { status: 404 as const, error: 'Payment session missing.' };

        if (payRow.status === 'succeeded') {
          const [existingRes] = await tx.select().from(reservations).where(eq(reservations.id, payRow.reservationId));
          return { status: 200 as const, payment: payRow, reservation: existingRes };
        }

        const [resRow] = await tx.select().from(reservations).where(eq(reservations.id, payRow.reservationId));
        if (!resRow) return { status: 404 as const, error: 'Reservation missing.' };

        if (simulateOutcome === 'failed') {
          const [failedPay] = await tx
            .update(payments)
            .set({ status: 'failed' })
            .where(eq(payments.id, payRow.id))
            .returning();

          await recordAuditAndOutboxTx(tx, {
            actorEmail: email,
            actorRole: userRecord.role,
            entityType: 'payment',
            entityId: payRow.providerRef,
            action: 'payment_failed_within_hold',
            reason: 'Card authorization declined; hold remains intact until expiry.',
          });
          return { status: 402 as const, error: 'Payment declined by card issuer. Your hold remains active—please retry.', payment: failedPay };
        }

        const lockSlugs = getConflictingResourceSlugs(resRow.spaceSlug).sort();
        await tx
          .select({ id: spaces.id })
          .from(spaces)
          .where(inArray(spaces.slug, lockSlugs))
          .orderBy(asc(spaces.slug))
          .for('update');

        await reconcileExpiredHoldsTx(tx);

        const [latestRes] = await tx.select().from(reservations).where(eq(reservations.id, resRow.id));
        if (!latestRes || latestRes.status === 'expired' || latestRes.status === 'canceled') {
          await tx.update(payments).set({ status: 'succeeded' }).where(eq(payments.id, payRow.id));
          await recordAuditAndOutboxTx(tx, {
            actorEmail: 'payment-webhook',
            actorRole: 'system',
            entityType: 'reservation',
            entityId: resRow.bookingRef,
            action: 'late_payment_exception_logged',
            reason: 'Payment settled after hold expiry; flagged for staff refund or alternative-date resolution without double booking.',
          });
          return {
            status: 409 as const,
            error: 'Your hold expired before settlement completed. Payment exception logged for immediate staff resolution or refund.',
          };
        }

        const [settledPay] = await tx
          .update(payments)
          .set({ status: 'succeeded' })
          .where(eq(payments.id, payRow.id))
          .returning();

        const newDepositPaid =
          payRow.paymentType === 'deposit'
            ? latestRes.depositPaidCents + payRow.amountCents
            : latestRes.depositPaidCents;
        const newBalanceDue = Math.max(0, latestRes.balanceDueCents - payRow.amountCents);
        const now = new Date();
        const updatedChecklist = latestRes.checklist.map((item) =>
          item.id === 'c1' || item.id === 'h1' ? { ...item, completed: true } : item,
        );
        const updatedDocs = [
          ...latestRes.documents,
          {
            id: `rcpt-${settledPay.id}`,
            title: `${payRow.paymentType === 'deposit' ? 'Deposit' : 'Balance'} Receipt — ${settledPay.providerRef}`,
            docType: 'receipt' as const,
            updatedAt: now.toISOString(),
          },
        ];

        const [confirmedRes] = await tx
          .update(reservations)
          .set({
            status: 'confirmed',
            depositPaidCents: newDepositPaid,
            balanceDueCents: newBalanceDue,
            holdExpiresAt: null,
            checklist: updatedChecklist,
            documents: updatedDocs,
            updatedAt: now,
          })
          .where(eq(reservations.id, latestRes.id))
          .returning();

        await tx
          .update(allocations)
          .set({ allocationType: 'confirmed', expiresAt: null })
          .where(and(eq(allocations.reservationId, latestRes.id), eq(allocations.active, true)));

        await recordAuditAndOutboxTx(
          tx,
          {
            actorEmail: email,
            actorRole: userRecord.role,
            entityType: 'reservation',
            entityId: confirmedRes.bookingRef,
            action: 'reservation_confirmed_via_payment',
            afterJson: { providerRef: settledPay.providerRef, amountCents: settledPay.amountCents },
          },
          {
            eventType: 'reservation.confirmed',
            recipientEmail: confirmedRes.customerEmail,
            subject: `Reservation Confirmed (${confirmedRes.bookingRef}) — EventHall`,
            payloadJson: {
              bookingRef: confirmedRes.bookingRef,
              eventDate: confirmedRes.eventDate,
              spaceSlug: confirmedRes.spaceSlug,
              receiptRef: settledPay.providerRef,
            },
          },
        );

        return { status: 200 as const, payment: settledPay, reservation: confirmedRes };
      });

      if ('error' in settlementOutcome && settlementOutcome.error) {
        sendError(res, settlementOutcome.status, settlementOutcome.error);
        return;
      }

      res.json({ payment: settlementOutcome.payment, reservation: settlementOutcome.reservation });
    } catch (err) {
      console.error('POST /api/v1/payments/checkout failed:', err);
      sendError(res, 500, 'Payment processing failed.');
    }
  });

  app.post('/api/v1/reservations/:id/change-requests', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneChangeRequest(req, res);
      return;
    }
    try {
      const reservationId = Number(req.params.id);
      const proposedSpaceSlug = sanitizeText(req.body?.proposedSpaceSlug, 60);
      const proposedDate = sanitizeText(req.body?.proposedDate, 12);
      const proposedStartTime = sanitizeText(req.body?.proposedStartTime, 10);
      const proposedEndTime = sanitizeText(req.body?.proposedEndTime, 10);
      const proposedGuestCount = Number(req.body?.proposedGuestCount ?? 0);
      const notes = sanitizeText(req.body?.notes, 1000);

      if (!Number.isInteger(reservationId) || !proposedSpaceSlug || !/^\d{4}-\d{2}-\d{2}$/.test(proposedDate)) {
        sendError(res, 422, 'Valid reservation, space, and proposed date are required.');
        return;
      }

      const uid = req.user!.uid;
      const email = (req.user!.email ?? '').toLowerCase();
      const userRecord = await syncUser(uid, email);

      const [resRow] = await db.select().from(reservations).where(eq(reservations.id, reservationId));
      if (!resRow) {
        sendError(res, 404, 'Reservation not found.');
        return;
      }
      if (resRow.userUid !== uid && resRow.customerEmail.toLowerCase() !== email && !isStaffRole(userRecord.role)) {
        sendError(res, 403, 'Forbidden.');
        return;
      }

      const [cr] = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(changeRequests)
          .values({
            reservationId: resRow.id,
            requestedByEmail: email,
            proposedSpaceSlug,
            proposedDate,
            proposedStartTime: proposedStartTime || resRow.startTime,
            proposedEndTime: proposedEndTime || resRow.endTime,
            proposedGuestCount: proposedGuestCount > 0 ? proposedGuestCount : resRow.guestCount,
            notes,
            status: 'pending',
          })
          .returning();

        await recordAuditAndOutboxTx(tx, {
          actorEmail: email,
          actorRole: userRecord.role,
          entityType: 'change_request',
          entityId: String(created.id),
          action: 'change_request_submitted',
          reason: 'Original reservation remains intact pending staff review.',
          afterJson: created,
        });
        return [created];
      });

      res.status(201).json({ changeRequest: cr });
    } catch (err) {
      console.error('POST /api/v1/reservations/:id/change-requests failed:', err);
      sendError(res, 500, 'Failed to submit change request.');
    }
  });

  app.post('/api/v1/reservations/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneCancelReservation(req, res);
      return;
    }
    try {
      const reservationId = Number(req.params.id);
      const reason = sanitizeText(req.body?.reason, 500);
      const policyAcknowledged = Boolean(req.body?.policyAcknowledged);

      if (!Number.isInteger(reservationId) || !policyAcknowledged || !reason) {
        sendError(res, 422, 'Cancellation reason and policy acknowledgement are required.');
        return;
      }

      const uid = req.user!.uid;
      const email = (req.user!.email ?? '').toLowerCase();
      const userRecord = await syncUser(uid, email);

      const result = await db.transaction(async (tx) => {
        const [resRow] = await tx.select().from(reservations).where(eq(reservations.id, reservationId));
        if (!resRow) return { status: 404 as const, error: 'Reservation not found.' };

        const isOwner = resRow.userUid === uid || resRow.customerEmail.toLowerCase() === email;
        if (!isOwner && !isStaffRole(userRecord.role)) {
          return { status: 403 as const, error: 'Forbidden.' };
        }
        if (resRow.status === 'canceled' || resRow.status === 'completed') {
          return { status: 409 as const, error: `Reservation is already ${resRow.status}.` };
        }

        const nextRefundStatus = resRow.depositPaidCents > 0 ? 'pending' : 'none';
        const [updated] = await tx
          .update(reservations)
          .set({
            status: 'canceled',
            cancellationReason: reason,
            refundStatus: nextRefundStatus,
            updatedAt: new Date(),
          })
          .where(eq(reservations.id, resRow.id))
          .returning();

        await tx
          .update(allocations)
          .set({ active: false })
          .where(and(eq(allocations.reservationId, resRow.id), eq(allocations.active, true)));

        await recordAuditAndOutboxTx(
          tx,
          {
            actorEmail: email,
            actorRole: userRecord.role,
            entityType: 'reservation',
            entityId: resRow.bookingRef,
            action: 'reservation_canceled',
            reason,
            beforeJson: { status: resRow.status },
            afterJson: { status: 'canceled', refundStatus: nextRefundStatus },
          },
          {
            eventType: 'reservation.canceled',
            recipientEmail: resRow.customerEmail,
            subject: `Cancellation Logged (${resRow.bookingRef}) — EventHall`,
            payloadJson: { bookingRef: resRow.bookingRef, refundStatus: nextRefundStatus, reason },
          },
        );
        return { status: 200 as const, reservation: updated };
      });

      if ('error' in result && result.error) {
        sendError(res, result.status, result.error);
        return;
      }
      res.json({ reservation: result.reservation });
    } catch (err) {
      console.error('POST /api/v1/reservations/:id/cancel failed:', err);
      sendError(res, 500, 'Failed to cancel reservation.');
    }
  });

  app.patch('/api/v1/reservations/:id/checklist', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneChecklist(req, res);
      return;
    }
    try {
      const reservationId = Number(req.params.id);
      const itemId = sanitizeText(req.body?.itemId, 40);
      const completed = Boolean(req.body?.completed);

      const uid = req.user!.uid;
      const email = (req.user!.email ?? '').toLowerCase();
      const userRecord = await syncUser(uid, email);

      const [resRow] = await db.select().from(reservations).where(eq(reservations.id, reservationId));
      if (!resRow) {
        sendError(res, 404, 'Reservation not found.');
        return;
      }
      if (resRow.userUid !== uid && resRow.customerEmail.toLowerCase() !== email && !isStaffRole(userRecord.role)) {
        sendError(res, 403, 'Forbidden.');
        return;
      }

      const nextChecklist = resRow.checklist.map((item) =>
        item.id === itemId ? { ...item, completed } : item,
      );
      const [updated] = await db
        .update(reservations)
        .set({ checklist: nextChecklist, updatedAt: new Date() })
        .where(eq(reservations.id, reservationId))
        .returning();

      res.json({ reservation: updated });
    } catch (err) {
      console.error('PATCH /api/v1/reservations/:id/checklist failed:', err);
      sendError(res, 500, 'Failed to update checklist.');
    }
  });

  app.get('/api/v1/reservations/:id/ics', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneIcs(req, res);
      return;
    }
    try {
      const reservationId = Number(req.params.id);
      const uid = req.user!.uid;
      const email = (req.user!.email ?? '').toLowerCase();
      const userRecord = await syncUser(uid, email);

      const [resRow] = await db.select().from(reservations).where(eq(reservations.id, reservationId));
      if (!resRow) {
        sendError(res, 404, 'Reservation not found.');
        return;
      }
      if (resRow.userUid !== uid && resRow.customerEmail.toLowerCase() !== email && !isStaffRole(userRecord.role)) {
        sendError(res, 403, 'Forbidden.');
        return;
      }

      const fmtIcs = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
      const icsBody = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//EventHall//Reservation//EN',
        'BEGIN:VEVENT',
        `UID:${resRow.bookingRef}@eventhall.studio`,
        `DTSTAMP:${fmtIcs(new Date())}`,
        `DTSTART:${fmtIcs(new Date(resRow.eventStartUtc))}`,
        `DTEND:${fmtIcs(new Date(resRow.eventEndUtc))}`,
        `SUMMARY:${resRow.eventType} at EventHall (${resRow.bookingRef})`,
        `DESCRIPTION:Space: ${resRow.spaceSlug} · Guests: ${resRow.guestCount} · Status: ${resRow.status}`,
        'LOCATION:EventHall Architectural Venue, 480 Elmwood Avenue',
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n');

      res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${resRow.bookingRef}.ics"`);
      res.send(icsBody);
    } catch (err) {
      console.error('GET /api/v1/reservations/:id/ics failed:', err);
      sendError(res, 500, 'Failed to generate calendar invite.');
    }
  });

  // ---------------------------------------------------------------------------
  // STAFF OPERATIONS DASHBOARD (/api/v1/admin/*)
  // ---------------------------------------------------------------------------
  app.get('/api/v1/admin/overview', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneAdminOverview(req, res);
      return;
    }
    try {
      const userRecord = await syncUser(req.user!.uid, req.user!.email ?? '');
      if (!isStaffRole(userRecord.role)) {
        sendError(res, 403, 'Staff authorization is required to view the operations dashboard.');
        return;
      }

      await db.transaction(async (tx) => {
        await reconcileExpiredHoldsTx(tx);
      });

      const [
        allInquiries,
        allQuotes,
        allReservations,
        allAllocations,
        allTours,
        allChangeRequests,
        allPayments,
        allAudit,
        allOutbox,
        allSpaces,
        allGallery,
        allUsers,
      ] = await Promise.all([
        db.select().from(inquiries).orderBy(desc(inquiries.createdAt)).limit(100),
        db.select().from(quotes).orderBy(desc(quotes.createdAt)).limit(100),
        db.select().from(reservations).orderBy(desc(reservations.createdAt)).limit(100),
        db.select().from(allocations).where(eq(allocations.active, true)).orderBy(asc(allocations.bufferedStartUtc)).limit(200),
        db.select().from(tourRequests).orderBy(desc(tourRequests.createdAt)).limit(50),
        db.select().from(changeRequests).orderBy(desc(changeRequests.createdAt)).limit(50),
        db.select().from(payments).orderBy(desc(payments.createdAt)).limit(100),
        db.select().from(auditEvents).orderBy(desc(auditEvents.createdAt)).limit(60),
        db.select().from(outboxEvents).orderBy(desc(outboxEvents.createdAt)).limit(60),
        db.select().from(spaces).orderBy(asc(spaces.sortOrder)),
        db.select().from(galleryItems).orderBy(asc(galleryItems.sortOrder)),
        db.select().from(users).orderBy(asc(users.id)),
      ]);

      res.json({
        currentUser: userRecord,
        inquiries: allInquiries,
        quotes: allQuotes,
        reservations: allReservations,
        allocations: allAllocations,
        tours: allTours,
        changeRequests: allChangeRequests,
        payments: allPayments,
        auditEvents: allAudit,
        outboxEvents: allOutbox,
        spaces: allSpaces,
        gallery: allGallery,
        users: isManagerOrAdmin(userRecord.role) ? allUsers : [],
      });
    } catch (err) {
      console.error('GET /api/v1/admin/overview failed:', err);
      sendError(res, 500, 'Failed to load staff operations overview.');
    }
  });

  app.patch('/api/v1/admin/inquiries/:id', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneAdminUpdateInquiry(req, res);
      return;
    }
    try {
      const userRecord = await syncUser(req.user!.uid, req.user!.email ?? '');
      if (!isStaffRole(userRecord.role)) {
        sendError(res, 403, 'Staff authorization required.');
        return;
      }

      const id = Number(req.params.id);
      const status = sanitizeText(req.body?.status, 30);
      const assignedStaffEmail = sanitizeText(req.body?.assignedStaffEmail, 160);
      const staffNotes = sanitizeText(req.body?.staffNotes, 2000);

      const allowed = ['new', 'reviewing', 'quoted', 'converted', 'closed'];
      if (status && !allowed.includes(status)) {
        sendError(res, 422, 'Invalid inquiry status transition.');
        return;
      }

      const [existing] = await db.select().from(inquiries).where(eq(inquiries.id, id));
      if (!existing) {
        sendError(res, 404, 'Inquiry not found.');
        return;
      }

      const [updated] = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(inquiries)
          .set({
            ...(status ? { status } : {}),
            ...(req.body?.assignedStaffEmail !== undefined ? { assignedStaffEmail } : {}),
            ...(req.body?.staffNotes !== undefined ? { staffNotes } : {}),
            updatedAt: new Date(),
          })
          .where(eq(inquiries.id, id))
          .returning();

        await recordAuditAndOutboxTx(tx, {
          actorEmail: userRecord.email,
          actorRole: userRecord.role,
          entityType: 'inquiry',
          entityId: existing.referenceCode,
          action: 'inquiry_updated',
          beforeJson: { status: existing.status, assignedStaffEmail: existing.assignedStaffEmail },
          afterJson: { status: row.status, assignedStaffEmail: row.assignedStaffEmail },
        });
        return [row];
      });

      res.json({ inquiry: updated });
    } catch (err) {
      console.error('PATCH /api/v1/admin/inquiries/:id failed:', err);
      sendError(res, 500, 'Failed to update inquiry.');
    }
  });

  app.post('/api/v1/admin/quotes', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneAdminCreateQuote(req, res);
      return;
    }
    try {
      const userRecord = await syncUser(req.user!.uid, req.user!.email ?? '');
      if (!isStaffRole(userRecord.role)) {
        sendError(res, 403, 'Staff authorization required.');
        return;
      }

      const inquiryId = Number(req.body?.inquiryId);
      const spaceSlug = sanitizeText(req.body?.spaceSlug, 60);
      const packageSlug = sanitizeText(req.body?.packageSlug, 60) || undefined;
      const addOnIds = Array.isArray(req.body?.addOnIds)
        ? req.body.addOnIds.filter((x: unknown): x is string => typeof x === 'string')
        : [];
      const eventDate = sanitizeText(req.body?.eventDate, 12);
      const startTime = sanitizeText(req.body?.startTime, 10);
      const endTime = sanitizeText(req.body?.endTime, 10);
      const guestCount = Number(req.body?.guestCount ?? 100);
      const discountCents = Math.max(0, Number(req.body?.discountCents ?? 0));
      const holdHours = Math.min(168, Math.max(12, Number(req.body?.holdHours ?? 72)));
      const termsSnapshot =
        sanitizeText(req.body?.termsSnapshot, 1000) ||
        '30% deposit required within 48 hours of acceptance. Remaining balance due 14 days before event.';

      if (!Number.isInteger(inquiryId) || !spaceSlug || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
        sendError(res, 422, 'Inquiry, space, and date are required to issue a quote.');
        return;
      }

      if (discountCents > 0 && !isManagerOrAdmin(userRecord.role)) {
        sendError(res, 403, 'Only Managers or Administrators may apply pricing overrides or discounts.');
        return;
      }

      const [inq] = await db.select().from(inquiries).where(eq(inquiries.id, inquiryId));
      if (!inq) {
        sendError(res, 404, 'Inquiry not found.');
        return;
      }

      const [space] = await db.select().from(spaces).where(eq(spaces.slug, spaceSlug));
      if (!space) {
        sendError(res, 404, 'Space not found.');
        return;
      }

      const interval = computeBufferedIntervalUtc(
        eventDate,
        startTime,
        endTime,
        space.setupBufferMinutes,
        space.cleanupBufferMinutes,
      );

      const calc = await calculateServerEstimate({
        spaceSlug,
        packageSlug,
        addOnIds,
        hours: interval.durationHours,
        discountCents,
      });

      const issuedQuote = await db.transaction(async (tx) => {
        const priorQuotes = await tx
          .select()
          .from(quotes)
          .where(eq(quotes.inquiryId, inq.id))
          .orderBy(desc(quotes.version));

        const nextVersion = (priorQuotes[0]?.version ?? 0) + 1;

        await tx
          .update(quotes)
          .set({ status: 'superseded' })
          .where(and(eq(quotes.inquiryId, inq.id), inArray(quotes.status, ['draft', 'sent'])));

        const quoteNumber = `QT-${inq.referenceCode.replace('INQ-', '')}-V${nextVersion}`;
        const expiresAt = new Date(Date.now() + holdHours * 3600000);

        const [created] = await tx
          .insert(quotes)
          .values({
            inquiryId: inq.id,
            quoteNumber,
            version: nextVersion,
            spaceSlug,
            eventDate,
            startTime,
            endTime,
            guestCount,
            lineItems: calc.lineItems,
            subtotalCents: calc.subtotalCents,
            serviceFeeCents: calc.serviceFeeCents,
            taxCents: calc.taxCents,
            discountCents: calc.discountCents,
            totalCents: calc.totalCents,
            depositRequiredCents: calc.depositRequiredCents,
            currency: 'USD',
            termsSnapshot,
            expiresAt,
            status: 'sent',
            createdByEmail: userRecord.email,
          })
          .returning();

        await tx
          .update(inquiries)
          .set({ status: 'quoted', assignedStaffEmail: userRecord.email, updatedAt: new Date() })
          .where(eq(inquiries.id, inq.id));

        await recordAuditAndOutboxTx(
          tx,
          {
            actorEmail: userRecord.email,
            actorRole: userRecord.role,
            entityType: 'quote',
            entityId: quoteNumber,
            action: 'quote_issued',
            reason: discountCents > 0 ? 'Includes manager pricing override' : 'Standard server-calculated quote',
            afterJson: { version: nextVersion, totalCents: calc.totalCents },
          },
          {
            eventType: 'quote.issued',
            recipientEmail: inq.contactEmail,
            subject: `Your EventHall Quote (${quoteNumber}) is Ready`,
            payloadJson: { quoteNumber, totalCents: calc.totalCents, expiresAt: expiresAt.toISOString() },
          },
        );

        return created;
      });

      res.status(201).json({ quote: issuedQuote });
    } catch (err) {
      console.error('POST /api/v1/admin/quotes failed:', err);
      sendError(res, 500, 'Failed to issue quote.');
    }
  });

  app.post('/api/v1/admin/reservations/manual', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneAdminManualReservation(req, res);
      return;
    }
    try {
      const userRecord = await syncUser(req.user!.uid, req.user!.email ?? '');
      if (!isStaffRole(userRecord.role)) {
        sendError(res, 403, 'Staff authorization required.');
        return;
      }

      const customerName = sanitizeText(req.body?.customerName, 120);
      const customerEmail = sanitizeText(req.body?.customerEmail, 160).toLowerCase();
      const spaceSlug = sanitizeText(req.body?.spaceSlug, 60);
      const eventType = sanitizeText(req.body?.eventType, 80);
      const layoutPreference = sanitizeText(req.body?.layoutPreference, 40) || 'banquet';
      const eventDate = sanitizeText(req.body?.eventDate, 12);
      const startTime = sanitizeText(req.body?.startTime, 10);
      const endTime = sanitizeText(req.body?.endTime, 10);
      const guestCount = Number(req.body?.guestCount ?? 80);
      const mode = req.body?.mode === 'confirmed' ? 'confirmed' : 'held';

      if (!customerName || !isValidEmail(customerEmail) || !spaceSlug || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
        sendError(res, 422, 'Customer name, valid email, space, and date are required.');
        return;
      }

      if (mode === 'confirmed' && !isManagerOrAdmin(userRecord.role)) {
        sendError(res, 403, 'Only Managers or Administrators can confirm a manual reservation directly.');
        return;
      }

      const outcome = await db.transaction(async (tx) => {
        const lockSlugs = getConflictingResourceSlugs(spaceSlug).sort();
        await tx
          .select({ id: spaces.id })
          .from(spaces)
          .where(inArray(spaces.slug, lockSlugs))
          .orderBy(asc(spaces.slug))
          .for('update');

        await reconcileExpiredHoldsTx(tx);

        const [space] = await tx.select().from(spaces).where(eq(spaces.slug, spaceSlug));
        if (!space) return { status: 404 as const, error: 'Space not found.' };
        if (guestCount > space.standingCapacity) {
          return { status: 422 as const, error: `Guest count exceeds ${space.name} maximum (${space.standingCapacity}).` };
        }

        const interval = computeBufferedIntervalUtc(
          eventDate,
          startTime,
          endTime,
          space.setupBufferMinutes,
          space.cleanupBufferMinutes,
        );

        const conflicts = await tx
          .select({ id: allocations.id })
          .from(allocations)
          .where(
            and(
              eq(allocations.active, true),
              inArray(allocations.resourceSlug, lockSlugs),
              lt(allocations.bufferedStartUtc, interval.bufferedEndUtc),
              gt(allocations.bufferedEndUtc, interval.bufferedStartUtc),
            ),
          );

        if (conflicts.length > 0) {
          return { status: 409 as const, error: 'Booking conflict: this room or combined wing is already occupied during the requested buffered window.' };
        }

        const calc = await calculateServerEstimate({ spaceSlug, hours: interval.durationHours });
        const now = new Date();
        const holdExpiresAt = mode === 'held' ? new Date(now.getTime() + 48 * 3600000) : null;
        const bookingRef = `EVH-${now.getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
        const balanceDueDate = new Date(interval.eventStartUtc.getTime() - 14 * 86400000).toISOString().slice(0, 10);

        const [reservation] = await tx
          .insert(reservations)
          .values({
            bookingRef,
            customerName,
            customerEmail,
            spaceSlug,
            eventType: eventType || 'Private Event',
            layoutPreference,
            guestCount,
            eventDate,
            startTime,
            endTime,
            eventStartUtc: interval.eventStartUtc,
            eventEndUtc: interval.eventEndUtc,
            bufferedStartUtc: interval.bufferedStartUtc,
            bufferedEndUtc: interval.bufferedEndUtc,
            status: mode,
            holdExpiresAt,
            totalCents: calc.totalCents,
            depositDueCents: calc.depositRequiredCents,
            depositPaidCents: 0,
            balanceDueCents: calc.totalCents,
            balanceDueDate,
            policySnapshot: 'Desk-issued reservation subject to standard EventHall terms.',
            checklist: [
              { id: 'c1', title: 'Confirm Deposit or Payment Arrangement', dueLabel: '48 hours', completed: mode === 'confirmed' },
              { id: 'c2', title: 'Finalize Layout & Catering Details', dueLabel: '14 days prior', completed: false },
            ],
            documents: [],
          })
          .returning();

        const allocSlugs = getAllocationsToCreate(spaceSlug);
        await tx.insert(allocations).values(
          allocSlugs.map((slug) => ({
            resourceSlug: slug,
            reservationId: reservation.id,
            allocationType: mode === 'confirmed' ? 'confirmed' : 'hold',
            eventDate,
            bufferedStartUtc: interval.bufferedStartUtc,
            bufferedEndUtc: interval.bufferedEndUtc,
            active: true,
            expiresAt: holdExpiresAt,
            createdByEmail: userRecord.email,
          })),
        );

        await recordAuditAndOutboxTx(
          tx,
          {
            actorEmail: userRecord.email,
            actorRole: userRecord.role,
            entityType: 'reservation',
            entityId: bookingRef,
            action: `manual_${mode}_created`,
            afterJson: { spaceSlug, eventDate, guestCount },
          },
          {
            eventType: `reservation.${mode}`,
            recipientEmail: customerEmail,
            subject: `EventHall ${mode === 'confirmed' ? 'Confirmation' : 'Hold'} (${bookingRef})`,
            payloadJson: { bookingRef, eventDate, spaceSlug },
          },
        );

        return { status: 201 as const, reservation };
      });

      if ('error' in outcome && outcome.error) {
        sendError(res, outcome.status, outcome.error);
        return;
      }
      res.status(201).json({ reservation: outcome.reservation });
    } catch (err) {
      console.error('POST /api/v1/admin/reservations/manual failed:', err);
      sendError(res, 500, 'Failed to create manual booking.');
    }
  });

  app.post('/api/v1/admin/blackouts', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneAdminBlackout(req, res);
      return;
    }
    try {
      const userRecord = await syncUser(req.user!.uid, req.user!.email ?? '');
      if (!isManagerOrAdmin(userRecord.role)) {
        sendError(res, 403, 'Manager or Administrator role is required to create blackout periods.');
        return;
      }

      const spaceSlug = sanitizeText(req.body?.spaceSlug, 60);
      const eventDate = sanitizeText(req.body?.eventDate, 12);
      const startTime = sanitizeText(req.body?.startTime, 10) || '08:00';
      const endTime = sanitizeText(req.body?.endTime, 10) || '18:00';
      const reason = sanitizeText(req.body?.reason, 240);

      if (!spaceSlug || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate) || !reason) {
        sendError(res, 422, 'Space, date, and blackout reason are required.');
        return;
      }

      const outcome = await db.transaction(async (tx) => {
        const lockSlugs = getConflictingResourceSlugs(spaceSlug).sort();
        await tx
          .select({ id: spaces.id })
          .from(spaces)
          .where(inArray(spaces.slug, lockSlugs))
          .orderBy(asc(spaces.slug))
          .for('update');

        await reconcileExpiredHoldsTx(tx);

        const interval = computeBufferedIntervalUtc(eventDate, startTime, endTime, 0, 0);
        const conflicts = await tx
          .select({ id: allocations.id })
          .from(allocations)
          .where(
            and(
              eq(allocations.active, true),
              inArray(allocations.resourceSlug, lockSlugs),
              lt(allocations.bufferedStartUtc, interval.bufferedEndUtc),
              gt(allocations.bufferedEndUtc, interval.bufferedStartUtc),
            ),
          );

        if (conflicts.length > 0) {
          return { status: 409 as const, error: 'Cannot place blackout: an active reservation or hold overlaps this window.' };
        }

        const allocSlugs = getAllocationsToCreate(spaceSlug);
        const rows = await tx
          .insert(allocations)
          .values(
            allocSlugs.map((slug) => ({
              resourceSlug: slug,
              allocationType: 'blackout',
              blackoutReason: reason,
              eventDate,
              bufferedStartUtc: interval.bufferedStartUtc,
              bufferedEndUtc: interval.bufferedEndUtc,
              active: true,
              createdByEmail: userRecord.email,
            })),
          )
          .returning();

        await recordAuditAndOutboxTx(tx, {
          actorEmail: userRecord.email,
          actorRole: userRecord.role,
          entityType: 'blackout',
          entityId: `${spaceSlug}:${eventDate}`,
          action: 'blackout_created',
          reason,
          afterJson: { allocSlugs, startTime, endTime },
        });

        return { status: 201 as const, allocations: rows };
      });

      if ('error' in outcome && outcome.error) {
        sendError(res, outcome.status, outcome.error);
        return;
      }
      res.status(201).json({ allocations: outcome.allocations });
    } catch (err) {
      console.error('POST /api/v1/admin/blackouts failed:', err);
      sendError(res, 500, 'Failed to create blackout period.');
    }
  });

  app.delete('/api/v1/admin/blackouts/:id', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneAdminReleaseBlackout(req, res);
      return;
    }
    try {
      const userRecord = await syncUser(req.user!.uid, req.user!.email ?? '');
      if (!isManagerOrAdmin(userRecord.role)) {
        sendError(res, 403, 'Manager or Administrator role is required to release blackouts.');
        return;
      }

      const id = Number(req.params.id);
      const [alloc] = await db.select().from(allocations).where(eq(allocations.id, id));
      if (!alloc || alloc.allocationType !== 'blackout') {
        sendError(res, 404, 'Blackout allocation not found.');
        return;
      }

      await db.transaction(async (tx) => {
        await tx.update(allocations).set({ active: false }).where(eq(allocations.id, id));
        await recordAuditAndOutboxTx(tx, {
          actorEmail: userRecord.email,
          actorRole: userRecord.role,
          entityType: 'blackout',
          entityId: String(id),
          action: 'blackout_released',
          reason: alloc.blackoutReason ?? 'Manual release',
        });
      });

      res.json({ released: true });
    } catch (err) {
      console.error('DELETE /api/v1/admin/blackouts/:id failed:', err);
      sendError(res, 500, 'Failed to release blackout.');
    }
  });

  app.post('/api/v1/admin/change-requests/:id/resolve', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneAdminResolveChangeRequest(req, res);
      return;
    }
    try {
      const userRecord = await syncUser(req.user!.uid, req.user!.email ?? '');
      if (!isManagerOrAdmin(userRecord.role)) {
        sendError(res, 403, 'Manager or Administrator role is required to approve or reject change requests.');
        return;
      }

      const crId = Number(req.params.id);
      const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';

      const outcome = await db.transaction(async (tx) => {
        const [cr] = await tx.select().from(changeRequests).where(eq(changeRequests.id, crId));
        if (!cr || cr.status !== 'pending') {
          return { status: 404 as const, error: 'Pending change request not found.' };
        }

        const [resRow] = await tx.select().from(reservations).where(eq(reservations.id, cr.reservationId));
        if (!resRow) return { status: 404 as const, error: 'Reservation not found.' };

        if (decision === 'rejected') {
          const [updatedCr] = await tx
            .update(changeRequests)
            .set({ status: 'rejected', reviewedByEmail: userRecord.email })
            .where(eq(changeRequests.id, crId))
            .returning();

          await recordAuditAndOutboxTx(
            tx,
            {
              actorEmail: userRecord.email,
              actorRole: userRecord.role,
              entityType: 'change_request',
              entityId: String(crId),
              action: 'change_request_rejected',
            },
            {
              eventType: 'change_request.rejected',
              recipientEmail: resRow.customerEmail,
              subject: `Change Request Update (${resRow.bookingRef})`,
              payloadJson: { bookingRef: resRow.bookingRef, decision: 'rejected' },
            },
          );
          return { status: 200 as const, changeRequest: updatedCr, reservation: resRow };
        }

        // Approved: lock resources, check overlap excluding current reservation, swap allocations atomically
        const lockSlugs = getConflictingResourceSlugs(cr.proposedSpaceSlug).sort();
        await tx
          .select({ id: spaces.id })
          .from(spaces)
          .where(inArray(spaces.slug, lockSlugs))
          .orderBy(asc(spaces.slug))
          .for('update');

        await reconcileExpiredHoldsTx(tx);

        const [space] = await tx.select().from(spaces).where(eq(spaces.slug, cr.proposedSpaceSlug));
        if (!space) return { status: 404 as const, error: 'Proposed space not found.' };

        const interval = computeBufferedIntervalUtc(
          cr.proposedDate,
          cr.proposedStartTime,
          cr.proposedEndTime,
          space.setupBufferMinutes,
          space.cleanupBufferMinutes,
        );

        const conflicts = await tx
          .select({ id: allocations.id, reservationId: allocations.reservationId })
          .from(allocations)
          .where(
            and(
              eq(allocations.active, true),
              inArray(allocations.resourceSlug, lockSlugs),
              lt(allocations.bufferedStartUtc, interval.bufferedEndUtc),
              gt(allocations.bufferedEndUtc, interval.bufferedStartUtc),
            ),
          );

        const externalConflicts = conflicts.filter((c) => c.reservationId !== resRow.id);
        if (externalConflicts.length > 0) {
          return { status: 409 as const, error: 'Cannot approve change: proposed slot conflicts with another booking or blackout.' };
        }

        await tx
          .update(allocations)
          .set({ active: false })
          .where(and(eq(allocations.reservationId, resRow.id), eq(allocations.active, true)));

        const newSlugs = getAllocationsToCreate(cr.proposedSpaceSlug);
        await tx.insert(allocations).values(
          newSlugs.map((slug) => ({
            resourceSlug: slug,
            reservationId: resRow.id,
            allocationType: resRow.status === 'confirmed' ? 'confirmed' : 'hold',
            eventDate: cr.proposedDate,
            bufferedStartUtc: interval.bufferedStartUtc,
            bufferedEndUtc: interval.bufferedEndUtc,
            active: true,
            expiresAt: resRow.holdExpiresAt,
            createdByEmail: userRecord.email,
          })),
        );

        const [updatedRes] = await tx
          .update(reservations)
          .set({
            spaceSlug: cr.proposedSpaceSlug,
            eventDate: cr.proposedDate,
            startTime: cr.proposedStartTime,
            endTime: cr.proposedEndTime,
            guestCount: cr.proposedGuestCount,
            eventStartUtc: interval.eventStartUtc,
            eventEndUtc: interval.eventEndUtc,
            bufferedStartUtc: interval.bufferedStartUtc,
            bufferedEndUtc: interval.bufferedEndUtc,
            updatedAt: new Date(),
          })
          .where(eq(reservations.id, resRow.id))
          .returning();

        const [updatedCr] = await tx
          .update(changeRequests)
          .set({ status: 'approved', reviewedByEmail: userRecord.email })
          .where(eq(changeRequests.id, crId))
          .returning();

        await recordAuditAndOutboxTx(
          tx,
          {
            actorEmail: userRecord.email,
            actorRole: userRecord.role,
            entityType: 'change_request',
            entityId: String(crId),
            action: 'change_request_approved',
            beforeJson: { eventDate: resRow.eventDate, spaceSlug: resRow.spaceSlug },
            afterJson: { eventDate: cr.proposedDate, spaceSlug: cr.proposedSpaceSlug },
          },
          {
            eventType: 'change_request.approved',
            recipientEmail: resRow.customerEmail,
            subject: `Updated Reservation Confirmed (${resRow.bookingRef})`,
            payloadJson: { bookingRef: resRow.bookingRef, eventDate: cr.proposedDate, spaceSlug: cr.proposedSpaceSlug },
          },
        );

        return { status: 200 as const, changeRequest: updatedCr, reservation: updatedRes };
      });

      if ('error' in outcome && outcome.error) {
        sendError(res, outcome.status, outcome.error);
        return;
      }
      res.json({ changeRequest: outcome.changeRequest, reservation: outcome.reservation });
    } catch (err) {
      console.error('POST /api/v1/admin/change-requests/:id/resolve failed:', err);
      sendError(res, 500, 'Failed to resolve change request.');
    }
  });

  app.post('/api/v1/admin/payments/:id/refund', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneAdminRefund(req, res);
      return;
    }
    try {
      const userRecord = await syncUser(req.user!.uid, req.user!.email ?? '');
      if (!isManagerOrAdmin(userRecord.role)) {
        sendError(res, 403, 'Manager or Administrator authority is required for refunds.');
        return;
      }

      const paymentId = Number(req.params.id);
      const refundAmountCents = Number(req.body?.refundAmountCents ?? 0);
      const reason = sanitizeText(req.body?.reason, 500);

      if (!Number.isInteger(paymentId) || refundAmountCents <= 0 || !reason) {
        sendError(res, 422, 'Refund amount and audit reason are required.');
        return;
      }

      const outcome = await db.transaction(async (tx) => {
        const [payRow] = await tx.select().from(payments).where(eq(payments.id, paymentId));
        if (!payRow || payRow.status === 'refunded' || payRow.status === 'failed') {
          return { status: 409 as const, error: 'Payment is not eligible for refund.' };
        }
        if (refundAmountCents > payRow.amountCents) {
          return { status: 422 as const, error: 'Refund amount cannot exceed settled payment amount.' };
        }

        const isFull = refundAmountCents === payRow.amountCents;
        const nextPayStatus = isFull ? 'refunded' : 'partially_refunded';

        const [updatedPay] = await tx
          .update(payments)
          .set({ status: nextPayStatus })
          .where(eq(payments.id, payRow.id))
          .returning();

        const [resRow] = await tx.select().from(reservations).where(eq(reservations.id, payRow.reservationId));
        if (resRow) {
          await tx
            .update(reservations)
            .set({ refundStatus: nextPayStatus, updatedAt: new Date() })
            .where(eq(reservations.id, resRow.id));

          await recordAuditAndOutboxTx(
            tx,
            {
              actorEmail: userRecord.email,
              actorRole: userRecord.role,
              entityType: 'payment',
              entityId: payRow.providerRef,
              action: 'refund_processed',
              reason,
              beforeJson: { status: payRow.status },
              afterJson: { status: nextPayStatus, refundAmountCents },
            },
            {
              eventType: 'payment.refunded',
              recipientEmail: resRow.customerEmail,
              subject: `Refund Processed (${resRow.bookingRef}) — EventHall`,
              payloadJson: { bookingRef: resRow.bookingRef, refundAmountCents, status: nextPayStatus },
            },
          );
        }

        return { status: 200 as const, payment: updatedPay };
      });

      if ('error' in outcome && outcome.error) {
        sendError(res, outcome.status, outcome.error);
        return;
      }
      res.json({ payment: outcome.payment });
    } catch (err) {
      console.error('POST /api/v1/admin/payments/:id/refund failed:', err);
      sendError(res, 500, 'Failed to process refund.');
    }
  });

  app.patch('/api/v1/admin/reservations/:id/status', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneAdminUpdateReservationStatus(req, res);
      return;
    }
    try {
      const userRecord = await syncUser(req.user!.uid, req.user!.email ?? '');
      if (!isManagerOrAdmin(userRecord.role)) {
        sendError(res, 403, 'Manager or Administrator authority required.');
        return;
      }

      const id = Number(req.params.id);
      const nextStatus = sanitizeText(req.body?.status, 30);
      const reason = sanitizeText(req.body?.reason, 300) || 'Staff status update';
      if (!['confirmed', 'completed'].includes(nextStatus)) {
        sendError(res, 422, 'Unsupported status transition.');
        return;
      }

      const [resRow] = await db.select().from(reservations).where(eq(reservations.id, id));
      if (!resRow) {
        sendError(res, 404, 'Reservation not found.');
        return;
      }

      const [updated] = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(reservations)
          .set({ status: nextStatus, holdExpiresAt: null, updatedAt: new Date() })
          .where(eq(reservations.id, id))
          .returning();

        if (nextStatus === 'confirmed') {
          await tx
            .update(allocations)
            .set({ allocationType: 'confirmed', expiresAt: null })
            .where(and(eq(allocations.reservationId, id), eq(allocations.active, true)));
        }

        await recordAuditAndOutboxTx(tx, {
          actorEmail: userRecord.email,
          actorRole: userRecord.role,
          entityType: 'reservation',
          entityId: resRow.bookingRef,
          action: `reservation_marked_${nextStatus}`,
          reason,
          beforeJson: { status: resRow.status },
          afterJson: { status: nextStatus },
        });
        return [row];
      });

      res.json({ reservation: updated });
    } catch (err) {
      console.error('PATCH /api/v1/admin/reservations/:id/status failed:', err);
      sendError(res, 500, 'Failed to update reservation status.');
    }
  });

  app.patch('/api/v1/admin/gallery/:id', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneAdminUpdateGallery(req, res);
      return;
    }
    try {
      const userRecord = await syncUser(req.user!.uid, req.user!.email ?? '');
      if (!isStaffRole(userRecord.role)) {
        sendError(res, 403, 'Staff authorization required.');
        return;
      }

      const id = Number(req.params.id);
      const published = typeof req.body?.published === 'boolean' ? req.body.published : undefined;
      const caption = req.body?.caption !== undefined ? sanitizeText(req.body.caption, 400) : undefined;
      const altText = req.body?.altText !== undefined ? sanitizeText(req.body.altText, 300) : undefined;

      const [updated] = await db
        .update(galleryItems)
        .set({
          ...(published !== undefined ? { published } : {}),
          ...(caption !== undefined ? { caption } : {}),
          ...(altText !== undefined ? { altText } : {}),
        })
        .where(eq(galleryItems.id, id))
        .returning();

      if (!updated) {
        sendError(res, 404, 'Gallery item not found.');
        return;
      }

      res.json({ item: updated });
    } catch (err) {
      console.error('PATCH /api/v1/admin/gallery/:id failed:', err);
      sendError(res, 500, 'Failed to update gallery item.');
    }
  });

  app.patch('/api/v1/admin/users/:id/role', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneAdminUpdateUserRole(req, res);
      return;
    }
    try {
      const userRecord = await syncUser(req.user!.uid, req.user!.email ?? '');
      if (userRecord.role !== 'admin') {
        sendError(res, 403, 'Administrator role required.');
        return;
      }

      const targetId = Number(req.params.id);
      const role = sanitizeText(req.body?.role, 30);
      if (!['customer', 'coordinator', 'manager', 'admin'].includes(role)) {
        sendError(res, 422, 'Invalid role specified.');
        return;
      }

      const [updated] = await db.transaction(async (tx) => {
        const [target] = await tx.select().from(users).where(eq(users.id, targetId));
        if (!target) return [null];
        const [row] = await tx
          .update(users)
          .set({ role, updatedAt: new Date() })
          .where(eq(users.id, targetId))
          .returning();

        await recordAuditAndOutboxTx(tx, {
          actorEmail: userRecord.email,
          actorRole: userRecord.role,
          entityType: 'user',
          entityId: target.email,
          action: 'role_updated',
          beforeJson: { role: target.role },
          afterJson: { role },
        });
        return [row];
      });

      if (!updated) {
        sendError(res, 404, 'User not found.');
        return;
      }
      res.json({ user: updated });
    } catch (err) {
      console.error('PATCH /api/v1/admin/users/:id/role failed:', err);
      sendError(res, 500, 'Failed to update user role.');
    }
  });

  // ---------------------------------------------------------------------------
  // CUSTOMER & STAFF EVENT PLANNING + GEMINI AI CONCIERGE / COPILOT
  // ---------------------------------------------------------------------------
  app.patch('/api/v1/reservations/:id/planning', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standalonePlanning(req, res);
      return;
    }
    try {
      const reservationId = Number(req.params.id);
      if (!Number.isInteger(reservationId) || reservationId <= 0) {
        sendError(res, 422, 'Invalid reservation id.');
        return;
      }

      const uid = req.user!.uid;
      const email = (req.user!.email ?? '').toLowerCase();
      const userRecord = await syncUser(uid, email);

      const [resRow] = await db.select().from(reservations).where(eq(reservations.id, reservationId));
      if (!resRow) {
        sendError(res, 404, 'Reservation not found.');
        return;
      }
      const isOwner = resRow.userUid === uid || resRow.customerEmail.toLowerCase() === email;
      if (!isOwner && !isStaffRole(userRecord.role)) {
        sendError(res, 403, 'Forbidden.');
        return;
      }

      const updates: Partial<typeof reservations.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (Array.isArray(req.body?.runOfShow)) {
        const cleanedRos: RunOfShowItem[] = req.body.runOfShow.slice(0, 40).map((item: unknown, idx: number) => {
          const obj = (item ?? {}) as Record<string, unknown>;
          const cat = ['setup', 'guest', 'catering', 'av', 'strike'].includes(String(obj.category))
            ? (String(obj.category) as RunOfShowItem['category'])
            : 'guest';
          return {
            id: sanitizeText(obj.id, 40) || `ros-${Date.now()}-${idx}`,
            time: sanitizeText(obj.time, 10) || '18:00',
            durationMins: Math.max(5, Math.min(480, Number(obj.durationMins ?? 30))),
            title: sanitizeText(obj.title, 140) || 'Scheduled Cue',
            location: sanitizeText(obj.location, 80) || 'Main Hall',
            lead: sanitizeText(obj.lead, 80) || 'Venue Captain',
            category: cat,
          };
        });
        cleanedRos.sort((a, b) => a.time.localeCompare(b.time));
        updates.runOfShow = cleanedRos;
      }

      if (Array.isArray(req.body?.vendors)) {
        const cleanedVendors: VendorRecord[] = req.body.vendors.slice(0, 30).map((item: unknown, idx: number) => {
          const obj = (item ?? {}) as Record<string, unknown>;
          return {
            id: sanitizeText(obj.id, 40) || `vnd-${Date.now()}-${idx}`,
            role: sanitizeText(obj.role, 80) || 'Vendor',
            company: sanitizeText(obj.company, 120) || 'External Partner',
            contactEmail: sanitizeText(obj.contactEmail, 140),
            arrivalTime: sanitizeText(obj.arrivalTime, 10) || '15:00',
            coiVerified: isStaffRole(userRecord.role) ? Boolean(obj.coiVerified) : Boolean(obj.coiVerified && resRow.vendors?.find((v) => v.id === obj.id)?.coiVerified),
            notes: sanitizeText(obj.notes, 300),
          };
        });
        updates.vendors = cleanedVendors;
      }

      if (req.body?.guestDetails && typeof req.body.guestDetails === 'object') {
        const g = req.body.guestDetails as Record<string, unknown>;
        const d = (g.dietaryCounts ?? {}) as Record<string, unknown>;
        const summary: GuestRsvpSummary = {
          invitedCount: Math.max(0, Math.min(1000, Number(g.invitedCount ?? 0))),
          confirmedRsvp: Math.max(0, Math.min(1000, Number(g.confirmedRsvp ?? 0))),
          declinedRsvp: Math.max(0, Math.min(1000, Number(g.declinedRsvp ?? 0))),
          tablesPlanned: Math.max(0, Math.min(100, Number(g.tablesPlanned ?? 0))),
          dietaryCounts: {
            standard: Math.max(0, Number(d.standard ?? 0)),
            vegetarian: Math.max(0, Number(d.vegetarian ?? 0)),
            vegan: Math.max(0, Number(d.vegan ?? 0)),
            glutenFree: Math.max(0, Number(d.glutenFree ?? 0)),
            kosherHalal: Math.max(0, Number(d.kosherHalal ?? 0)),
            allergyNotes: sanitizeText(d.allergyNotes, 400),
          },
        };
        updates.guestDetails = summary;
      }

      if (typeof req.body?.newChecklistTitle === 'string' && req.body.newChecklistTitle.trim()) {
        updates.checklist = [
          ...resRow.checklist,
          {
            id: `chk-${Date.now().toString(36)}`,
            title: sanitizeText(req.body.newChecklistTitle, 140),
            dueLabel: sanitizeText(req.body.newChecklistDue, 40) || 'Upcoming',
            completed: false,
          },
        ];
      }

      const [updated] = await db
        .update(reservations)
        .set(updates)
        .where(eq(reservations.id, reservationId))
        .returning();

      res.json({ reservation: updated });
    } catch (err) {
      console.error('PATCH /api/v1/reservations/:id/planning failed:', err);
      sendError(res, 500, 'Failed to save event planning updates.');
    }
  });

  app.patch('/api/v1/admin/tours/:id', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneAdminUpdateTour(req, res);
      return;
    }
    try {
      const userRecord = await syncUser(req.user!.uid, req.user!.email ?? '');
      if (!isStaffRole(userRecord.role)) {
        sendError(res, 403, 'Staff authorization required.');
        return;
      }
      const id = Number(req.params.id);
      const status = sanitizeText(req.body?.status, 30);
      if (!['pending', 'scheduled', 'completed', 'canceled'].includes(status)) {
        sendError(res, 422, 'Invalid tour status.');
        return;
      }

      const [updated] = await db.transaction(async (tx) => {
        const [tour] = await tx.select().from(tourRequests).where(eq(tourRequests.id, id));
        if (!tour) return [null];
        const [row] = await tx
          .update(tourRequests)
          .set({ status })
          .where(eq(tourRequests.id, id))
          .returning();

        await recordAuditAndOutboxTx(tx, {
          actorEmail: userRecord.email,
          actorRole: userRecord.role,
          entityType: 'tour_request',
          entityId: tour.referenceCode,
          action: `tour_status_${status}`,
          beforeJson: { status: tour.status },
          afterJson: { status },
        });
        return [row];
      });

      if (!updated) {
        sendError(res, 404, 'Tour request not found.');
        return;
      }
      res.json({ tour: updated });
    } catch (err) {
      console.error('PATCH /api/v1/admin/tours/:id failed:', err);
      sendError(res, 500, 'Failed to update tour status.');
    }
  });

  app.post('/api/v1/admin/reservations/:id/extend-hold', requireAuth, async (req: AuthRequest, res) => {
    if (!isDatabaseConfigured()) {
      standaloneAdminExtendHold(req, res);
      return;
    }
    try {
      const userRecord = await syncUser(req.user!.uid, req.user!.email ?? '');
      if (!isManagerOrAdmin(userRecord.role)) {
        sendError(res, 403, 'Manager or Administrator authority required to extend holds.');
        return;
      }
      const id = Number(req.params.id);
      const hours = Math.min(72, Math.max(12, Number(req.body?.hours ?? 24)));

      const outcome = await db.transaction(async (tx) => {
        const [resRow] = await tx.select().from(reservations).where(eq(reservations.id, id));
        if (!resRow || resRow.status !== 'held') {
          return { status: 409 as const, error: 'Only active held reservations can be extended.' };
        }
        const base = resRow.holdExpiresAt && resRow.holdExpiresAt.getTime() > Date.now()
          ? resRow.holdExpiresAt
          : new Date();
        const nextExpiry = new Date(base.getTime() + hours * 3600000);

        const [updated] = await tx
          .update(reservations)
          .set({ holdExpiresAt: nextExpiry, updatedAt: new Date() })
          .where(eq(reservations.id, id))
          .returning();

        await tx
          .update(allocations)
          .set({ expiresAt: nextExpiry })
          .where(and(eq(allocations.reservationId, id), eq(allocations.active, true)));

        await recordAuditAndOutboxTx(tx, {
          actorEmail: userRecord.email,
          actorRole: userRecord.role,
          entityType: 'reservation',
          entityId: resRow.bookingRef,
          action: 'hold_extended',
          reason: `Extended hold by ${hours}h`,
          afterJson: { holdExpiresAt: nextExpiry.toISOString() },
        });
        return { status: 200 as const, reservation: updated };
      });

      if ('error' in outcome && outcome.error) {
        sendError(res, outcome.status, outcome.error);
        return;
      }
      res.json({ reservation: outcome.reservation });
    } catch (err) {
      console.error('POST /api/v1/admin/reservations/:id/extend-hold failed:', err);
      sendError(res, 500, 'Failed to extend hold.');
    }
  });

  app.post('/api/v1/chatbot', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = (req.user!.email ?? '').toLowerCase();
      const name = typeof req.user!.name === 'string' ? req.user!.name : '';
      const userRecord = isDatabaseConfigured()
        ? await syncUser(uid, email, name)
        : syncStandaloneUser(uid, email, name);

      const mode = req.body?.mode === 'staff' ? 'staff' : 'customer';
      if (mode === 'staff' && !isStaffRole(userRecord.role)) {
        sendError(res, 403, 'Staff authorization is required for the Operations Copilot.');
        return;
      }

      const message = sanitizeText(req.body?.message, 2000);
      if (!message) {
        sendError(res, 422, 'Please enter a message for the EventHall assistant.');
        return;
      }

      const thinkingDepth = req.body?.thinkingDepth === 'deep' ? 'deep' : 'standard';
      const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
      const history: ChatTurnMessage[] = rawHistory
        .filter(
          (m: unknown): m is { role: string; text: string } =>
            Boolean(m) &&
            typeof m === 'object' &&
            ((m as { role?: string }).role === 'user' || (m as { role?: string }).role === 'model') &&
            typeof (m as { text?: string }).text === 'string',
        )
        .slice(-10)
        .map((m: { role: string; text: string }) => ({
          role: m.role === 'model' ? 'model' : 'user',
          text: m.text.slice(0, 2000),
        }));

      const reply = await runEventHallChatbot({
        mode,
        message,
        history,
        thinkingDepth,
        userContext: {
          uid,
          email: userRecord.email,
          role: userRecord.role,
          fullName: userRecord.fullName,
        },
      });

      res.json(reply);
    } catch (err) {
      console.error('POST /api/v1/chatbot failed:', err);
      const msg = err instanceof Error ? err.message : 'Assistant request failed.';
      if (msg.includes('API_KEY') || msg.includes('PERMISSION_DENIED') || msg.includes('GEMINI_API_KEY')) {
        sendError(
          res,
          503,
          'AI Assistant configuration issue: please verify your GEMINI_API_KEY in Settings > Secrets.',
        );
        return;
      }
      sendError(res, 500, msg);
    }
  });

  return app;
}
