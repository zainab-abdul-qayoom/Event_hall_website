import crypto from 'crypto';
import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.ts';
import type { GuestRsvpSummary, RunOfShowItem, VendorRecord } from '../db/schema.ts';
import { computeBufferedIntervalUtc } from '../services/bookingEngine.ts';
import {
  calculateStandaloneEstimate,
  checkStandaloneAvailability,
  createStandaloneAllocationHelper,
  createStandaloneInquiry,
  createStandaloneTour,
  getStandaloneState,
  makeStandaloneRefId,
  reconcileStandaloneExpiredHolds,
  syncStandaloneUser,
} from './standaloneStore.ts';

function isStaffRole(role: string): boolean {
  return role === 'coordinator' || role === 'manager' || role === 'admin';
}

function isManagerOrAdmin(role: string): boolean {
  return role === 'manager' || role === 'admin';
}

function sanitizeText(val: unknown, maxLen = 500): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function sendErr(res: Response, status: number, message: string, details?: unknown) {
  res.status(status).json({
    error: message,
    requestId: makeStandaloneRefId(),
    ...(details ? { details } : {}),
  });
}

export function standaloneAvailability(req: AuthRequest, res: Response): void {
  try {
    const spaceSlug = sanitizeText(req.query.spaceSlug, 60);
    const eventDate = sanitizeText(req.query.eventDate, 12);
    const startTime = sanitizeText(req.query.startTime, 10) || '17:00';
    const endTime = sanitizeText(req.query.endTime, 10) || '22:00';
    const layoutPreference = sanitizeText(req.query.layoutPreference, 40) || 'banquet';
    const guestCount = Number(req.query.guestCount ?? 80);

    if (!spaceSlug || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
      sendErr(res, 422, 'Please provide a valid space and event date (YYYY-MM-DD).');
      return;
    }
    if (!Number.isFinite(guestCount) || guestCount < 1 || guestCount > 1000) {
      sendErr(res, 422, 'Guest count must be between 1 and 1,000.');
      return;
    }
    res.json(
      checkStandaloneAvailability({
        spaceSlug,
        eventDate,
        startTime,
        endTime,
        guestCount,
        layoutPreference,
      }),
    );
  } catch (err) {
    sendErr(res, 422, err instanceof Error ? err.message : 'Unable to check availability.');
  }
}

export function standaloneEstimate(req: AuthRequest, res: Response): void {
  try {
    const spaceSlug = sanitizeText(req.body?.spaceSlug, 60);
    const packageSlug = sanitizeText(req.body?.packageSlug, 60) || undefined;
    const addOnIds = Array.isArray(req.body?.addOnIds)
      ? req.body.addOnIds.filter((x: unknown): x is string => typeof x === 'string').slice(0, 12)
      : [];
    const hours = Number(req.body?.hours ?? 6);
    if (!spaceSlug) {
      sendErr(res, 422, 'Space selection is required for an estimate.');
      return;
    }
    res.json(
      calculateStandaloneEstimate({
        spaceSlug,
        packageSlug,
        addOnIds,
        hours: Number.isFinite(hours) ? Math.min(18, Math.max(2, hours)) : 6,
      }),
    );
  } catch (err) {
    sendErr(res, 422, err instanceof Error ? err.message : 'Unable to compute estimate.');
  }
}

export function standaloneCreateInquiry(req: AuthRequest, res: Response): void {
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
    sendErr(res, 422, 'Please provide your name, a valid email address, and a phone number.');
    return;
  }
  if (!eventType || !spaceSlug || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
    sendErr(res, 422, 'Event type, space selection, and date are required.');
    return;
  }
  if (!termsAccepted) {
    sendErr(res, 422, 'Please accept the booking inquiry terms to proceed.');
    return;
  }
  if (!Number.isFinite(guestCount) || guestCount < 1 || guestCount > 1000) {
    sendErr(res, 422, 'Guest count must be between 1 and 1,000.');
    return;
  }

  try {
    const availability = checkStandaloneAvailability({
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
        requestId: makeStandaloneRefId(),
      });
      return;
    }

    const result = createStandaloneInquiry({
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
      idempotencyKey,
    });
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    sendErr(res, 500, err instanceof Error ? err.message : 'Failed to submit inquiry.');
  }
}

export function standaloneCreateTour(req: AuthRequest, res: Response): void {
  const contactName = sanitizeText(req.body?.contactName, 120);
  const contactEmail = sanitizeText(req.body?.contactEmail, 160).toLowerCase();
  const contactPhone = sanitizeText(req.body?.contactPhone, 40);
  const spaceSlug = sanitizeText(req.body?.spaceSlug, 60);
  const preferredDate = sanitizeText(req.body?.preferredDate, 12);
  const preferredTime = sanitizeText(req.body?.preferredTime, 10);
  const eventType = sanitizeText(req.body?.eventType, 80) || 'Private Tour';
  const notes = sanitizeText(req.body?.notes, 1000);

  if (!contactName || !isValidEmail(contactEmail) || !spaceSlug || !preferredDate) {
    sendErr(res, 422, 'Name, valid email, space, and preferred date are required.');
    return;
  }

  const tour = createStandaloneTour({
    contactName,
    contactEmail,
    contactPhone,
    spaceSlug,
    preferredDate,
    preferredTime,
    eventType,
    notes,
  });
  res.status(201).json({ tour });
}

