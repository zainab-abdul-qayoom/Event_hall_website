import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
  type FunctionDeclaration,
  type Part,
} from '@google/genai';
import { and, asc, desc, eq, gt, inArray, lt, or } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../db/index.ts';
import {
  calculateStandaloneEstimate,
  checkStandaloneAvailability,
  getStandaloneCatalogPayload,
  getStandaloneState,
  reconcileStandaloneExpiredHolds,
} from './standaloneStore.ts';
import {
  allocations,
  changeRequests,
  faqs,
  inquiries,
  packages,
  payments,
  quotes,
  reservations,
  spaces,
  tourRequests,
} from '../db/schema.ts';
import {
  calculateServerEstimate,
  checkAvailability,
  computeBufferedIntervalUtc,
  getConflictingResourceSlugs,
  reconcileExpiredHoldsTx,
  recordAuditAndOutboxTx,
} from '../services/bookingEngine.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface ChatTurnMessage {
  role: 'user' | 'model';
  text: string;
}

export interface ToolTraceEntry {
  toolName: string;
  args: Record<string, unknown>;
  summary: string;
}

export interface ChatbotReply {
  reply: string;
  toolTraces: ToolTraceEntry[];
  mutatedData: boolean;
  model: string;
}

function fmtUsd(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(cents / 100);
}

// -----------------------------------------------------------------------------
// CUSTOMER CONCIERGE DECLARATIONS
// -----------------------------------------------------------------------------
const customerTools: FunctionDeclaration[] = [
  {
    name: 'getCustomerPortfolio',
    description:
      'Fetch the signed-in customer’s own inquiries, versioned quotes, active holds, confirmed reservations, checklists, Run-of-Show timelines, vendors, dietary roster, and payments.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        focusBookingRef: {
          type: Type.STRING,
          description: 'Optional booking reference (e.g. EVH-2026-5012) to filter or highlight.',
        },
      },
    },
  },
  {
    name: 'checkSpaceAvailability',
    description:
      'Check live EventHall room availability, capacity fit, setup/cleanup buffer conflicts, and shared-wing conflicts for a date and time window.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        spaceSlug: {
          type: Type.STRING,
          description: 'Space slug: grand-ballroom, east-hall, west-loggia, glass-conservatory, or terrace-pavilion.',
        },
        eventDate: {
          type: Type.STRING,
          description: 'Event date in YYYY-MM-DD format.',
        },
        startTime: {
          type: Type.STRING,
          description: 'Start time in HH:mm 24h format (e.g. 17:00).',
        },
        endTime: {
          type: Type.STRING,
          description: 'End time in HH:mm 24h format (e.g. 22:30).',
        },
        guestCount: {
          type: Type.INTEGER,
          description: 'Estimated number of guests.',
        },
        layoutPreference: {
          type: Type.STRING,
          description: 'Optional layout id: banquet, estate, theater, or cocktail.',
        },
      },
      required: ['spaceSlug', 'eventDate', 'startTime', 'endTime', 'guestCount'],
    },
  },
  {
    name: 'calculatePackageQuoteEstimate',
    description:
      'Compute a transparent server-side price estimate including base rental/package rate, add-ons, 18% service fee, 8.5% tax, and required deposit.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        spaceSlug: {
          type: Type.STRING,
          description: 'Space slug (grand-ballroom, east-hall, west-loggia, glass-conservatory, terrace-pavilion).',
        },
        packageSlug: {
          type: Type.STRING,
          description: 'Optional package slug: signature-celebration, grand-estate-wedding, executive-summit, or philanthropic-black-tie.',
        },
        addOnIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Optional add-on IDs such as floral-atelier, sommelier-bar, valet-team, string-quartet, arch-lighting, broadcast-kit.',
        },
        hours: {
          type: Type.NUMBER,
          description: 'Requested event duration in hours (2 to 18).',
        },
      },
      required: ['spaceSlug'],
    },
  },
  {
    name: 'getVenueCatalogInfo',
    description:
      'Retrieve published venue spaces, capacities, dimensions, amenities, packages, add-ons, and official booking/cancellation FAQs.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        topic: {
          type: Type.STRING,
          description: 'Optional focus area: spaces, packages, policies, or all.',
        },
      },
    },
  },
  {
    name: 'addReservationChecklistTask',
    description:
      'Add a new custom planning checklist task onto one of the customer’s active reservations.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        bookingRef: {
          type: Type.STRING,
          description: 'Booking reference code (e.g. EVH-2026-5012).',
        },
        title: {
          type: Type.STRING,
          description: 'Clear checklist task title.',
        },
        dueLabel: {
          type: Type.STRING,
          description: 'Short due window label (e.g. 14 days prior, This Friday).',
        },
      },
      required: ['bookingRef', 'title', 'dueLabel'],
    },
  },
  {
    name: 'addRunOfShowCue',
    description:
      'Append a scheduled production cue onto a customer’s Run-of-Show timeline on an active reservation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        bookingRef: {
          type: Type.STRING,
          description: 'Booking reference code (e.g. EVH-2026-5012).',
        },
        time: {
          type: Type.STRING,
          description: 'Cue start time in HH:mm 24h format.',
        },
        durationMins: {
          type: Type.INTEGER,
          description: 'Duration in minutes.',
        },
        title: {
          type: Type.STRING,
          description: 'Milestone title (e.g. Champagne Tower Sabrage & Welcome Toast).',
        },
        location: {
          type: Type.STRING,
          description: 'Room zone (e.g. Marble Foyer, Central Dance Floor).',
        },
        lead: {
          type: Type.STRING,
          description: 'Responsible lead (e.g. Sommelier, Venue Captain).',
        },
        category: {
          type: Type.STRING,
          description: 'One of: setup, guest, catering, av, strike.',
        },
      },
      required: ['bookingRef', 'time', 'durationMins', 'title', 'location', 'lead', 'category'],
    },
  },
];

