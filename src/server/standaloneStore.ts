import crypto from 'crypto';
import {
  ALL_PACKAGES,
  DEFAULT_GUEST_DETAILS,
  DEFAULT_RUN_OF_SHOW,
  DEFAULT_VENDORS,
  INITIAL_FAQS,
  INITIAL_GALLERY_ITEMS,
  INITIAL_SPACES,
  INITIAL_TESTIMONIALS,
} from '../data/catalogData.ts';
import type {
  ChecklistItem,
  EventDocument,
  GuestRsvpSummary,
  QuoteLineItem,
  RunOfShowItem,
  VendorRecord,
} from '../db/schema.ts';
import {
  computeBufferedIntervalUtc,
  getAllocationsToCreate,
  getConflictingResourceSlugs,
  type AvailabilityResult,
} from '../services/bookingEngine.ts';

const OWNER_ADMIN_EMAIL = 'gondalzainab34@gmail.com';

interface StandaloneState {
  users: Array<{
    id: number;
    uid: string;
    email: string;
    fullName: string;
    phone: string;
    role: string;
    marketingConsent: boolean;
    createdAt: Date;
    updatedAt: Date;
  }>;
  spaces: Array<(typeof INITIAL_SPACES)[number] & { id: number }>;
  gallery: Array<(typeof INITIAL_GALLERY_ITEMS)[number] & { id: number }>;
  packages: Array<(typeof ALL_PACKAGES)[number] & { id: number }>;
  faqs: Array<(typeof INITIAL_FAQS)[number] & { id: number }>;
  testimonials: Array<(typeof INITIAL_TESTIMONIALS)[number] & { id: number }>;
  inquiries: Array<{
    id: number;
    referenceCode: string;
    userUid: string | null;
    contactName: string;
    contactEmail: string;
    contactPhone: string;
    eventType: string;
    spaceSlug: string;
    layoutPreference: string;
    packageSlug: string | null;
    selectedAddOnIds: string[];
    eventDate: string;
    startTime: string;
    endTime: string;
    guestCount: number;
    notes: string;
    marketingConsent: boolean;
    termsAccepted: boolean;
    status: string;
    assignedStaffEmail: string;
    staffNotes: string;
    idempotencyKey: string | null;
    createdAt: Date;
    updatedAt: Date;
  }>;
  tours: Array<{
    id: number;
    referenceCode: string;
    contactName: string;
    contactEmail: string;
    contactPhone: string;
    spaceSlug: string;
    preferredDate: string;
    preferredTime: string;
    eventType: string;
    notes: string;
    status: string;
    createdAt: Date;
  }>;
  quotes: Array<{
    id: number;
    inquiryId: number;
    quoteNumber: string;
    version: number;
    spaceSlug: string;
    eventDate: string;
    startTime: string;
    endTime: string;
    guestCount: number;
    lineItems: QuoteLineItem[];
    subtotalCents: number;
    serviceFeeCents: number;
    taxCents: number;
    discountCents: number;
    totalCents: number;
    depositRequiredCents: number;
    currency: string;
    termsSnapshot: string;
    expiresAt: Date;
    status: string;
    acceptedAt: Date | null;
    acceptedByEmail: string | null;
    createdByEmail: string;
    createdAt: Date;
  }>;
  reservations: Array<{
    id: number;
    bookingRef: string;
    inquiryId: number | null;
    quoteId: number | null;
    userUid: string | null;
    customerName: string;
    customerEmail: string;
    spaceSlug: string;
    eventType: string;
    layoutPreference: string;
    guestCount: number;
    eventDate: string;
    startTime: string;
    endTime: string;
    eventStartUtc: Date;
    eventEndUtc: Date;
    bufferedStartUtc: Date;
    bufferedEndUtc: Date;
    venueTimezone: string;
    status: string;
    holdExpiresAt: Date | null;
    totalCents: number;
    depositDueCents: number;
    depositPaidCents: number;
    balanceDueCents: number;
    balanceDueDate: string;
    policySnapshot: string;
    cancellationReason: string | null;
    refundStatus: string;
    checklist: ChecklistItem[];
    documents: EventDocument[];
    runOfShow: RunOfShowItem[];
    vendors: VendorRecord[];
    guestDetails: GuestRsvpSummary | null;
    createdAt: Date;
    updatedAt: Date;
  }>;
  allocations: Array<{
    id: number;
    resourceSlug: string;
    reservationId: number | null;
    allocationType: string;
    blackoutReason: string | null;
    eventDate: string;
    bufferedStartUtc: Date;
    bufferedEndUtc: Date;
    active: boolean;
    expiresAt: Date | null;
    createdByEmail: string;
    createdAt: Date;
  }>;
  payments: Array<{
    id: number;
    reservationId: number;
    providerRef: string;
    amountCents: number;
    currency: string;
    paymentType: string;
    status: string;
    idempotencyKey: string | null;
    createdAt: Date;
  }>;
  changeRequests: Array<{
    id: number;
    reservationId: number;
    requestedByEmail: string;
    proposedSpaceSlug: string;
    proposedDate: string;
    proposedStartTime: string;
    proposedEndTime: string;
    proposedGuestCount: number;
    notes: string;
    status: string;
    reviewedByEmail: string | null;
    createdAt: Date;
  }>;
  auditEvents: Array<{
    id: number;
    actorEmail: string;
    actorRole: string;
    entityType: string;
    entityId: string;
    action: string;
    reason: string;
    beforeJson: unknown;
    afterJson: unknown;
    createdAt: Date;
  }>;
  outboxEvents: Array<{
    id: number;
    eventType: string;
    recipientEmail: string;
    subject: string;
    payloadJson: unknown;
    status: string;
    createdAt: Date;
  }>;
  nextId: number;
}