export function standaloneLookupInquiry(req: AuthRequest, res: Response): void {
  const ref = sanitizeText(req.query.referenceCode, 40).toUpperCase();
  const email = sanitizeText(req.query.email, 160).toLowerCase();
  if (!ref || !isValidEmail(email)) {
    sendErr(res, 422, 'Both reference code and matching email address are required.');
    return;
  }
  const s = getStandaloneState();
  const inq = s.inquiries.find((i) => i.referenceCode === ref && i.contactEmail.toLowerCase() === email);
  if (!inq) {
    sendErr(res, 404, 'No matching inquiry found for that reference and email.');
    return;
  }
  const qts = s.quotes.filter((q) => q.inquiryId === inq.id).sort((a, b) => b.version - a.version);
  res.json({ inquiry: inq, quotes: qts });
}

export function standaloneAuthSync(req: AuthRequest, res: Response): void {
  const uid = req.user!.uid;
  const email = req.user!.email ?? '';
  const name = typeof req.user!.name === 'string' ? req.user!.name : '';
  const user = syncStandaloneUser(uid, email, name);
  res.json({ user });
}

export function standaloneMeOverview(req: AuthRequest, res: Response): void {
  reconcileStandaloneExpiredHolds();
  const s = getStandaloneState();
  const uid = req.user!.uid;
  const email = (req.user!.email ?? '').toLowerCase();
  const user = syncStandaloneUser(uid, email, typeof req.user!.name === 'string' ? req.user!.name : '');

  const myInquiries = s.inquiries.filter((i) => i.userUid === uid || i.contactEmail.toLowerCase() === email);
  const inqIds = new Set(myInquiries.map((i) => i.id));
  const myQuotes = s.quotes.filter((q) => inqIds.has(q.inquiryId));
  const myReservations = s.reservations.filter((r) => r.userUid === uid || r.customerEmail.toLowerCase() === email);
  const resIds = new Set(myReservations.map((r) => r.id));
  const myPayments = s.payments.filter((p) => resIds.has(p.reservationId));
  const myChangeRequests = s.changeRequests.filter((c) => resIds.has(c.reservationId));
  const myMessages = s.outboxEvents.filter((m) => m.recipientEmail.toLowerCase() === email);

  res.json({
    user,
    inquiries: myInquiries,
    quotes: myQuotes,
    reservations: myReservations,
    payments: myPayments,
    changeRequests: myChangeRequests,
    messages: myMessages,
  });
}