// -----------------------------------------------------------------------------
// STAFF / ADMIN COPILOT DECLARATIONS
// -----------------------------------------------------------------------------
const staffTools: FunctionDeclaration[] = [
  {
    name: 'getOperationsSnapshot',
    description:
      'Get live executive KPIs across EventHall: inquiry funnel counts, active holds & expiry urgency, confirmed bookings, settled revenue, outstanding balances, pending change requests, tour queue, and room utilization.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        includeBreakdowns: {
          type: Type.BOOLEAN,
          description: 'Whether to include per-room utilization and hold expiry details.',
        },
      },
    },
  },
  {
    name: 'searchPipelineAndBookings',
    description:
      'Search leads/inquiries, reservations, quotes, and tour requests by client name, email, status, or spaceSlug.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Optional text query for client name, email, reference code, or event type.',
        },
        status: {
          type: Type.STRING,
          description: 'Optional status filter (new, reviewing, quoted, held, confirmed, canceled, completed).',
        },
        spaceSlug: {
          type: Type.STRING,
          description: 'Optional space slug filter.',
        },
      },
    },
  },
  {
    name: 'inspectSpaceConflicts',
    description:
      'Run a conflict and shared-wing resource check (Grand Ballroom <-> East Hall / West Salon) including setup/cleanup buffers for any date window.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        spaceSlug: { type: Type.STRING },
        eventDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
        startTime: { type: Type.STRING, description: 'HH:mm' },
        endTime: { type: Type.STRING, description: 'HH:mm' },
        guestCount: { type: Type.INTEGER },
      },
      required: ['spaceSlug', 'eventDate', 'startTime', 'endTime', 'guestCount'],
    },
  },
  {
    name: 'simulateServerQuote',
    description:
      'Run the server-authoritative pricing calculator to preview quote totals, tax, 18% service fee, optional manager discount, and required deposit.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        spaceSlug: { type: Type.STRING },
        packageSlug: { type: Type.STRING },
        addOnIds: { type: Type.ARRAY, items: { type: Type.STRING } },
        hours: { type: Type.NUMBER },
        discountDollars: { type: Type.NUMBER, description: 'Manager courtesy discount in USD.' },
      },
      required: ['spaceSlug'],
    },
  },
  {
    name: 'updateInquiryWorkflow',
    description:
      'Update a lead inquiry status (reviewing, quoted, closed) and append staff follow-up notes with an immutable audit trail entry.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        referenceCode: {
          type: Type.STRING,
          description: 'Inquiry reference code (e.g. INQ-2026-1042).',
        },
        status: {
          type: Type.STRING,
          description: 'New status: new, reviewing, quoted, or closed.',
        },
        staffNotes: {
          type: Type.STRING,
          description: 'Updated or appended internal staff follow-up note.',
        },
      },
      required: ['referenceCode'],
    },
  },
  {
    name: 'manageTourStatus',
    description:
      'Update a tour request status (scheduled, completed, canceled) with audit logging.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        referenceCode: {
          type: Type.STRING,
          description: 'Tour reference code (e.g. TOUR-2026-312).',
        },
        status: {
          type: Type.STRING,
          description: 'One of: pending, scheduled, completed, canceled.',
        },
      },
      required: ['referenceCode', 'status'],
    },
  },
];