declare global {
  var _standaloneEventHallState: StandaloneState | undefined;
}

function createInitialState(): StandaloneState {
  const now = new Date();
  const plusDays = (days: number) => {
    const d = new Date(now);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const buildTimes = (dateStr: string, start: string, end: string, setupM = 90, cleanM = 60) => {
    const startUtc = new Date(`${dateStr}T${start}:00-08:00`);
    const endUtc = new Date(`${dateStr}T${end}:00-08:00`);
    return {
      startUtc,
      endUtc,
      bufStart: new Date(startUtc.getTime() - setupM * 60000),
      bufEnd: new Date(endUtc.getTime() + cleanM * 60000),
    };
  };

  let idSeq = 1;
  const nid = () => idSeq++;

  const dElena = plusDays(12);
  const dDevon = plusDays(18);
  const dSophia = plusDays(25);
  const dZainabGala = plusDays(34);
  const dZainabSalon = plusDays(42);
  const dZainabHold = plusDays(49);
  const dAurelia = plusDays(9);
  const dPast1 = plusDays(-16);
  const quoteExp = new Date(now.getTime() + 72 * 3600000);

  const inqElena = {
    id: nid(),
    referenceCode: 'INQ-2026-1041',
    userUid: null,
    contactName: 'Elena Rostova',
    contactEmail: 'elena.rostova@example.com',
    contactPhone: '+1 (415) 555-0148',
    eventType: 'Wedding Reception',
    spaceSlug: 'grand-ballroom',
    layoutPreference: 'estate',
    packageSlug: 'grand-estate-wedding',
    selectedAddOnIds: ['floral-atelier', 'string-quartet'],
    eventDate: dElena,
    startTime: '17:00',
    endTime: '23:30',
    guestCount: 220,
    notes: 'Seeking long estate tables with candlelit limestone ambiance and early floral load-in.',
    marketingConsent: false,
    termsAccepted: true,
    status: 'quoted',
    assignedStaffEmail: 'coordinator@eventhall.studio',
    staffNotes: 'Verified catering kitchen access; issued Quote v1 with 48h hold.',
    idempotencyKey: null,
    createdAt: now,
    updatedAt: now,
  };

  const inqDevon = {
    id: nid(),
    referenceCode: 'INQ-2026-1042',
    userUid: null,
    contactName: 'Devon Sterling',
    contactEmail: 'd.sterling@sterlingpartners.example',
    contactPhone: '+1 (415) 555-0192',
    eventType: 'Corporate Summit',
    spaceSlug: 'west-loggia',
    layoutPreference: 'theater',
    packageSlug: 'executive-summit',
    selectedAddOnIds: ['broadcast-kit'],
    eventDate: dDevon,
    startTime: '09:00',
    endTime: '17:00',
    guestCount: 140,
    notes: 'Annual partner forum requiring dual lavaliers and fiber uplink for London office.',
    marketingConsent: true,
    termsAccepted: true,
    status: 'new',
    assignedStaffEmail: '',
    staffNotes: '',
    idempotencyKey: null,
    createdAt: now,
    updatedAt: now,
  };

  const inqZainabGala = {
    id: nid(),
    referenceCode: 'INQ-2026-1055',
    userUid: 'seed-admin-gondal',
    contactName: 'Zainab Gondal',
    contactEmail: OWNER_ADMIN_EMAIL,
    contactPhone: '+1 (415) 555-0101',
    eventType: 'Autumn Architectural Gala',
    spaceSlug: 'grand-ballroom',
    layoutPreference: 'banquet',
    packageSlug: 'philanthropic-black-tie',
    selectedAddOnIds: ['arch-lighting', 'sommelier-bar'],
    eventDate: dZainabGala,
    startTime: '18:00',
    endTime: '23:30',
    guestCount: 260,
    notes: 'Flagship charity dinner & silent auction with champagne welcome reception.',
    marketingConsent: true,
    termsAccepted: true,
    status: 'converted',
    assignedStaffEmail: 'manager@eventhall.studio',
    staffNotes: 'VIP house account; deposit verified and full production run-of-show drafted.',
    idempotencyKey: null,
    createdAt: now,
    updatedAt: now,
  };

  const inqZainabSalon = {
    id: nid(),
    referenceCode: 'INQ-2026-1056',
    userUid: 'seed-admin-gondal',
    contactName: 'Zainab Gondal',
    contactEmail: OWNER_ADMIN_EMAIL,
    contactPhone: '+1 (415) 555-0101',
    eventType: 'Founder Salon & Tasting',
    spaceSlug: 'terrace-pavilion',
    layoutPreference: 'cocktail',
    packageSlug: 'signature-celebration',
    selectedAddOnIds: ['floral-atelier', 'valet-team'],
    eventDate: dZainabSalon,
    startTime: '17:30',
    endTime: '21:30',
    guestCount: 85,
    notes: 'Executive twilight gathering on the stone colonnade with sommelier tasting stations.',
    marketingConsent: true,
    termsAccepted: true,
    status: 'quoted',
    assignedStaffEmail: 'coordinator@eventhall.studio',
    staffNotes: 'Quote v2 issued with twilight colonnade setup; awaiting quote acceptance.',
    idempotencyKey: null,
    createdAt: now,
    updatedAt: now,
  };

  const qtSalonV2 = {
    id: nid(),
    inquiryId: inqZainabSalon.id,
    quoteNumber: 'QT-2026-1056-V2',
    version: 2,
    spaceSlug: 'terrace-pavilion',
    eventDate: dZainabSalon,
    startTime: '17:30',
    endTime: '21:30',
    guestCount: 85,
    lineItems: [
      { label: 'Signature Celebration — Rooftop Terrace Pavilion (6h)', qty: 1, unitPriceCents: 480000, totalCents: 480000 },
      { label: 'In-House White Floral Tablescape', qty: 1, unitPriceCents: 185000, totalCents: 185000 },
      { label: 'Dedicated White-Glove Valet Team', qty: 1, unitPriceCents: 95000, totalCents: 95000 },
    ],
    subtotalCents: 760000,
    serviceFeeCents: 136800,
    taxCents: 76228,
    discountCents: 50000,
    totalCents: 923028,
    depositRequiredCents: 276908,
    currency: 'USD',
    termsSnapshot: 'Includes $500 Executive Patron courtesy credit. 30% deposit required within 48 hours of acceptance.',
    expiresAt: quoteExp,
    status: 'sent',
    acceptedAt: null,
    acceptedByEmail: null,
    createdByEmail: 'manager@eventhall.studio',
    createdAt: now,
  };

  const qtElenaV1 = {
    id: nid(),
    inquiryId: inqElena.id,
    quoteNumber: 'QT-2026-2041-V1',
    version: 1,
    spaceSlug: 'grand-ballroom',
    eventDate: dElena,
    startTime: '17:00',
    endTime: '23:30',
    guestCount: 220,
    lineItems: [
      { label: 'Grand Estate Wedding Package (10h exclusivity)', qty: 1, unitPriceCents: 920000, totalCents: 920000 },
      { label: 'In-House White Floral Tablescape', qty: 1, unitPriceCents: 240000, totalCents: 240000 },
      { label: 'Conservatory String Quartet', qty: 1, unitPriceCents: 220000, totalCents: 220000 },
    ],
    subtotalCents: 1380000,
    serviceFeeCents: 248400,
    taxCents: 138414,
    discountCents: 0,
    totalCents: 1766814,
    depositRequiredCents: 618385,
    currency: 'USD',
    termsSnapshot: '35% deposit required within 48 hours of quote acceptance to confirm reservation.',
    expiresAt: quoteExp,
    status: 'sent',
    acceptedAt: null,
    acceptedByEmail: null,
    createdByEmail: 'coordinator@eventhall.studio',
    createdAt: now,
  };

  const tGala = buildTimes(dZainabGala, '18:00', '23:30', 120, 90);
  const tHold = buildTimes(dZainabHold, '14:00', '19:00', 90, 60);
  const tSophia = buildTimes(dSophia, '18:00', '22:30', 90, 60);
  const tAurelia = buildTimes(dAurelia, '08:30', '17:30', 90, 60);
  const tPast = buildTimes(dPast1, '17:00', '23:00', 120, 90);

  const resGala = {
    id: nid(),
    bookingRef: 'EVH-2026-5012',
    inquiryId: inqZainabGala.id,
    quoteId: null,
    userUid: 'seed-admin-gondal',
    customerName: 'Zainab Gondal',
    customerEmail: OWNER_ADMIN_EMAIL,
    spaceSlug: 'grand-ballroom',
    eventType: 'Autumn Architectural Gala',
    layoutPreference: 'banquet',
    guestCount: 260,
    eventDate: dZainabGala,
    startTime: '18:00',
    endTime: '23:30',
    eventStartUtc: tGala.startUtc,
    eventEndUtc: tGala.endUtc,
    bufferedStartUtc: tGala.bufStart,
    bufferedEndUtc: tGala.bufEnd,
    venueTimezone: 'America/Los_Angeles',
    status: 'confirmed',
    holdExpiresAt: null,
    totalCents: 1888443,
    depositDueCents: 660955,
    depositPaidCents: 660955,
    balanceDueCents: 1227488,
    balanceDueDate: plusDays(20),
    policySnapshot: 'Standard 90-day cancellation / 12-month reschedule credit policy.',
    cancellationReason: null,
    refundStatus: 'none',
    checklist: [
      { id: 'c1', title: 'Settle 35% Gala Deposit', dueLabel: 'Completed', completed: true },
      { id: 'c2', title: 'Approve 26-Table Banquet Floor Plan & Podium Placement', dueLabel: '21 days prior', completed: true },
      { id: 'c3', title: 'Collect String Ensemble COI Certificate', dueLabel: '14 days prior', completed: false },
      { id: 'c4', title: 'Lock Final Guest Count & Dietary Matrix', dueLabel: '10 days prior', completed: false },
    ],
    documents: [
      { id: 'doc-zg-1', title: 'Deposit Receipt — PAY-2026-9901', docType: 'receipt' as const, updatedAt: now.toISOString() },
      { id: 'doc-zg-2', title: 'Signed Gala Venue Agreement', docType: 'contract' as const, updatedAt: now.toISOString() },
    ],
    runOfShow: DEFAULT_RUN_OF_SHOW,
    vendors: DEFAULT_VENDORS,
    guestDetails: {
      ...DEFAULT_GUEST_DETAILS,
      invitedCount: 280,
      confirmedRsvp: 248,
      declinedRsvp: 16,
      tablesPlanned: 26,
    },
    createdAt: now,
    updatedAt: now,
  };

  const resHold = {
    id: nid(),
    bookingRef: 'EVH-2026-5018',
    inquiryId: null,
    quoteId: null,
    userUid: 'seed-admin-gondal',
    customerName: 'Zainab Gondal',
    customerEmail: OWNER_ADMIN_EMAIL,
    spaceSlug: 'glass-conservatory',
    eventType: 'Spring Patron Brunch',
    layoutPreference: 'estate',
    guestCount: 110,
    eventDate: dZainabHold,
    startTime: '14:00',
    endTime: '19:00',
    eventStartUtc: tHold.startUtc,
    eventEndUtc: tHold.endUtc,
    bufferedStartUtc: tHold.bufStart,
    bufferedEndUtc: tHold.bufEnd,
    venueTimezone: 'America/Los_Angeles',
    status: 'held',
    holdExpiresAt: new Date(now.getTime() + 39 * 3600000),
    totalCents: 718200,
    depositDueCents: 215460,
    depositPaidCents: 0,
    balanceDueCents: 718200,
    balanceDueDate: plusDays(35),
    policySnapshot: '48-hour courtesy hold on Botanical Conservatory; 30% deposit secures confirmation.',
    cancellationReason: null,
    refundStatus: 'none',
    checklist: [
      { id: 'h1', title: 'Complete Deposit Checkout Before 48h Hold Expiry', dueLabel: 'Urgent · < 40h', completed: false },
    ],
    documents: [],
    runOfShow: DEFAULT_RUN_OF_SHOW.slice(0, 4),
    vendors: DEFAULT_VENDORS.slice(0, 2),
    guestDetails: DEFAULT_GUEST_DETAILS,
    createdAt: now,
    updatedAt: now,
  };

  const resSophia = {
    id: nid(),
    bookingRef: 'EVH-2026-4091',
    inquiryId: null,
    quoteId: null,
    userUid: null,
    customerName: 'Sophia & Liam Chen',
    customerEmail: 'sophia.chen@example.com',
    spaceSlug: 'glass-conservatory',
    eventType: 'Milestone Dinner',
    layoutPreference: 'estate',
    guestCount: 95,
    eventDate: dSophia,
    startTime: '18:00',
    endTime: '22:30',
    eventStartUtc: tSophia.startUtc,
    eventEndUtc: tSophia.endUtc,
    bufferedStartUtc: tSophia.bufStart,
    bufferedEndUtc: tSophia.bufEnd,
    venueTimezone: 'America/Los_Angeles',
    status: 'confirmed',
    holdExpiresAt: null,
    totalCents: 793786,
    depositDueCents: 238136,
    depositPaidCents: 238136,
    balanceDueCents: 555650,
    balanceDueDate: plusDays(11),
    policySnapshot: 'Standard 90-day cancellation policy.',
    cancellationReason: null,
    refundStatus: 'none',
    checklist: [{ id: 'c1', title: 'Approve Conservatory Estate Floor Plan', dueLabel: '21 days prior', completed: true }],
    documents: [],
    runOfShow: DEFAULT_RUN_OF_SHOW,
    vendors: DEFAULT_VENDORS,
    guestDetails: DEFAULT_GUEST_DETAILS,
    createdAt: now,
    updatedAt: now,
  };

  const resAurelia = {
    id: nid(),
    bookingRef: 'EVH-2026-4104',
    inquiryId: null,
    quoteId: null,
    userUid: null,
    customerName: 'Marcus Vance · Aurelia Capital',
    customerEmail: 'events@aureliacapital.example',
    spaceSlug: 'west-loggia',
    eventType: 'Annual Partner Forum',
    layoutPreference: 'theater',
    guestCount: 155,
    eventDate: dAurelia,
    startTime: '08:30',
    endTime: '17:30',
    eventStartUtc: tAurelia.startUtc,
    eventEndUtc: tAurelia.endUtc,
    bufferedStartUtc: tAurelia.bufStart,
    bufferedEndUtc: tAurelia.bufEnd,
    venueTimezone: 'America/Los_Angeles',
    status: 'confirmed',
    holdExpiresAt: null,
    totalCents: 1142000,
    depositDueCents: 342600,
    depositPaidCents: 1142000,
    balanceDueCents: 0,
    balanceDueDate: plusDays(-5),
    policySnapshot: 'Full contract paid in advance.',
    cancellationReason: null,
    refundStatus: 'none',
    checklist: [{ id: 'a1', title: 'Verify 10 Gbps Broadcast VLAN', dueLabel: 'Done', completed: true }],
    documents: [],
    runOfShow: DEFAULT_RUN_OF_SHOW,
    vendors: DEFAULT_VENDORS,
    guestDetails: DEFAULT_GUEST_DETAILS,
    createdAt: now,
    updatedAt: now,
  };

  const resPast = {
    id: nid(),
    bookingRef: 'EVH-2026-3910',
    inquiryId: null,
    quoteId: null,
    userUid: null,
    customerName: 'Camille & Henrik Lindholm',
    customerEmail: 'camille.lindholm@example.com',
    spaceSlug: 'grand-ballroom',
    eventType: 'Autumn Wedding Reception',
    layoutPreference: 'estate',
    guestCount: 240,
    eventDate: dPast1,
    startTime: '17:00',
    endTime: '23:00',
    eventStartUtc: tPast.startUtc,
    eventEndUtc: tPast.endUtc,
    bufferedStartUtc: tPast.bufStart,
    bufferedEndUtc: tPast.bufEnd,
    venueTimezone: 'America/Los_Angeles',
    status: 'completed',
    holdExpiresAt: null,
    totalCents: 1645000,
    depositDueCents: 575750,
    depositPaidCents: 1645000,
    balanceDueCents: 0,
    balanceDueDate: plusDays(-30),
    policySnapshot: 'Grand Estate Wedding final settlement completed.',
    cancellationReason: null,
    refundStatus: 'none',
    checklist: [{ id: 'p1', title: 'Post-event inspection closed', dueLabel: 'Closed', completed: true }],
    documents: [],
    runOfShow: DEFAULT_RUN_OF_SHOW,
    vendors: DEFAULT_VENDORS,
    guestDetails: DEFAULT_GUEST_DETAILS,
    createdAt: now,
    updatedAt: now,
  };

  const allocRows: StandaloneState['allocations'] = [
    ...['grand-ballroom', 'east-hall', 'west-loggia'].map((slug) => ({
      id: nid(),
      resourceSlug: slug,
      reservationId: resGala.id,
      allocationType: 'confirmed',
      blackoutReason: null,
      eventDate: dZainabGala,
      bufferedStartUtc: tGala.bufStart,
      bufferedEndUtc: tGala.bufEnd,
      active: true,
      expiresAt: null,
      createdByEmail: 'system@eventhall.studio',
      createdAt: now,
    })),
    {
      id: nid(),
      resourceSlug: 'glass-conservatory',
      reservationId: resHold.id,
      allocationType: 'hold',
      blackoutReason: null,
      eventDate: dZainabHold,
      bufferedStartUtc: tHold.bufStart,
      bufferedEndUtc: tHold.bufEnd,
      active: true,
      expiresAt: resHold.holdExpiresAt,
      createdByEmail: 'system@eventhall.studio',
      createdAt: now,
    },
    {
      id: nid(),
      resourceSlug: 'glass-conservatory',
      reservationId: resSophia.id,
      allocationType: 'confirmed',
      blackoutReason: null,
      eventDate: dSophia,
      bufferedStartUtc: tSophia.bufStart,
      bufferedEndUtc: tSophia.bufEnd,
      active: true,
      expiresAt: null,
      createdByEmail: 'system@eventhall.studio',
      createdAt: now,
    },
    ...['west-loggia', 'grand-ballroom'].map((slug) => ({
      id: nid(),
      resourceSlug: slug,
      reservationId: resAurelia.id,
      allocationType: 'confirmed',
      blackoutReason: null,
      eventDate: dAurelia,
      bufferedStartUtc: tAurelia.bufStart,
      bufferedEndUtc: tAurelia.bufEnd,
      active: true,
      expiresAt: null,
      createdByEmail: 'system@eventhall.studio',
      createdAt: now,
    })),
  ];

  return {
    users: [
      {
        id: nid(),
        uid: 'seed-admin-gondal',
        email: OWNER_ADMIN_EMAIL,
        fullName: 'Zainab Gondal',
        phone: '+1 (415) 555-0101',
        role: 'admin',
        marketingConsent: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: nid(),
        uid: 'seed-manager-claire',
        email: 'manager@eventhall.studio',
        fullName: 'Claire Moreau',
        phone: '+1 (415) 555-0110',
        role: 'manager',
        marketingConsent: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: nid(),
        uid: 'seed-coord-julian',
        email: 'coordinator@eventhall.studio',
        fullName: 'Julian Hawthorne',
        phone: '+1 (415) 555-0114',
        role: 'coordinator',
        marketingConsent: false,
        createdAt: now,
        updatedAt: now,
      },
    ],
    spaces: INITIAL_SPACES.map((s) => ({ ...s, id: nid() })),
    gallery: INITIAL_GALLERY_ITEMS.map((g) => ({ ...g, id: nid() })),
    packages: ALL_PACKAGES.map((p) => ({ ...p, id: nid() })),
    faqs: INITIAL_FAQS.map((f) => ({ ...f, id: nid() })),
    testimonials: INITIAL_TESTIMONIALS.map((t) => ({ ...t, id: nid() })),
    inquiries: [inqElena, inqDevon, inqZainabGala, inqZainabSalon],
    tours: [
      {
        id: nid(),
        referenceCode: 'TOUR-2026-308',
        contactName: 'Nadia & Tariq Al-Mansoor',
        contactEmail: 'nadia.m@example.com',
        contactPhone: '+1 (415) 555-0164',
        spaceSlug: 'grand-ballroom',
        preferredDate: plusDays(3),
        preferredTime: '14:00',
        eventType: 'Wedding Reception',
        notes: 'Would love to see the East Hall & Conservatory sunlit in the afternoon.',
        status: 'scheduled',
        createdAt: now,
      },
      {
        id: nid(),
        referenceCode: 'TOUR-2026-312',
        contactName: 'Sebastian Brooks',
        contactEmail: 's.brooks@vesperventures.example',
        contactPhone: '+1 (415) 555-0188',
        spaceSlug: 'west-loggia',
        preferredDate: plusDays(2),
        preferredTime: '10:30',
        eventType: 'Founder Summit',
        notes: 'Need to inspect 4K projection wall & acoustic walnut paneling.',
        status: 'pending',
        createdAt: now,
      },
    ],
    quotes: [qtZainabOrFallback(qtSalonV2), qtElenaV1],
    reservations: [resGala, resHold, resSophia, resAurelia, resPast],
    allocations: allocRows,
    payments: [
      {
        id: nid(),
        reservationId: resGala.id,
        providerRef: 'PAY-2026-9901',
        amountCents: 660955,
        currency: 'USD',
        paymentType: 'deposit',
        status: 'succeeded',
        idempotencyKey: 'seed-pay-5012-dep',
        createdAt: now,
      },
      {
        id: nid(),
        reservationId: resSophia.id,
        providerRef: 'PAY-2026-8812',
        amountCents: 238136,
        currency: 'USD',
        paymentType: 'deposit',
        status: 'succeeded',
        idempotencyKey: 'seed-pay-4091-dep',
        createdAt: now,
      },
      {
        id: nid(),
        reservationId: resAurelia.id,
        providerRef: 'PAY-2026-8840',
        amountCents: 1142000,
        currency: 'USD',
        paymentType: 'deposit',
        status: 'succeeded',
        idempotencyKey: 'seed-pay-4104-full',
        createdAt: now,
      },
      {
        id: nid(),
        reservationId: resPast.id,
        providerRef: 'PAY-2026-7701',
        amountCents: 1645000,
        currency: 'USD',
        paymentType: 'deposit',
        status: 'succeeded',
        idempotencyKey: 'seed-pay-3910-full',
        createdAt: now,
      },
    ],
    changeRequests: [
      {
        id: nid(),
        reservationId: resSophia.id,
        requestedByEmail: 'sophia.chen@example.com',
        proposedSpaceSlug: 'glass-conservatory',
        proposedDate: plusDays(26),
        proposedStartTime: '17:30',
        proposedEndTime: '22:30',
        proposedGuestCount: 112,
        notes: 'Family traveling from Vancouver arrives a day later; requesting +17 guests.',
        status: 'pending',
        reviewedByEmail: null,
        createdAt: now,
      },
    ],
    auditEvents: [
      {
        id: nid(),
        actorEmail: OWNER_ADMIN_EMAIL,
        actorRole: 'customer',
        entityType: 'reservation',
        entityId: 'EVH-2026-5012',
        action: 'reservation_confirmed_via_payment',
        reason: '35% Gala deposit settled cleanly (PAY-2026-9901).',
        beforeJson: { status: 'held' },
        afterJson: { status: 'confirmed', depositPaidCents: 660955 },
        createdAt: now,
      },
    ],
    outboxEvents: [
      {
        id: nid(),
        eventType: 'reservation.confirmed',
        recipientEmail: OWNER_ADMIN_EMAIL,
        subject: 'Reservation Confirmed (EVH-2026-5012) — Grand Limestone Ballroom',
        payloadJson: { bookingRef: 'EVH-2026-5012', receiptRef: 'PAY-2026-9901' },
        status: 'dispatched',
        createdAt: now,
      },
    ],
    nextId: idSeq + 10,
  };
}

function qtZainabOrFallback<T>(val: T): T {
  return val;
}

export function getStandaloneState(): StandaloneState {
  if (!global._standaloneEventHallState) {
    global._standaloneEventHallState = createInitialState();
  }
  return global._standaloneEventHallState;
}

export function reconcileStandaloneExpiredHolds(): void {
  const s = getStandaloneState();
  const nowMs = Date.now();
  const expiredResIds = new Set<number>();
  for (const alloc of s.allocations) {
    if (alloc.active && alloc.allocationType === 'hold' && alloc.expiresAt && alloc.expiresAt.getTime() <= nowMs) {
      alloc.active = false;
      if (alloc.reservationId !== null) {
        expiredResIds.add(alloc.reservationId);
      }
    }
  }
  for (const r of s.reservations) {
    if (expiredResIds.has(r.id) && r.status === 'held') {
      r.status = 'expired';
      r.updatedAt = new Date();
    }
  }
}

export function getStandaloneCatalogPayload() {
  const s = getStandaloneState();
  return {
    spaces: s.spaces.filter((sp) => sp.published).sort((a, b) => a.sortOrder - b.sortOrder),
    gallery: s.gallery.filter((g) => g.published).sort((a, b) => a.sortOrder - b.sortOrder),
    packages: s.packages.filter((p) => p.published).sort((a, b) => a.sortOrder - b.sortOrder),
    faqs: s.faqs.filter((f) => f.published).sort((a, b) => a.sortOrder - b.sortOrder),
    testimonials: s.testimonials.filter((t) => t.published),
  };
}

export function getStandalonePublicSchedule(spaceSlug?: string) {
  reconcileStandaloneExpiredHolds();
  const s = getStandaloneState();
  const relevantSlugs = spaceSlug ? new Set(getConflictingResourceSlugs(spaceSlug)) : null;
  return {
    blocks: s.allocations
      .filter((a) => a.active && (!relevantSlugs || relevantSlugs.has(a.resourceSlug)))
      .map((a) => ({
        resourceSlug: a.resourceSlug,
        eventDate: a.eventDate,
        allocationType: a.allocationType,
        bufferedStartUtc: a.bufferedStartUtc,
        bufferedEndUtc: a.bufferedEndUtc,
      })),
  };
}

export function checkStandaloneAvailability(params: {
  spaceSlug: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  guestCount: number;
  layoutPreference?: string;
  excludeReservationId?: number;
}): AvailabilityResult {
  reconcileStandaloneExpiredHolds();
  const s = getStandaloneState();
  const targetSpace = s.spaces.find((sp) => sp.slug === params.spaceSlug);
  if (!targetSpace) {
    throw new Error('Selected venue space was not found.');
  }

  const lockSlugs = new Set(getConflictingResourceSlugs(params.spaceSlug));
  const layoutOpt = targetSpace.layouts.find((l) => l.id === params.layoutPreference);
  const maxCapacity = layoutOpt ? layoutOpt.capacity : targetSpace.standingCapacity;
  const capacityOk = params.guestCount <= maxCapacity;

  const interval = computeBufferedIntervalUtc(
    params.eventDate,
    params.startTime,
    params.endTime,
    targetSpace.setupBufferMinutes,
    targetSpace.cleanupBufferMinutes,
  );

  const conflicts = s.allocations.filter(
    (a) =>
      a.active &&
      lockSlugs.has(a.resourceSlug) &&
      a.bufferedStartUtc < interval.bufferedEndUtc &&
      a.bufferedEndUtc > interval.bufferedStartUtc &&
      (!params.excludeReservationId || a.reservationId !== params.excludeReservationId),
  );

  let conflictReason: string | null = null;
  if (!capacityOk) {
    conflictReason = `${targetSpace.name} supports up to ${maxCapacity} guests in the selected configuration.`;
  } else if (conflicts.length > 0) {
    const hasBlackout = conflicts.some((c) => c.allocationType === 'blackout');
    conflictReason = hasBlackout
      ? 'This time window overlaps a scheduled venue maintenance or private blackout block (including setup/cleanup buffers).'
      : 'This room or an overlapping wing is already reserved or held during part of your requested window and buffer period.';
  }

  const alternatives: AvailabilityResult['alternatives'] = [];
  if (!capacityOk || conflicts.length > 0) {
    for (const candidate of s.spaces) {
      if (!candidate.published || candidate.slug === targetSpace.slug) continue;
      if (params.guestCount > candidate.standingCapacity) continue;
      const candSlugs = new Set(getConflictingResourceSlugs(candidate.slug));
      const candInterval = computeBufferedIntervalUtc(
        params.eventDate,
        params.startTime,
        params.endTime,
        candidate.setupBufferMinutes,
        candidate.cleanupBufferMinutes,
      );
      const candConflicts = s.allocations.some(
        (a) =>
          a.active &&
          candSlugs.has(a.resourceSlug) &&
          a.bufferedStartUtc < candInterval.bufferedEndUtc &&
          a.bufferedEndUtc > candInterval.bufferedStartUtc,
      );
      if (!candConflicts) {
        alternatives.push({
          type: 'room',
          spaceSlug: candidate.slug,
          spaceName: candidate.name,
          eventDate: params.eventDate,
          startTime: params.startTime,
          endTime: params.endTime,
          note: `Available for up to ${candidate.standingCapacity} guests`,
        });
      }
    }
  }

  return {
    available: capacityOk && conflicts.length === 0,
    capacityOk,
    maxCapacity,
    conflictReason,
    alternatives: alternatives.slice(0, 3),
  };
}

export function calculateStandaloneEstimate(params: {
  spaceSlug: string;
  packageSlug?: string;
  addOnIds?: string[];
  hours?: number;
  discountCents?: number;
}) {
  const s = getStandaloneState();
  const space = s.spaces.find((sp) => sp.slug === params.spaceSlug);
  if (!space) {
    throw new Error('Space not found.');
  }
  const pkg = params.packageSlug ? s.packages.find((p) => p.slug === params.packageSlug) ?? null : null;

  const lineItems: QuoteLineItem[] = [];
  const baseHours = pkg ? pkg.minHours : 6;
  const requestedHours = Math.max(baseHours, params.hours ?? baseHours);
  const extraHours = Math.max(0, requestedHours - baseHours);

  if (pkg) {
    const basePkgPrice = Math.max(pkg.startingPriceCents, space.baseRateCents);
    lineItems.push({
      label: `${pkg.name} — ${space.name} (${baseHours}h)`,
      qty: 1,
      unitPriceCents: basePkgPrice,
      totalCents: basePkgPrice,
    });
  } else {
    lineItems.push({
      label: `${space.name} Venue Rental (${baseHours}h)`,
      qty: 1,
      unitPriceCents: space.baseRateCents,
      totalCents: space.baseRateCents,
    });
  }

  if (extraHours > 0) {
    const hourlyRate = 75000;
    lineItems.push({
      label: 'Additional Venue Hours',
      qty: Math.ceil(extraHours),
      unitPriceCents: hourlyRate,
      totalCents: Math.ceil(extraHours) * hourlyRate,
    });
  }

  const availableAddOns = pkg?.addOns ?? [];
  const selectedIds = new Set(params.addOnIds ?? []);
  for (const addOn of availableAddOns) {
    if (selectedIds.has(addOn.id)) {
      lineItems.push({
        label: addOn.name,
        qty: 1,
        unitPriceCents: addOn.priceCents,
        totalCents: addOn.priceCents,
      });
    }
  }

  const subtotalCents = lineItems.reduce((sum, item) => sum + item.totalCents, 0);
  const discountCents = Math.min(subtotalCents, Math.max(0, params.discountCents ?? 0));
  const netSubtotal = subtotalCents - discountCents;
  const serviceFeeBps = pkg?.serviceFeeBps ?? 1800;
  const taxRateBps = pkg?.taxRateBps ?? 850;
  const depositPercent = pkg?.depositPercent ?? 30;

  const serviceFeeCents = Math.round((netSubtotal * serviceFeeBps) / 10000);
  const taxCents = Math.round(((netSubtotal + serviceFeeCents) * taxRateBps) / 10000);
  const totalCents = netSubtotal + serviceFeeCents + taxCents;
  const depositRequiredCents = Math.round((totalCents * depositPercent) / 100);

  return {
    lineItems,
    subtotalCents,
    serviceFeeCents,
    taxCents,
    discountCents,
    totalCents,
    depositRequiredCents,
    depositPercent,
  };
}

export function syncStandaloneUser(uid: string, email: string, fullName = '') {
  const s = getStandaloneState();
  const normalizedEmail = email.trim().toLowerCase();
  const isOwnerAdmin = normalizedEmail === OWNER_ADMIN_EMAIL;
  const existing = s.users.find((u) => u.uid === uid || u.email === normalizedEmail);
  if (existing) {
    existing.uid = uid;
    existing.email = normalizedEmail;
    if (isOwnerAdmin) existing.role = 'admin';
    existing.updatedAt = new Date();
    return existing;
  }
  const created = {
    id: s.nextId++,
    uid,
    email: normalizedEmail,
    fullName: fullName || normalizedEmail.split('@')[0] || 'Guest',
    phone: '',
    role: isOwnerAdmin ? 'admin' : 'customer',
    marketingConsent: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  s.users.push(created);
  return created;
}

export function createStandaloneInquiry(data: {
  userUid: string | null;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  eventType: string;
  spaceSlug: string;
  layoutPreference: string;
  packageSlug: string | null;
  selectedAddOnIds: string[];
  eventDate: string;
  startTime: string;
  endTime: string;
  guestCount: number;
  notes: string;
  marketingConsent: boolean;
  termsAccepted: boolean;
  idempotencyKey: string | null;
}) {
  const s = getStandaloneState();
  if (data.idempotencyKey) {
    const existing = s.inquiries.find((i) => i.idempotencyKey === data.idempotencyKey);
    if (existing) return { duplicate: true, inquiry: existing };
  }
  const referenceCode = `INQ-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const now = new Date();
  const created = {
    id: s.nextId++,
    referenceCode,
    userUid: data.userUid,
    contactName: data.contactName,
    contactEmail: data.contactEmail,
    contactPhone: data.contactPhone,
    eventType: data.eventType,
    spaceSlug: data.spaceSlug,
    layoutPreference: data.layoutPreference,
    packageSlug: data.packageSlug,
    selectedAddOnIds: data.selectedAddOnIds,
    eventDate: data.eventDate,
    startTime: data.startTime,
    endTime: data.endTime,
    guestCount: data.guestCount,
    notes: data.notes,
    marketingConsent: data.marketingConsent,
    termsAccepted: data.termsAccepted,
    status: 'new',
    assignedStaffEmail: '',
    staffNotes: '',
    idempotencyKey: data.idempotencyKey,
    createdAt: now,
    updatedAt: now,
  };
  s.inquiries.unshift(created);
  return { duplicate: false, inquiry: created };
}

export function createStandaloneTour(data: {
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  spaceSlug: string;
  preferredDate: string;
  preferredTime: string;
  eventType: string;
  notes: string;
}) {
  const s = getStandaloneState();
  const referenceCode = `TOUR-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`;
  const created = {
    id: s.nextId++,
    referenceCode,
    contactName: data.contactName,
    contactEmail: data.contactEmail,
    contactPhone: data.contactPhone || 'Not provided',
    spaceSlug: data.spaceSlug,
    preferredDate: data.preferredDate,
    preferredTime: data.preferredTime || '14:00',
    eventType: data.eventType,
    notes: data.notes,
    status: 'pending',
    createdAt: new Date(),
  };
  s.tours.unshift(created);
  return created;
}

export function makeStandaloneRefId(): string {
  return crypto.randomBytes(6).toString('hex');
}

export function createStandaloneAllocationHelper(
  spaceSlug: string,
  reservationId: number | null,
  allocationType: string,
  eventDate: string,
  startTime: string,
  endTime: string,
  expiresAt: Date | null,
  createdByEmail: string,
  blackoutReason: string | null = null,
) {
  const s = getStandaloneState();
  const sp = s.spaces.find((x) => x.slug === spaceSlug);
  const interval = computeBufferedIntervalUtc(
    eventDate,
    startTime,
    endTime,
    allocationType === 'blackout' ? 0 : sp?.setupBufferMinutes ?? 90,
    allocationType === 'blackout' ? 0 : sp?.cleanupBufferMinutes ?? 60,
  );
  const slugs = getAllocationsToCreate(spaceSlug);
  const created = slugs.map((slug) => {
    const row = {
      id: s.nextId++,
      resourceSlug: slug,
      reservationId,
      allocationType,
      blackoutReason,
      eventDate,
      bufferedStartUtc: interval.bufferedStartUtc,
      bufferedEndUtc: interval.bufferedEndUtc,
      active: true,
      expiresAt,
      createdByEmail,
      createdAt: new Date(),
    };
    s.allocations.push(row);
    return row;
  });
  return { interval, allocations: created };
}