export function standaloneAcceptQuote(req: AuthRequest, res: Response): void {
  reconcileStandaloneExpiredHolds();
  const s = getStandaloneState();
  const quoteId = Number(req.params.id);
  const quote = s.quotes.find((q) => q.id === quoteId);
  if (!quote) {
    sendErr(res, 404, 'Quote not found.');
    return;
  }
  const inq = s.inquiries.find((i) => i.id === quote.inquiryId);
  if (!inq) {
    sendErr(res, 404, 'Associated inquiry not found.');
    return;
  }
  const uid = req.user!.uid;
  const email = (req.user!.email ?? '').toLowerCase();
  const user = syncStandaloneUser(uid, email);
  const isOwner = inq.userUid === uid || inq.contactEmail.toLowerCase() === email;
  if (!isOwner && !isStaffRole(user.role)) {
    sendErr(res, 403, 'You do not have permission to accept this quote.');
    return;
  }
  if (quote.status !== 'sent') {
    sendErr(res, 409, `This quote version (${quote.status}) can no longer be accepted.`);
    return;
  }

  const avail = checkStandaloneAvailability({
    spaceSlug: quote.spaceSlug,
    eventDate: quote.eventDate,
    startTime: quote.startTime,
    endTime: quote.endTime,
    guestCount: quote.guestCount,
  });
  if (!avail.available) {
    sendErr(res, 409, 'Another confirmed reservation or hold was placed on this space before acceptance.');
    return;
  }

  const now = new Date();
  const holdExpiresAt = new Date(now.getTime() + 48 * 3600000);
  const bookingRef = `EVH-${now.getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  quote.status = 'accepted';
  quote.acceptedAt = now;
  quote.acceptedByEmail = email;
  inq.status = 'converted';
  inq.updatedAt = now;

  const newResId = s.nextId++;
  const { interval } = createStandaloneAllocationHelper(
    quote.spaceSlug,
    newResId,
    'hold',
    quote.eventDate,
    quote.startTime,
    quote.endTime,
    holdExpiresAt,
    email,
  );
  const balanceDueDate = new Date(interval.eventStartUtc.getTime() - 14 * 86400000).toISOString().slice(0, 10);

  const reservation = {
    id: newResId,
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
    venueTimezone: 'America/Los_Angeles',
    status: quote.depositRequiredCents > 0 ? 'held' : 'awaiting_payment',
    holdExpiresAt,
    totalCents: quote.totalCents,
    depositDueCents: quote.depositRequiredCents,
    depositPaidCents: 0,
    balanceDueCents: quote.totalCents,
    balanceDueDate,
    policySnapshot: quote.termsSnapshot,
    cancellationReason: null,
    refundStatus: 'none',
    checklist: [
      { id: 'c1', title: 'Complete Deposit Checkout Before Hold Expiry', dueLabel: 'Within 48 hours', completed: false },
      { id: 'c2', title: 'Approve Seating & Floor Plan Configuration', dueLabel: '21 days prior', completed: false },
    ],
    documents: [
      { id: `qt-${quote.id}`, title: `Accepted Quote ${quote.quoteNumber}`, docType: 'contract' as const, updatedAt: now.toISOString() },
    ],
    runOfShow: [],
    vendors: [],
    guestDetails: null,
    createdAt: now,
    updatedAt: now,
  };
  s.reservations.unshift(reservation);
  res.status(201).json({ reservation });
}

export function standaloneCheckoutPayment(req: AuthRequest, res: Response): void {
  reconcileStandaloneExpiredHolds();
  const s = getStandaloneState();
  const reservationId = Number(req.body?.reservationId);
  const paymentType = req.body?.paymentType === 'balance' ? 'balance' : 'deposit';
  const idempotencyKey = sanitizeText(req.body?.idempotencyKey, 80) || makeStandaloneRefId();
  const simulateOutcome = req.body?.simulateOutcome === 'failed' ? 'failed' : 'succeeded';

  const existingPay = s.payments.find((p) => p.idempotencyKey === idempotencyKey);
  if (existingPay) {
    const existingRes = s.reservations.find((r) => r.id === existingPay.reservationId);
    res.json({ payment: existingPay, reservation: existingRes });
    return;
  }

  const resRow = s.reservations.find((r) => r.id === reservationId);
  if (!resRow) {
    sendErr(res, 404, 'Reservation not found.');
    return;
  }
  const uid = req.user!.uid;
  const email = (req.user!.email ?? '').toLowerCase();
  const user = syncStandaloneUser(uid, email);
  if (resRow.userUid !== uid && resRow.customerEmail.toLowerCase() !== email && !isStaffRole(user.role)) {
    sendErr(res, 403, 'Forbidden.');
    return;
  }
  if (paymentType === 'deposit' && (resRow.status === 'expired' || resRow.status === 'canceled')) {
    sendErr(res, 409, `Cannot pay deposit: reservation is ${resRow.status}.`);
    return;
  }

  const amountCents =
    paymentType === 'deposit'
      ? Math.max(0, resRow.depositDueCents - resRow.depositPaidCents)
      : resRow.balanceDueCents;
  if (amountCents <= 0) {
    sendErr(res, 422, 'No remaining amount due for this payment type.');
    return;
  }

  const providerRef = `PAY-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const payment = {
    id: s.nextId++,
    reservationId: resRow.id,
    providerRef,
    amountCents,
    currency: 'USD',
    paymentType,
    status: simulateOutcome === 'failed' ? 'failed' : 'succeeded',
    idempotencyKey,
    createdAt: new Date(),
  };
  s.payments.unshift(payment);

  if (simulateOutcome === 'failed') {
    sendErr(res, 402, 'Payment declined by card issuer. Your hold remains active—please retry.');
    return;
  }

  const now = new Date();
  if (paymentType === 'deposit') {
    resRow.depositPaidCents += amountCents;
  }
  resRow.balanceDueCents = Math.max(0, resRow.balanceDueCents - amountCents);
  resRow.status = 'confirmed';
  resRow.holdExpiresAt = null;
  resRow.updatedAt = now;
  resRow.checklist = resRow.checklist.map((c) => (c.id === 'c1' || c.id === 'h1' ? { ...c, completed: true } : c));
  resRow.documents = [
    ...resRow.documents,
    {
      id: `rcpt-${payment.id}`,
      title: `${paymentType === 'deposit' ? 'Deposit' : 'Balance'} Receipt — ${providerRef}`,
      docType: 'receipt',
      updatedAt: now.toISOString(),
    },
  ];
  for (const alloc of s.allocations) {
    if (alloc.reservationId === resRow.id && alloc.active) {
      alloc.allocationType = 'confirmed';
      alloc.expiresAt = null;
    }
  }
  res.json({ payment, reservation: resRow });
}