// -----------------------------------------------------------------------------
// TOOL EXECUTORS
// -----------------------------------------------------------------------------
async function executeCustomerTool(
  name: string,
  args: Record<string, unknown>,
  ctx: { uid: string; email: string; role: string },
): Promise<{ result: unknown; summary: string; mutated?: boolean }> {
  const emailLower = ctx.email.toLowerCase();

  if (!isDatabaseConfigured()) {
    reconcileStandaloneExpiredHolds();
    const s = getStandaloneState();
    switch (name) {
      case 'getCustomerPortfolio': {
        const focusRef = typeof args.focusBookingRef === 'string' ? args.focusBookingRef.trim().toUpperCase() : '';
        const myInqs = s.inquiries.filter((i) => i.userUid === ctx.uid || i.contactEmail.toLowerCase() === emailLower);
        const inqIds = new Set(myInqs.map((i) => i.id));
        const myQuotes = s.quotes.filter((q) => inqIds.has(q.inquiryId));
        const myRes = s.reservations.filter((r) => r.userUid === ctx.uid || r.customerEmail.toLowerCase() === emailLower);
        const filteredRes = focusRef ? myRes.filter((r) => r.bookingRef === focusRef) : myRes;
        const resIds = new Set(myRes.map((r) => r.id));
        const myPays = s.payments.filter((p) => resIds.has(p.reservationId));
        return {
          summary: `Loaded ${myRes.length} reservations, ${myQuotes.length} quotes, ${myInqs.length} inquiries`,
          result: {
            reservations: filteredRes.map((r) => ({
              bookingRef: r.bookingRef,
              eventType: r.eventType,
              spaceSlug: r.spaceSlug,
              eventDate: r.eventDate,
              startTime: r.startTime,
              endTime: r.endTime,
              guestCount: r.guestCount,
              status: r.status,
              holdExpiresAt: r.holdExpiresAt,
              totalFormatted: fmtUsd(r.totalCents),
              depositPaidFormatted: fmtUsd(r.depositPaidCents),
              balanceDueFormatted: fmtUsd(r.balanceDueCents),
              balanceDueDate: r.balanceDueDate,
              checklist: r.checklist,
              runOfShow: r.runOfShow,
              vendors: r.vendors,
              guestDetails: r.guestDetails,
            })),
            quotes: myQuotes.map((q) => ({
              quoteNumber: q.quoteNumber,
              version: q.version,
              spaceSlug: q.spaceSlug,
              eventDate: q.eventDate,
              status: q.status,
              totalFormatted: fmtUsd(q.totalCents),
              depositRequiredFormatted: fmtUsd(q.depositRequiredCents),
              expiresAt: q.expiresAt,
              termsSnapshot: q.termsSnapshot,
            })),
            inquiries: myInqs.map((i) => ({
              referenceCode: i.referenceCode,
              eventType: i.eventType,
              spaceSlug: i.spaceSlug,
              eventDate: i.eventDate,
              guestCount: i.guestCount,
              status: i.status,
            })),
            payments: myPays.map((p) => ({
              providerRef: p.providerRef,
              amountFormatted: fmtUsd(p.amountCents),
              paymentType: p.paymentType,
              status: p.status,
            })),
          },
        };
      }
      case 'checkSpaceAvailability': {
        const spaceSlug = String(args.spaceSlug ?? 'grand-ballroom');
        const eventDate = String(args.eventDate ?? '');
        const availability = checkStandaloneAvailability({
          spaceSlug,
          eventDate,
          startTime: String(args.startTime ?? '17:00'),
          endTime: String(args.endTime ?? '22:00'),
          guestCount: Number(args.guestCount ?? 100),
          layoutPreference: typeof args.layoutPreference === 'string' ? args.layoutPreference : undefined,
        });
        return { summary: `${spaceSlug} on ${eventDate}: ${availability.available ? 'Available' : 'Unavailable'}`, result: availability };
      }
      case 'calculatePackageQuoteEstimate': {
        const estimate = calculateStandaloneEstimate({
          spaceSlug: String(args.spaceSlug ?? 'grand-ballroom'),
          packageSlug: typeof args.packageSlug === 'string' ? args.packageSlug : undefined,
          addOnIds: Array.isArray(args.addOnIds) ? args.addOnIds.map(String) : [],
          hours: args.hours ? Number(args.hours) : undefined,
        });
        return {
          summary: `Server estimate ${fmtUsd(estimate.totalCents)} (Deposit ${fmtUsd(estimate.depositRequiredCents)})`,
          result: { ...estimate, totalFormatted: fmtUsd(estimate.totalCents), depositRequiredFormatted: fmtUsd(estimate.depositRequiredCents) },
        };
      }
      case 'getVenueCatalogInfo': {
        const cat = getStandaloneCatalogPayload();
        return { summary: `Fetched ${cat.spaces.length} spaces, ${cat.packages.length} packages, ${cat.faqs.length} policies`, result: cat };
      }
      case 'addReservationChecklistTask': {
        const bookingRef = String(args.bookingRef ?? '').trim().toUpperCase();
        const resRow = s.reservations.find((r) => r.bookingRef === bookingRef);
        if (!resRow) return { summary: `Reservation ${bookingRef} not found`, result: { error: 'Reservation not found.' } };
        if (resRow.userUid !== ctx.uid && resRow.customerEmail.toLowerCase() !== emailLower) {
          return { summary: 'Permission denied', result: { error: 'Forbidden.' } };
        }
        const nextTask = {
          id: `ai-${Date.now().toString(36)}`,
          title: String(args.title ?? '').trim().slice(0, 140),
          dueLabel: String(args.dueLabel ?? 'Before event').trim().slice(0, 40),
          completed: false,
        };
        resRow.checklist = [...resRow.checklist, nextTask];
        resRow.updatedAt = new Date();
        return { summary: `Added task "${nextTask.title}" to ${bookingRef}`, mutated: true, result: { added: nextTask } };
      }
      case 'addRunOfShowCue': {
        const bookingRef = String(args.bookingRef ?? '').trim().toUpperCase();
        const resRow = s.reservations.find((r) => r.bookingRef === bookingRef);
        if (!resRow) return { summary: `Reservation ${bookingRef} not found`, result: { error: 'Reservation not found.' } };
        if (resRow.userUid !== ctx.uid && resRow.customerEmail.toLowerCase() !== emailLower) {
          return { summary: 'Permission denied', result: { error: 'Forbidden.' } };
        }
        const validCat = ['setup', 'guest', 'catering', 'av', 'strike'].includes(String(args.category))
          ? (String(args.category) as 'setup' | 'guest' | 'catering' | 'av' | 'strike')
          : 'guest';
        const newCue = {
          id: `ros-${Date.now().toString(36)}`,
          time: String(args.time ?? '18:00').slice(0, 5),
          durationMins: Math.max(5, Math.min(360, Number(args.durationMins ?? 45))),
          title: String(args.title ?? 'Program Cue').slice(0, 140),
          location: String(args.location ?? 'Main Hall').slice(0, 80),
          lead: String(args.lead ?? 'Venue Captain').slice(0, 80),
          category: validCat,
        };
        resRow.runOfShow = [...resRow.runOfShow, newCue].sort((a, b) => a.time.localeCompare(b.time));
        resRow.updatedAt = new Date();
        return { summary: `Scheduled "${newCue.title}" at ${newCue.time} in ${bookingRef}`, mutated: true, result: { cue: newCue } };
      }
      default:
        return { summary: `Unknown tool ${name}`, result: { error: 'Unsupported tool.' } };
    }
  }

  switch (name) {
    case 'getCustomerPortfolio': {
      const focusRef = typeof args.focusBookingRef === 'string' ? args.focusBookingRef.trim().toUpperCase() : '';
      const myInqs = await db
        .select()
        .from(inquiries)
        .where(or(eq(inquiries.userUid, ctx.uid), eq(inquiries.contactEmail, emailLower)))
        .orderBy(desc(inquiries.createdAt));

      const inqIds = myInqs.map((i) => i.id);
      const myQuotes =
        inqIds.length > 0
          ? await db.select().from(quotes).where(inArray(quotes.inquiryId, inqIds)).orderBy(desc(quotes.createdAt))
          : [];

      const myRes = await db
        .select()
        .from(reservations)
        .where(or(eq(reservations.userUid, ctx.uid), eq(reservations.customerEmail, emailLower)))
        .orderBy(desc(reservations.createdAt));

      const filteredRes = focusRef ? myRes.filter((r) => r.bookingRef === focusRef) : myRes;
      const resIds = myRes.map((r) => r.id);
      const myPays =
        resIds.length > 0
          ? await db.select().from(payments).where(inArray(payments.reservationId, resIds)).orderBy(desc(payments.createdAt))
          : [];

      return {
        summary: `Loaded ${myRes.length} reservations, ${myQuotes.length} quotes, ${myInqs.length} inquiries`,
        result: {
          reservations: filteredRes.map((r) => ({
            bookingRef: r.bookingRef,
            eventType: r.eventType,
            spaceSlug: r.spaceSlug,
            eventDate: r.eventDate,
            startTime: r.startTime,
            endTime: r.endTime,
            guestCount: r.guestCount,
            status: r.status,
            holdExpiresAt: r.holdExpiresAt,
            totalFormatted: fmtUsd(r.totalCents),
            depositPaidFormatted: fmtUsd(r.depositPaidCents),
            balanceDueFormatted: fmtUsd(r.balanceDueCents),
            balanceDueDate: r.balanceDueDate,
            checklist: r.checklist,
            runOfShowCount: r.runOfShow?.length ?? 0,
            runOfShow: r.runOfShow,
            vendors: r.vendors,
            guestDetails: r.guestDetails,
          })),
          quotes: myQuotes.map((q) => ({
            quoteNumber: q.quoteNumber,
            version: q.version,
            spaceSlug: q.spaceSlug,
            eventDate: q.eventDate,
            status: q.status,
            totalFormatted: fmtUsd(q.totalCents),
            depositRequiredFormatted: fmtUsd(q.depositRequiredCents),
            expiresAt: q.expiresAt,
            termsSnapshot: q.termsSnapshot,
          })),
          inquiries: myInqs.map((i) => ({
            referenceCode: i.referenceCode,
            eventType: i.eventType,
            spaceSlug: i.spaceSlug,
            eventDate: i.eventDate,
            guestCount: i.guestCount,
            status: i.status,
          })),
          payments: myPays.map((p) => ({
            providerRef: p.providerRef,
            amountFormatted: fmtUsd(p.amountCents),
            paymentType: p.paymentType,
            status: p.status,
          })),
        },
      };
    }

    case 'checkSpaceAvailability': {
      const spaceSlug = String(args.spaceSlug ?? 'grand-ballroom');
      const eventDate = String(args.eventDate ?? '');
      const startTime = String(args.startTime ?? '17:00');
      const endTime = String(args.endTime ?? '22:00');
      const guestCount = Number(args.guestCount ?? 100);
      const layoutPreference = typeof args.layoutPreference === 'string' ? args.layoutPreference : undefined;

      const availability = await checkAvailability({
        spaceSlug,
        eventDate,
        startTime,
        endTime,
        guestCount,
        layoutPreference,
      });

      return {
        summary: `${spaceSlug} on ${eventDate}: ${availability.available ? 'Available' : 'Unavailable'}`,
        result: availability,
      };
    }

    case 'calculatePackageQuoteEstimate': {
      const estimate = await calculateServerEstimate({
        spaceSlug: String(args.spaceSlug ?? 'grand-ballroom'),
        packageSlug: typeof args.packageSlug === 'string' ? args.packageSlug : undefined,
        addOnIds: Array.isArray(args.addOnIds) ? args.addOnIds.map(String) : [],
        hours: args.hours ? Number(args.hours) : undefined,
      });

      return {
        summary: `Server estimate ${fmtUsd(estimate.totalCents)} (Deposit ${fmtUsd(estimate.depositRequiredCents)})`,
        result: {
          ...estimate,
          totalFormatted: fmtUsd(estimate.totalCents),
          depositRequiredFormatted: fmtUsd(estimate.depositRequiredCents),
        },
      };
    }

    case 'getVenueCatalogInfo': {
      const [allSpaces, allPkgs, allFaqs] = await Promise.all([
        db.select().from(spaces).where(eq(spaces.published, true)).orderBy(asc(spaces.sortOrder)),
        db.select().from(packages).where(eq(packages.published, true)).orderBy(asc(packages.sortOrder)),
        db.select().from(faqs).where(eq(faqs.published, true)).orderBy(asc(faqs.sortOrder)),
      ]);
      return {
        summary: `Fetched ${allSpaces.length} spaces, ${allPkgs.length} packages, ${allFaqs.length} policies`,
        result: {
          spaces: allSpaces.map((s) => ({
            slug: s.slug,
            name: s.name,
            dimensions: s.dimensions,
            seatedCapacity: s.seatedCapacity,
            standingCapacity: s.standingCapacity,
            baseRate: fmtUsd(s.baseRateCents),
            setupBufferMinutes: s.setupBufferMinutes,
            cleanupBufferMinutes: s.cleanupBufferMinutes,
            isCombinedHall: s.isCombinedHall,
            constituentSlugs: s.constituentSlugs,
            layouts: s.layouts,
          })),
          packages: allPkgs.map((p) => ({
            slug: p.slug,
            name: p.name,
            startingPrice: fmtUsd(p.startingPriceCents),
            minHours: p.minHours,
            depositPercent: p.depositPercent,
            inclusions: p.inclusions,
            addOns: p.addOns.map((a) => ({ id: a.id, name: a.name, price: fmtUsd(a.priceCents) })),
          })),
          faqs: allFaqs,
        },
      };
    }

    case 'addReservationChecklistTask': {
      const bookingRef = String(args.bookingRef ?? '').trim().toUpperCase();
      const title = String(args.title ?? '').trim().slice(0, 140);
      const dueLabel = String(args.dueLabel ?? 'Before event').trim().slice(0, 40);

      const [resRow] = await db
        .select()
        .from(reservations)
        .where(eq(reservations.bookingRef, bookingRef));

      if (!resRow) {
        return { summary: `Reservation ${bookingRef} not found`, result: { error: 'Reservation not found.' } };
      }
      const isOwner = resRow.userUid === ctx.uid || resRow.customerEmail.toLowerCase() === emailLower;
      if (!isOwner) {
        return { summary: 'Permission denied', result: { error: 'Forbidden: you do not own this reservation.' } };
      }

      const nextTask = {
        id: `ai-${Date.now().toString(36)}`,
        title,
        dueLabel,
        completed: false,
      };
      const updatedChecklist = [...resRow.checklist, nextTask];
      await db
        .update(reservations)
        .set({ checklist: updatedChecklist, updatedAt: new Date() })
        .where(eq(reservations.id, resRow.id));

      return {
        summary: `Added task "${title}" to ${bookingRef}`,
        mutated: true,
        result: { added: nextTask, totalChecklistItems: updatedChecklist.length },
      };
    }

    case 'addRunOfShowCue': {
      const bookingRef = String(args.bookingRef ?? '').trim().toUpperCase();
      const [resRow] = await db
        .select()
        .from(reservations)
        .where(eq(reservations.bookingRef, bookingRef));

      if (!resRow) {
        return { summary: `Reservation ${bookingRef} not found`, result: { error: 'Reservation not found.' } };
      }
      const isOwner = resRow.userUid === ctx.uid || resRow.customerEmail.toLowerCase() === emailLower;
      if (!isOwner) {
        return { summary: 'Permission denied', result: { error: 'Forbidden.' } };
      }

      const validCat = ['setup', 'guest', 'catering', 'av', 'strike'].includes(String(args.category))
        ? (String(args.category) as 'setup' | 'guest' | 'catering' | 'av' | 'strike')
        : 'guest';

      const newCue = {
        id: `ros-${Date.now().toString(36)}`,
        time: String(args.time ?? '18:00').slice(0, 5),
        durationMins: Math.max(5, Math.min(360, Number(args.durationMins ?? 45))),
        title: String(args.title ?? 'Program Cue').slice(0, 140),
        location: String(args.location ?? 'Main Hall').slice(0, 80),
        lead: String(args.lead ?? 'Venue Captain').slice(0, 80),
        category: validCat,
      };

      const nextRos = [...(resRow.runOfShow ?? []), newCue].sort((a, b) => a.time.localeCompare(b.time));
      await db
        .update(reservations)
        .set({ runOfShow: nextRos, updatedAt: new Date() })
        .where(eq(reservations.id, resRow.id));

      return {
        summary: `Scheduled "${newCue.title}" at ${newCue.time} in ${bookingRef}`,
        mutated: true,
        result: { cue: newCue, totalCues: nextRos.length },
      };
    }

    default:
      return { summary: `Unknown tool ${name}`, result: { error: 'Unsupported tool.' } };
  }
}

async function executeStaffTool(
  name: string,
  args: Record<string, unknown>,
  ctx: { email: string; role: string },
): Promise<{ result: unknown; summary: string; mutated?: boolean }> {
  const isManager = ctx.role === 'manager' || ctx.role === 'admin';

  if (!isDatabaseConfigured()) {
    reconcileStandaloneExpiredHolds();
    const s = getStandaloneState();
    switch (name) {
      case 'getOperationsSnapshot': {
        const settledRevenueCents = s.payments
          .filter((p) => p.status === 'succeeded' || p.status === 'partially_refunded')
          .reduce((acc, p) => acc + p.amountCents, 0);
        const outstandingBalanceCents = s.reservations
          .filter((r) => r.status === 'confirmed' || r.status === 'held')
          .reduce((acc, r) => acc + r.balanceDueCents, 0);
        const activeHolds = s.reservations.filter((r) => r.status === 'held');
        return {
          summary: `Snapshot: ${s.reservations.length} bookings, ${fmtUsd(settledRevenueCents)} settled, ${activeHolds.length} holds`,
          result: {
            inquiriesByStatus: {
              new: s.inquiries.filter((i) => i.status === 'new').length,
              reviewing: s.inquiries.filter((i) => i.status === 'reviewing').length,
              quoted: s.inquiries.filter((i) => i.status === 'quoted').length,
              converted: s.inquiries.filter((i) => i.status === 'converted').length,
            },
            reservationsByStatus: {
              confirmed: s.reservations.filter((r) => r.status === 'confirmed').length,
              held: activeHolds.length,
              completed: s.reservations.filter((r) => r.status === 'completed').length,
              canceledPendingRefund: s.reservations.filter((r) => r.status === 'canceled' && r.refundStatus === 'pending').length,
            },
            settledRevenue: fmtUsd(settledRevenueCents),
            outstandingCollectibleBalance: fmtUsd(outstandingBalanceCents),
            pendingTours: s.tours.filter((t) => t.status === 'pending').length,
            pendingChangeRequests: s.changeRequests.filter((c) => c.status === 'pending').length,
            activeHolds,
          },
        };
      }
      case 'searchPipelineAndBookings': {
        const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
        const matchQuery = (fields: Array<string | null | undefined>) => !q || fields.some((f) => (f ?? '').toLowerCase().includes(q));
        return {
          summary: `Searched ${s.inquiries.length} inquiries, ${s.reservations.length} reservations`,
          result: {
            matchedInquiries: s.inquiries.filter((i) => matchQuery([i.referenceCode, i.contactName, i.contactEmail, i.eventType])).slice(0, 8),
            matchedReservations: s.reservations.filter((r) => matchQuery([r.bookingRef, r.customerName, r.customerEmail, r.eventType])).slice(0, 8),
            matchedTours: s.tours.filter((t) => matchQuery([t.referenceCode, t.contactName, t.eventType])).slice(0, 5),
          },
        };
      }
      case 'inspectSpaceConflicts': {
        const avail = checkStandaloneAvailability({
          spaceSlug: String(args.spaceSlug ?? 'grand-ballroom'),
          eventDate: String(args.eventDate ?? ''),
          startTime: String(args.startTime ?? '17:00'),
          endTime: String(args.endTime ?? '22:00'),
          guestCount: Number(args.guestCount ?? 100),
        });
        return { summary: `Conflict check ${args.spaceSlug}: ${avail.available ? 'Clear' : 'Conflict detected'}`, result: avail };
      }
      case 'simulateServerQuote': {
        const discountDollars = Number(args.discountDollars ?? 0);
        const discountCents = discountDollars > 0 && isManager ? Math.round(discountDollars * 100) : 0;
        const est = calculateStandaloneEstimate({
          spaceSlug: String(args.spaceSlug ?? 'grand-ballroom'),
          packageSlug: typeof args.packageSlug === 'string' ? args.packageSlug : undefined,
          addOnIds: Array.isArray(args.addOnIds) ? args.addOnIds.map(String) : [],
          hours: args.hours ? Number(args.hours) : undefined,
          discountCents,
        });
        return {
          summary: `Previewed quote: ${fmtUsd(est.totalCents)}`,
          result: { ...est, totalFormatted: fmtUsd(est.totalCents), depositRequiredFormatted: fmtUsd(est.depositRequiredCents) },
        };
      }
      case 'updateInquiryWorkflow': {
        const ref = String(args.referenceCode ?? '').trim().toUpperCase();
        const inq = s.inquiries.find((i) => i.referenceCode === ref);
        if (!inq) return { summary: `Inquiry ${ref} not found`, result: { error: 'Inquiry not found.' } };
        if (typeof args.status === 'string' && ['new', 'reviewing', 'quoted', 'closed'].includes(args.status.trim().toLowerCase())) {
          inq.status = args.status.trim().toLowerCase();
        }
        if (typeof args.staffNotes === 'string' && args.staffNotes.trim()) {
          inq.staffNotes = inq.staffNotes ? `${inq.staffNotes}\n[Copilot Note] ${args.staffNotes.trim()}` : args.staffNotes.trim();
        }
        inq.updatedAt = new Date();
        return { summary: `Updated ${ref} -> ${inq.status}`, mutated: true, result: inq };
      }
      case 'manageTourStatus': {
        const ref = String(args.referenceCode ?? '').trim().toUpperCase();
        const nextStatus = String(args.status ?? '').trim().toLowerCase();
        const tour = s.tours.find((t) => t.referenceCode === ref);
        if (!tour || !['pending', 'scheduled', 'completed', 'canceled'].includes(nextStatus)) {
          return { summary: 'Invalid tour or status', result: { error: 'Tour not found or invalid status.' } };
        }
        tour.status = nextStatus;
        return { summary: `Tour ${ref} marked ${tour.status}`, mutated: true, result: tour };
      }
      default:
        return { summary: `Unknown staff tool ${name}`, result: { error: 'Unsupported staff tool.' } };
    }
  }

  switch (name) {
    case 'getOperationsSnapshot': {
      await db.transaction(async (tx) => {
        await reconcileExpiredHoldsTx(tx);
      });

      const [allInqs, allRes, allPays, allTours, allCrs, allAllocs, allSpaces] = await Promise.all([
        db.select().from(inquiries),
        db.select().from(reservations),
        db.select().from(payments),
        db.select().from(tourRequests),
        db.select().from(changeRequests),
        db.select().from(allocations).where(eq(allocations.active, true)),
        db.select().from(spaces).orderBy(asc(spaces.sortOrder)),
      ]);

      const settledRevenueCents = allPays
        .filter((p) => p.status === 'succeeded' || p.status === 'partially_refunded')
        .reduce((acc, p) => acc + p.amountCents, 0);

      const outstandingBalanceCents = allRes
        .filter((r) => r.status === 'confirmed' || r.status === 'held')
        .reduce((acc, r) => acc + r.balanceDueCents, 0);

      const activeHolds = allRes
        .filter((r) => r.status === 'held')
        .map((r) => ({
          bookingRef: r.bookingRef,
          customerName: r.customerName,
          spaceSlug: r.spaceSlug,
          eventDate: r.eventDate,
          depositDue: fmtUsd(r.depositDueCents),
          holdExpiresAt: r.holdExpiresAt,
        }));

      const utilizationBySpace = allSpaces.map((s) => {
        const countActive = allAllocs.filter((a) => a.resourceSlug === s.slug).length;
        return { space: s.name, slug: s.slug, activeBlocks: countActive };
      });

      return {
        summary: `Snapshot: ${allRes.length} bookings, ${fmtUsd(settledRevenueCents)} settled, ${activeHolds.length} holds`,
        result: {
          inquiriesByStatus: {
            new: allInqs.filter((i) => i.status === 'new').length,
            reviewing: allInqs.filter((i) => i.status === 'reviewing').length,
            quoted: allInqs.filter((i) => i.status === 'quoted').length,
            converted: allInqs.filter((i) => i.status === 'converted').length,
          },
          reservationsByStatus: {
            confirmed: allRes.filter((r) => r.status === 'confirmed').length,
            held: activeHolds.length,
            completed: allRes.filter((r) => r.status === 'completed').length,
            canceledPendingRefund: allRes.filter((r) => r.status === 'canceled' && r.refundStatus === 'pending').length,
          },
          settledRevenue: fmtUsd(settledRevenueCents),
          outstandingCollectibleBalance: fmtUsd(outstandingBalanceCents),
          pendingTours: allTours.filter((t) => t.status === 'pending').length,
          pendingChangeRequests: allCrs.filter((c) => c.status === 'pending').length,
          activeHolds,
          utilizationBySpace,
        },
      };
    }

    case 'searchPipelineAndBookings': {
      const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
      const statusFilter = typeof args.status === 'string' ? args.status.trim().toLowerCase() : '';
      const spaceFilter = typeof args.spaceSlug === 'string' ? args.spaceSlug.trim().toLowerCase() : '';

      const [allInqs, allRes, allTours] = await Promise.all([
        db.select().from(inquiries).orderBy(desc(inquiries.createdAt)),
        db.select().from(reservations).orderBy(desc(reservations.createdAt)),
        db.select().from(tourRequests).orderBy(desc(tourRequests.createdAt)),
      ]);

      const matchQuery = (fields: Array<string | null | undefined>) =>
        !q || fields.some((f) => (f ?? '').toLowerCase().includes(q));

      const matchedInquiries = allInqs
        .filter(
          (i) =>
            matchQuery([i.referenceCode, i.contactName, i.contactEmail, i.eventType]) &&
            (!statusFilter || i.status === statusFilter) &&
            (!spaceFilter || i.spaceSlug === spaceFilter),
        )
        .slice(0, 8)
        .map((i) => ({
          referenceCode: i.referenceCode,
          contactName: i.contactName,
          eventType: i.eventType,
          spaceSlug: i.spaceSlug,
          eventDate: i.eventDate,
          guestCount: i.guestCount,
          status: i.status,
          assignedStaffEmail: i.assignedStaffEmail,
        }));

      const matchedReservations = allRes
        .filter(
          (r) =>
            matchQuery([r.bookingRef, r.customerName, r.customerEmail, r.eventType]) &&
            (!statusFilter || r.status === statusFilter) &&
            (!spaceFilter || r.spaceSlug === spaceFilter),
        )
        .slice(0, 8)
        .map((r) => ({
          bookingRef: r.bookingRef,
          customerName: r.customerName,
          eventType: r.eventType,
          spaceSlug: r.spaceSlug,
          eventDate: r.eventDate,
          status: r.status,
          total: fmtUsd(r.totalCents),
          balanceDue: fmtUsd(r.balanceDueCents),
          refundStatus: r.refundStatus,
        }));

      const matchedTours = allTours
        .filter((t) => matchQuery([t.referenceCode, t.contactName, t.eventType]) && (!spaceFilter || t.spaceSlug === spaceFilter))
        .slice(0, 5);

      return {
        summary: `Found ${matchedInquiries.length} inquiries, ${matchedReservations.length} reservations, ${matchedTours.length} tours`,
        result: { matchedInquiries, matchedReservations, matchedTours },
      };
    }

    case 'inspectSpaceConflicts': {
      const spaceSlug = String(args.spaceSlug ?? 'grand-ballroom');
      const eventDate = String(args.eventDate ?? '');
      const startTime = String(args.startTime ?? '17:00');
      const endTime = String(args.endTime ?? '22:00');
      const guestCount = Number(args.guestCount ?? 100);

      const availability = await checkAvailability({
        spaceSlug,
        eventDate,
        startTime,
        endTime,
        guestCount,
      });

      const lockSlugs = getConflictingResourceSlugs(spaceSlug);
      const [space] = await db.select().from(spaces).where(eq(spaces.slug, spaceSlug));
      let activeOverlaps: Array<{ resourceSlug: string; allocationType: string; blackoutReason: string | null }> = [];
      if (space && /^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
        const interval = computeBufferedIntervalUtc(
          eventDate,
          startTime,
          endTime,
          space.setupBufferMinutes,
          space.cleanupBufferMinutes,
        );
        activeOverlaps = await db
          .select({
            resourceSlug: allocations.resourceSlug,
            allocationType: allocations.allocationType,
            blackoutReason: allocations.blackoutReason,
          })
          .from(allocations)
          .where(
            and(
              eq(allocations.active, true),
              inArray(allocations.resourceSlug, lockSlugs),
              lt(allocations.bufferedStartUtc, interval.bufferedEndUtc),
              gt(allocations.bufferedEndUtc, interval.bufferedStartUtc),
            ),
          );
      }

      return {
        summary: `Conflict check ${spaceSlug} (${eventDate}): ${availability.available ? 'Clear' : 'Conflict detected'}`,
        result: { ...availability, inspectedResources: lockSlugs, activeOverlaps },
      };
    }

    case 'simulateServerQuote': {
      const discountDollars = Number(args.discountDollars ?? 0);
      const discountCents = discountDollars > 0 && isManager ? Math.round(discountDollars * 100) : 0;
      const est = await calculateServerEstimate({
        spaceSlug: String(args.spaceSlug ?? 'grand-ballroom'),
        packageSlug: typeof args.packageSlug === 'string' ? args.packageSlug : undefined,
        addOnIds: Array.isArray(args.addOnIds) ? args.addOnIds.map(String) : [],
        hours: args.hours ? Number(args.hours) : undefined,
        discountCents,
      });

      return {
        summary: `Previewed quote: ${fmtUsd(est.totalCents)} (Deposit ${fmtUsd(est.depositRequiredCents)})`,
        result: {
          ...est,
          discountNote:
            discountDollars > 0 && !isManager
              ? 'Note: Manager or Admin role is required to authorize discounts.'
              : undefined,
          totalFormatted: fmtUsd(est.totalCents),
          depositRequiredFormatted: fmtUsd(est.depositRequiredCents),
        },
      };
    }

    case 'updateInquiryWorkflow': {
      const ref = String(args.referenceCode ?? '').trim().toUpperCase();
      const nextStatus = typeof args.status === 'string' ? args.status.trim().toLowerCase() : '';
      const staffNotes = typeof args.staffNotes === 'string' ? args.staffNotes.trim().slice(0, 1000) : undefined;

      const [inq] = await db.select().from(inquiries).where(eq(inquiries.referenceCode, ref));
      if (!inq) {
        return { summary: `Inquiry ${ref} not found`, result: { error: 'Inquiry not found.' } };
      }

      if (nextStatus && !['new', 'reviewing', 'quoted', 'closed'].includes(nextStatus)) {
        return { summary: 'Invalid status', result: { error: 'Status must be new, reviewing, quoted, or closed.' } };
      }

      const [updated] = await db.transaction(async (tx) => {
        const mergedNotes = staffNotes
          ? inq.staffNotes
            ? `${inq.staffNotes}\n[Copilot Note] ${staffNotes}`
            : staffNotes
          : inq.staffNotes;

        const [row] = await tx
          .update(inquiries)
          .set({
            ...(nextStatus ? { status: nextStatus } : {}),
            staffNotes: mergedNotes,
            assignedStaffEmail: inq.assignedStaffEmail || ctx.email,
            updatedAt: new Date(),
          })
          .where(eq(inquiries.id, inq.id))
          .returning();

        await recordAuditAndOutboxTx(tx, {
          actorEmail: ctx.email,
          actorRole: ctx.role,
          entityType: 'inquiry',
          entityId: ref,
          action: 'inquiry_updated_via_copilot',
          beforeJson: { status: inq.status },
          afterJson: { status: row.status, staffNotes: mergedNotes },
        });
        return [row];
      });

      return {
        summary: `Updated ${ref} -> ${updated.status}`,
        mutated: true,
        result: { referenceCode: updated.referenceCode, status: updated.status, staffNotes: updated.staffNotes },
      };
    }

    case 'manageTourStatus': {
      const ref = String(args.referenceCode ?? '').trim().toUpperCase();
      const nextStatus = String(args.status ?? '').trim().toLowerCase();
      if (!['pending', 'scheduled', 'completed', 'canceled'].includes(nextStatus)) {
        return { summary: 'Invalid tour status', result: { error: 'Invalid tour status.' } };
      }

      const [tour] = await db.select().from(tourRequests).where(eq(tourRequests.referenceCode, ref));
      if (!tour) {
        return { summary: `Tour ${ref} not found`, result: { error: 'Tour request not found.' } };
      }

      const [updated] = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(tourRequests)
          .set({ status: nextStatus })
          .where(eq(tourRequests.id, tour.id))
          .returning();

        await recordAuditAndOutboxTx(tx, {
          actorEmail: ctx.email,
          actorRole: ctx.role,
          entityType: 'tour_request',
          entityId: ref,
          action: `tour_marked_${nextStatus}`,
        });
        return [row];
      });

      return {
        summary: `Tour ${ref} marked ${updated.status}`,
        mutated: true,
        result: updated,
      };
    }

    default:
      return { summary: `Unknown staff tool ${name}`, result: { error: 'Unsupported staff tool.' } };
  }
}