export function standaloneChangeRequest(req: AuthRequest, res: Response): void {
  const s = getStandaloneState();
  const reservationId = Number(req.params.id);
  const resRow = s.reservations.find((r) => r.id === reservationId);
  if (!resRow) {
    sendErr(res, 404, 'Reservation not found.');
    return;
  }
  const uid = req.user!.uid;
  const email = (req.user!.email ?? '').toLowerCase();
  const user = syncStandaloneUser(uid, email);
  if (resRow.userUid !== uid && resRow.customerEmail.toLowerCase() !== email && !isStaffRole(user.role)) {
    sendErr(res, 403, 'Forbidden.');
    return;
  }
  const cr = {
    id: s.nextId++,
    reservationId: resRow.id,
    requestedByEmail: email,
    proposedSpaceSlug: sanitizeText(req.body?.proposedSpaceSlug, 60) || resRow.spaceSlug,
    proposedDate: sanitizeText(req.body?.proposedDate, 12) || resRow.eventDate,
    proposedStartTime: sanitizeText(req.body?.proposedStartTime, 10) || resRow.startTime,
    proposedEndTime: sanitizeText(req.body?.proposedEndTime, 10) || resRow.endTime,
    proposedGuestCount: Number(req.body?.proposedGuestCount ?? resRow.guestCount) || resRow.guestCount,
    notes: sanitizeText(req.body?.notes, 1000),
    status: 'pending',
    reviewedByEmail: null,
    createdAt: new Date(),
  };
  s.changeRequests.unshift(cr);
  res.status(201).json({ changeRequest: cr });
}

export function standaloneCancelReservation(req: AuthRequest, res: Response): void {
  const s = getStandaloneState();
  const reservationId = Number(req.params.id);
  const reason = sanitizeText(req.body?.reason, 500);
  if (!req.body?.policyAcknowledged || !reason) {
    sendErr(res, 422, 'Cancellation reason and policy acknowledgement are required.');
    return;
  }
  const resRow = s.reservations.find((r) => r.id === reservationId);
  if (!resRow) {
    sendErr(res, 404, 'Reservation not found.');
    return;
  }
  const uid = req.user!.uid;
  const email = (req.user!.email ?? '').toLowerCase();
  const user = syncStandaloneUser(uid, email);
  if (resRow.userUid !== uid && resRow.customerEmail.toLowerCase() !== email && !isStaffRole(user.role)) {
    sendErr(res, 403, 'Forbidden.');
    return;
  }
  resRow.status = 'canceled';
  resRow.cancellationReason = reason;
  resRow.refundStatus = resRow.depositPaidCents > 0 ? 'pending' : 'none';
  resRow.updatedAt = new Date();
  for (const alloc of s.allocations) {
    if (alloc.reservationId === resRow.id) alloc.active = false;
  }
  res.json({ reservation: resRow });
}

export function standaloneChecklist(req: AuthRequest, res: Response): void {
  const s = getStandaloneState();
  const reservationId = Number(req.params.id);
  const resRow = s.reservations.find((r) => r.id === reservationId);
  if (!resRow) {
    sendErr(res, 404, 'Reservation not found.');
    return;
  }
  const uid = req.user!.uid;
  const email = (req.user!.email ?? '').toLowerCase();
  const user = syncStandaloneUser(uid, email);
  if (resRow.userUid !== uid && resRow.customerEmail.toLowerCase() !== email && !isStaffRole(user.role)) {
    sendErr(res, 403, 'Forbidden.');
    return;
  }
  const itemId = sanitizeText(req.body?.itemId, 40);
  const completed = Boolean(req.body?.completed);
  resRow.checklist = resRow.checklist.map((item) => (item.id === itemId ? { ...item, completed } : item));
  resRow.updatedAt = new Date();
  res.json({ reservation: resRow });
}