// -----------------------------------------------------------------------------
// ORCHESTRATOR
// -----------------------------------------------------------------------------
export async function runEventHallChatbot(params: {
  mode: 'customer' | 'staff';
  message: string;
  history: ChatTurnMessage[];
  thinkingDepth?: 'standard' | 'deep';
  userContext: { uid: string; email: string; role: string; fullName?: string };
}): Promise<ChatbotReply> {
  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';
  const todayIso = new Date().toISOString().slice(0, 10);

  const systemInstruction =
    params.mode === 'staff'
      ? `You are the EventHall Executive Operations Copilot serving authorized venue staff (${params.userContext.email}, role: ${params.userContext.role}).
Today's date is ${todayIso}. Venue timezone is America/Los_Angeles.
You have live database tools to inspect revenue KPIs, active 48h holds, room allocations, combined-wing conflicts (Grand Ballroom shares resources with East Limestone Hall and West Walnut Salon), calculate server-side quote previews, search leads/reservations, update inquiry workflows, and confirm tours.
Guidelines:
- Always call your tools before answering operational questions with numbers, statuses, or availability. Never guess prices or availability.
- Highlight urgent holds expiring soon, pending change requests, overdue balances, and shared-wing buffer risks.
- Keep responses crisp, structured with clear markdown bullets or bold figures, and actionable.
- Mention if a Manager or Admin role is required for pricing discounts or refunds if relevant.`
      : `You are the EventHall Private Event Concierge assisting ${params.userContext.fullName || params.userContext.email}.
Today's date is ${todayIso}. Venue timezone is America/Los_Angeles.
You have live tools to check the customer's own bookings/quotes/checklists/Run-of-Show, check live room availability across shared halls & setup/cleanup buffers, run accurate server-side package estimates (including 18% service fee, 8.5% tax, and 30–35% deposits), inspect venue policies, and add real checklist tasks or Run-of-Show cues onto their booking when they ask.
Guidelines:
- Be warm, refined, architectural, and concise—like a Michelin-caliber private venue director.
- Never promise a date is reserved just from an inquiry or quote; explain holds and deposit confirmation clearly.
- Remember outdoor Terrace Pavilion amplified sound curfew is 10:00 PM and indoor halls run until 12:00 AM.
- Format pricing, timelines, and room capacities cleanly using markdown lists and exact figures from tools.`;

  const declarationSet = params.mode === 'staff' ? staffTools : customerTools;

  const contents: Content[] = [
    ...params.history.slice(-10).map((m) => ({
      role: m.role,
      parts: [{ text: m.text }],
    })),
    {
      role: 'user',
      parts: [{ text: params.message }],
    },
  ];

  const thinkingLevel =
    params.thinkingDepth === 'deep' ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW;

  const toolTraces: ToolTraceEntry[] = [];
  let mutatedData = false;
  let finalReply = '';

  for (let round = 0; round < 5; round++) {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: declarationSet }],
        thinkingConfig: { thinkingLevel },
      },
    });

    const candidateContent = response.candidates?.[0]?.content;
    const functionCalls = response.functionCalls;

    if (!functionCalls || functionCalls.length === 0) {
      finalReply = response.text?.trim() || 'I completed your request.';
      break;
    }

    if (candidateContent) {
      contents.push(candidateContent);
    }

    const responseParts: Part[] = [];
    for (const fc of functionCalls) {
      const fnName = fc.name ?? 'unknown';
      const fnArgs = (fc.args ?? {}) as Record<string, unknown>;

      const execOutcome =
        params.mode === 'staff'
          ? await executeStaffTool(fnName, fnArgs, params.userContext)
          : await executeCustomerTool(fnName, fnArgs, params.userContext);

      if (execOutcome.mutated) {
        mutatedData = true;
      }

      toolTraces.push({
        toolName: fnName,
        args: fnArgs,
        summary: execOutcome.summary,
      });

      responseParts.push({
        functionResponse: {
          id: fc.id,
          name: fnName,
          response: { output: execOutcome.result },
        },
      });
    }

    contents.push({
      role: 'user',
      parts: responseParts,
    });
  }

  return {
    reply: finalReply || 'I gathered the requested details above—please let me know how you would like to proceed.',
    toolTraces,
    mutatedData,
    model,
  };
}