export function standaloneIcs(req: AuthRequest, res: Response): void {
  const s = getStandaloneState();
  const reservationId = Number(req.params.id);
  const resRow = s.reservations.find((r) => r.id === reservationId);
  if (!resRow) {
    sendErr(res, 404, 'Reservation not found.');
    return;
  }
  const uid = req.user!.uid;
  const email = (req.user!.email ?? '').toLowerCase();
  const user = syncStandaloneUser(uid, email);
  if (resRow.userUid !== uid && resRow.customerEmail.toLowerCase() !== email && !isStaffRole(user.role)) {
    sendErr(res, 403, 'Forbidden.');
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
}

export function standalonePlanning(req: AuthRequest, res: Response): void {
  const s = getStandaloneState();
  const reservationId = Number(req.params.id);
  const resRow = s.reservations.find((r) => r.id === reservationId);
  if (!resRow) {
    sendErr(res, 404, 'Reservation not found.');
    return;
  }
  const uid = req.user!.uid;
  const email = (req.user!.email ?? '').toLowerCase();
  const user = syncStandaloneUser(uid, email);
  if (resRow.userUid !== uid && resRow.customerEmail.toLowerCase() !== email && !isStaffRole(user.role)) {
    sendErr(res, 403, 'Forbidden.');
    return;
  }
  if (Array.isArray(req.body?.runOfShow)) {
    resRow.runOfShow = req.body.runOfShow.slice(0, 40).map((item: unknown, idx: number): RunOfShowItem => {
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
    resRow.runOfShow.sort((a, b) => a.time.localeCompare(b.time));
  }
  if (Array.isArray(req.body?.vendors)) {
    resRow.vendors = req.body.vendors.slice(0, 30).map((item: unknown, idx: number): VendorRecord => {
      const obj = (item ?? {}) as Record<string, unknown>;
      return {
        id: sanitizeText(obj.id, 40) || `vnd-${Date.now()}-${idx}`,
        role: sanitizeText(obj.role, 80) || 'Vendor',
        company: sanitizeText(obj.company, 120) || 'External Partner',
        contactEmail: sanitizeText(obj.contactEmail, 140),
        arrivalTime: sanitizeText(obj.arrivalTime, 10) || '15:00',
        coiVerified: isStaffRole(user.role)
          ? Boolean(obj.coiVerified)
          : Boolean(obj.coiVerified && resRow.vendors.find((v) => v.id === obj.id)?.coiVerified),
        notes: sanitizeText(obj.notes, 300),
      };
    });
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
    resRow.guestDetails = summary;
  }
  if (typeof req.body?.newChecklistTitle === 'string' && req.body.newChecklistTitle.trim()) {
    resRow.checklist = [
      ...resRow.checklist,
      {
        id: `chk-${Date.now().toString(36)}`,
        title: sanitizeText(req.body.newChecklistTitle, 140),
        dueLabel: sanitizeText(req.body.newChecklistDue, 40) || 'Upcoming',
        completed: false,
      },
    ];
  }
  resRow.updatedAt = new Date();
  res.json({ reservation: resRow });
}

export function standaloneAdminOverview(req: AuthRequest, res: Response): void {
  reconcileStandaloneExpiredHolds();
  const s = getStandaloneState();
  const user = syncStandaloneUser(req.user!.uid, req.user!.email ?? '');
  if (!isStaffRole(user.role)) {
    sendErr(res, 403, 'Staff authorization is required to view the operations dashboard.');
    return;
  }
  res.json({
    currentUser: user,
    inquiries: s.inquiries,
    quotes: s.quotes,
    reservations: s.reservations,
    allocations: s.allocations.filter((a) => a.active),
    tours: s.tours,
    changeRequests: s.changeRequests,
    payments: s.payments,
    auditEvents: s.auditEvents,
    outboxEvents: s.outboxEvents,
    spaces: s.spaces,
    gallery: s.gallery,
    users: isManagerOrAdmin(user.role) ? s.users : [],
  });
}

export function standaloneAdminUpdateInquiry(req: AuthRequest, res: Response): void {
  const s = getStandaloneState();
  const user = syncStandaloneUser(req.user!.uid, req.user!.email ?? '');
  if (!isStaffRole(user.role)) {
    sendErr(res, 403, 'Staff authorization required.');
    return;
  }
  const inq = s.inquiries.find((i) => i.id === Number(req.params.id));
  if (!inq) {
    sendErr(res, 404, 'Inquiry not found.');
    return;
  }
  const status = sanitizeText(req.body?.status, 30);
  if (status) inq.status = status;
  if (req.body?.assignedStaffEmail !== undefined) inq.assignedStaffEmail = sanitizeText(req.body.assignedStaffEmail, 160);
  if (req.body?.staffNotes !== undefined) inq.staffNotes = sanitizeText(req.body.staffNotes, 2000);
  inq.updatedAt = new Date();
  res.json({ inquiry: inq });
}

export function standaloneAdminCreateQuote(req: AuthRequest, res: Response): void {
  const s = getStandaloneState();
  const user = syncStandaloneUser(req.user!.uid, req.user!.email ?? '');
  if (!isStaffRole(user.role)) {
    sendErr(res, 403, 'Staff authorization required.');
    return;
  }
  const inquiryId = Number(req.body?.inquiryId);
  const spaceSlug = sanitizeText(req.body?.spaceSlug, 60);
  const packageSlug = sanitizeText(req.body?.packageSlug, 60) || undefined;
  const addOnIds = Array.isArray(req.body?.addOnIds) ? req.body.addOnIds.map(String) : [];
  const eventDate = sanitizeText(req.body?.eventDate, 12);
  const startTime = sanitizeText(req.body?.startTime, 10);
  const endTime = sanitizeText(req.body?.endTime, 10);
  const guestCount = Number(req.body?.guestCount ?? 100);
  const discountCents = Math.max(0, Number(req.body?.discountCents ?? 0));
  const holdHours = Math.min(168, Math.max(12, Number(req.body?.holdHours ?? 72)));
  const termsSnapshot =
    sanitizeText(req.body?.termsSnapshot, 1000) ||
    '30% deposit required within 48 hours of acceptance. Remaining balance due 14 days before event.';

  if (discountCents > 0 && !isManagerOrAdmin(user.role)) {
    sendErr(res, 403, 'Only Managers or Administrators may apply pricing overrides.');
    return;
  }
  const inq = s.inquiries.find((i) => i.id === inquiryId);
  const sp = s.spaces.find((x) => x.slug === spaceSlug);
  if (!inq || !sp) {
    sendErr(res, 404, 'Inquiry or space not found.');
    return;
  }
  const interval = computeBufferedIntervalUtc(eventDate, startTime, endTime, sp.setupBufferMinutes, sp.cleanupBufferMinutes);
  const calc = calculateStandaloneEstimate({ spaceSlug, packageSlug, addOnIds, hours: interval.durationHours, discountCents });
  const prior = s.quotes.filter((q) => q.inquiryId === inq.id);
  for (const p of prior) {
    if (p.status === 'draft' || p.status === 'sent') p.status = 'superseded';
  }
  const nextVersion = prior.reduce((m, q) => Math.max(m, q.version), 0) + 1;
  const quote = {
    id: s.nextId++,
    inquiryId: inq.id,
    quoteNumber: `QT-${inq.referenceCode.replace('INQ-', '')}-V${nextVersion}`,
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
    expiresAt: new Date(Date.now() + holdHours * 3600000),
    status: 'sent',
    acceptedAt: null,
    acceptedByEmail: null,
    createdByEmail: user.email,
    createdAt: new Date(),
  };
  s.quotes.unshift(quote);
  inq.status = 'quoted';
  inq.assignedStaffEmail = user.email;
  res.status(201).json({ quote });
}

export function standaloneAdminManualReservation(req: AuthRequest, res: Response): void {
  const s = getStandaloneState();
  const user = syncStandaloneUser(req.user!.uid, req.user!.email ?? '');
  if (!isStaffRole(user.role)) {
    sendErr(res, 403, 'Staff authorization required.');
    return;
  }
  const customerName = sanitizeText(req.body?.customerName, 120);
  const customerEmail = sanitizeText(req.body?.customerEmail, 160).toLowerCase();
  const spaceSlug = sanitizeText(req.body?.spaceSlug, 60);
  const eventType = sanitizeText(req.body?.eventType, 80) || 'Private Event';
  const layoutPreference = sanitizeText(req.body?.layoutPreference, 40) || 'banquet';
  const eventDate = sanitizeText(req.body?.eventDate, 12);
  const startTime = sanitizeText(req.body?.startTime, 10);
  const endTime = sanitizeText(req.body?.endTime, 10);
  const guestCount = Number(req.body?.guestCount ?? 80);
  const mode = req.body?.mode === 'confirmed' ? 'confirmed' : 'held';
  if (mode === 'confirmed' && !isManagerOrAdmin(user.role)) {
    sendErr(res, 403, 'Only Managers or Administrators can confirm a manual reservation directly.');
    return;
  }
  const avail = checkStandaloneAvailability({ spaceSlug, eventDate, startTime, endTime, guestCount, layoutPreference });
  if (!avail.available) {
    sendErr(res, 409, avail.conflictReason || 'Booking conflict.');
    return;
  }
  const now = new Date();
  const holdExpiresAt = mode === 'held' ? new Date(now.getTime() + 48 * 3600000) : null;
  const newId = s.nextId++;
  const { interval } = createStandaloneAllocationHelper(
    spaceSlug,
    newId,
    mode === 'confirmed' ? 'confirmed' : 'hold',
    eventDate,
    startTime,
    endTime,
    holdExpiresAt,
    user.email,
  );
  const calc = calculateStandaloneEstimate({ spaceSlug, hours: interval.durationHours });
  const reservation = {
    id: newId,
    bookingRef: `EVH-${now.getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
    inquiryId: null,
    quoteId: null,
    userUid: null,
    customerName,
    customerEmail,
    spaceSlug,
    eventType,
    layoutPreference,
    guestCount,
    eventDate,
    startTime,
    endTime,
    eventStartUtc: interval.eventStartUtc,
    eventEndUtc: interval.eventEndUtc,
    bufferedStartUtc: interval.bufferedStartUtc,
    bufferedEndUtc: interval.bufferedEndUtc,
    venueTimezone: 'America/Los_Angeles',
    status: mode,
    holdExpiresAt,
    totalCents: calc.totalCents,
    depositDueCents: calc.depositRequiredCents,
    depositPaidCents: 0,
    balanceDueCents: calc.totalCents,
    balanceDueDate: new Date(interval.eventStartUtc.getTime() - 14 * 86400000).toISOString().slice(0, 10),
    policySnapshot: 'Desk-issued reservation subject to standard EventHall terms.',
    cancellationReason: null,
    refundStatus: 'none',
    checklist: [],
    documents: [],
    runOfShow: [],
    vendors: [],
    guestDetails: null,
    createdAt: now,
    updatedAt: now,
  };
  s.reservations.unshift(reservation);
  res.status(201).json({ reservation });
}

export function standaloneAdminBlackout(req: AuthRequest, res: Response): void {
  const s = getStandaloneState();
  const user = syncStandaloneUser(req.user!.uid, req.user!.email ?? '');
  if (!isManagerOrAdmin(user.role)) {
    sendErr(res, 403, 'Manager or Administrator role is required.');
    return;
  }
  const spaceSlug = sanitizeText(req.body?.spaceSlug, 60);
  const eventDate = sanitizeText(req.body?.eventDate, 12);
  const startTime = sanitizeText(req.body?.startTime, 10) || '08:00';
  const endTime = sanitizeText(req.body?.endTime, 10) || '18:00';
  const reason = sanitizeText(req.body?.reason, 240);
  const avail = checkStandaloneAvailability({ spaceSlug, eventDate, startTime, endTime, guestCount: 1 });
  if (!avail.available) {
    sendErr(res, 409, 'Cannot place blackout: an active reservation or hold overlaps this window.');
    return;
  }
  const { allocations } = createStandaloneAllocationHelper(
    spaceSlug,
    null,
    'blackout',
    eventDate,
    startTime,
    endTime,
    null,
    user.email,
    reason,
  );
  void s;
  res.status(201).json({ allocations });
}

export function standaloneAdminReleaseBlackout(req: AuthRequest, res: Response): void {
  const s = getStandaloneState();
  const user = syncStandaloneUser(req.user!.uid, req.user!.email ?? '');
  if (!isManagerOrAdmin(user.role)) {
    sendErr(res, 403, 'Manager or Administrator role is required.');
    return;
  }
  const alloc = s.allocations.find((a) => a.id === Number(req.params.id));
  if (!alloc || alloc.allocationType !== 'blackout') {
    sendErr(res, 404, 'Blackout allocation not found.');
    return;
  }
  alloc.active = false;
  res.json({ released: true });
}

export function standaloneAdminResolveChangeRequest(req: AuthRequest, res: Response): void {
  const s = getStandaloneState();
  const user = syncStandaloneUser(req.user!.uid, req.user!.email ?? '');
  if (!isManagerOrAdmin(user.role)) {
    sendErr(res, 403, 'Manager or Administrator role is required.');
    return;
  }
  const cr = s.changeRequests.find((c) => c.id === Number(req.params.id));
  if (!cr || cr.status !== 'pending') {
    sendErr(res, 404, 'Pending change request not found.');
    return;
  }
  const resRow = s.reservations.find((r) => r.id === cr.reservationId);
  if (!resRow) {
    sendErr(res, 404, 'Reservation not found.');
    return;
  }
  const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';
  if (decision === 'rejected') {
    cr.status = 'rejected';
    cr.reviewedByEmail = user.email;
    res.json({ changeRequest: cr, reservation: resRow });
    return;
  }
  const avail = checkStandaloneAvailability({
    spaceSlug: cr.proposedSpaceSlug,
    eventDate: cr.proposedDate,
    startTime: cr.proposedStartTime,
    endTime: cr.proposedEndTime,
    guestCount: cr.proposedGuestCount,
    excludeReservationId: resRow.id,
  });
  if (!avail.available) {
    sendErr(res, 409, 'Proposed slot conflicts with another booking or blackout.');
    return;
  }
  for (const a of s.allocations) {
    if (a.reservationId === resRow.id) a.active = false;
  }
  const { interval } = createStandaloneAllocationHelper(
    cr.proposedSpaceSlug,
    resRow.id,
    resRow.status === 'confirmed' ? 'confirmed' : 'hold',
    cr.proposedDate,
    cr.proposedStartTime,
    cr.proposedEndTime,
    resRow.holdExpiresAt,
    user.email,
  );
  resRow.spaceSlug = cr.proposedSpaceSlug;
  resRow.eventDate = cr.proposedDate;
  resRow.startTime = cr.proposedStartTime;
  resRow.endTime = cr.proposedEndTime;
  resRow.guestCount = cr.proposedGuestCount;
  resRow.eventStartUtc = interval.eventStartUtc;
  resRow.eventEndUtc = interval.eventEndUtc;
  resRow.bufferedStartUtc = interval.bufferedStartUtc;
  resRow.bufferedEndUtc = interval.bufferedEndUtc;
  cr.status = 'approved';
  cr.reviewedByEmail = user.email;
  res.json({ changeRequest: cr, reservation: resRow });
}

export function standaloneAdminRefund(req: AuthRequest, res: Response): void {
  const s = getStandaloneState();
  const user = syncStandaloneUser(req.user!.uid, req.user!.email ?? '');
  if (!isManagerOrAdmin(user.role)) {
    sendErr(res, 403, 'Manager or Administrator authority is required for refunds.');
    return;
  }
  const pay = s.payments.find((p) => p.id === Number(req.params.id));
  const refundAmountCents = Number(req.body?.refundAmountCents ?? 0);
  if (!pay || refundAmountCents <= 0 || refundAmountCents > pay.amountCents) {
    sendErr(res, 409, 'Payment is not eligible for this refund.');
    return;
  }
  pay.status = refundAmountCents === pay.amountCents ? 'refunded' : 'partially_refunded';
  const resRow = s.reservations.find((r) => r.id === pay.reservationId);
  if (resRow) resRow.refundStatus = pay.status;
  res.json({ payment: pay });
}

export function standaloneAdminUpdateReservationStatus(req: AuthRequest, res: Response): void {
  const s = getStandaloneState();
  const user = syncStandaloneUser(req.user!.uid, req.user!.email ?? '');
  if (!isManagerOrAdmin(user.role)) {
    sendErr(res, 403, 'Manager or Administrator authority required.');
    return;
  }
  const resRow = s.reservations.find((r) => r.id === Number(req.params.id));
  const nextStatus = sanitizeText(req.body?.status, 30);
  if (!resRow || !['confirmed', 'completed'].includes(nextStatus)) {
    sendErr(res, 404, 'Reservation or status invalid.');
    return;
  }
  resRow.status = nextStatus;
  resRow.holdExpiresAt = null;
  if (nextStatus === 'confirmed') {
    for (const a of s.allocations) {
      if (a.reservationId === resRow.id && a.active) {
        a.allocationType = 'confirmed';
        a.expiresAt = null;
      }
    }
  }
  res.json({ reservation: resRow });
}

export function standaloneAdminUpdateGallery(req: AuthRequest, res: Response): void {
  const s = getStandaloneState();
  const user = syncStandaloneUser(req.user!.uid, req.user!.email ?? '');
  if (!isStaffRole(user.role)) {
    sendErr(res, 403, 'Staff authorization required.');
    return;
  }
  const item = s.gallery.find((g) => g.id === Number(req.params.id));
  if (!item) {
    sendErr(res, 404, 'Gallery item not found.');
    return;
  }
  if (typeof req.body?.published === 'boolean') item.published = req.body.published;
  if (req.body?.caption !== undefined) item.caption = sanitizeText(req.body.caption, 400);
  if (req.body?.altText !== undefined) item.altText = sanitizeText(req.body.altText, 300);
  res.json({ item });
}

export function standaloneAdminUpdateUserRole(req: AuthRequest, res: Response): void {
  const s = getStandaloneState();
  const user = syncStandaloneUser(req.user!.uid, req.user!.email ?? '');
  if (user.role !== 'admin') {
    sendErr(res, 403, 'Administrator role required.');
    return;
  }
  const target = s.users.find((u) => u.id === Number(req.params.id));
  const role = sanitizeText(req.body?.role, 30);
  if (!target || !['customer', 'coordinator', 'manager', 'admin'].includes(role)) {
    sendErr(res, 422, 'Invalid user or role.');
    return;
  }
  target.role = role;
  res.json({ user: target });
}

export function standaloneAdminUpdateTour(req: AuthRequest, res: Response): void {
  const s = getStandaloneState();
  const user = syncStandaloneUser(req.user!.uid, req.user!.email ?? '');
  if (!isStaffRole(user.role)) {
    sendErr(res, 403, 'Staff authorization required.');
    return;
  }
  const tour = s.tours.find((t) => t.id === Number(req.params.id));
  const status = sanitizeText(req.body?.status, 30);
  if (!tour || !['pending', 'scheduled', 'completed', 'canceled'].includes(status)) {
    sendErr(res, 422, 'Tour or status invalid.');
    return;
  }
  tour.status = status;
  res.json({ tour });
}

export function standaloneAdminExtendHold(req: AuthRequest, res: Response): void {
  const s = getStandaloneState();
  const user = syncStandaloneUser(req.user!.uid, req.user!.email ?? '');
  if (!isManagerOrAdmin(user.role)) {
    sendErr(res, 403, 'Manager or Administrator authority required.');
    return;
  }
  const resRow = s.reservations.find((r) => r.id === Number(req.params.id));
  if (!resRow || resRow.status !== 'held') {
    sendErr(res, 409, 'Only active held reservations can be extended.');
    return;
  }
  const hours = Math.min(72, Math.max(12, Number(req.body?.hours ?? 24)));
  const base = resRow.holdExpiresAt && resRow.holdExpiresAt.getTime() > Date.now() ? resRow.holdExpiresAt : new Date();
  const nextExpiry = new Date(base.getTime() + hours * 3600000);
  resRow.holdExpiresAt = nextExpiry;
  for (const a of s.allocations) {
    if (a.reservationId === resRow.id && a.active) a.expiresAt = nextExpiry;
  }
  res.json({ reservation: resRow });
}
