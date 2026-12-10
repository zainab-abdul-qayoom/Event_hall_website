import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface SpaceLayoutOption {
  id: string;
  name: string;
  capacity: number;
  setupMinutes: number;
  description: string;
}

export interface PackageAddOn {
  id: string;
  name: string;
  priceCents: number;
  unit: string;
  description: string;
}

export interface QuoteLineItem {
  label: string;
  qty: number;
  unitPriceCents: number;
  totalCents: number;
}

export interface ChecklistItem {
  id: string;
  title: string;
  dueLabel: string;
  completed: boolean;
}

export interface EventDocument {
  id: string;
  title: string;
  docType: 'receipt' | 'contract' | 'floorplan' | 'menu';
  updatedAt: string;
}

export interface RunOfShowItem {
  id: string;
  time: string;
  durationMins: number;
  title: string;
  location: string;
  lead: string;
  category: 'setup' | 'guest' | 'catering' | 'av' | 'strike';
}

export interface VendorRecord {
  id: string;
  role: string;
  company: string;
  contactEmail: string;
  arrivalTime: string;
  coiVerified: boolean;
  notes: string;
}

export interface GuestRsvpSummary {
  invitedCount: number;
  confirmedRsvp: number;
  declinedRsvp: number;
  tablesPlanned: number;
  dietaryCounts: {
    standard: number;
    vegetarian: number;
    vegan: number;
    glutenFree: number;
    kosherHalal: number;
    allergyNotes: string;
  };
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default(''),
  phone: text('phone').notNull().default(''),
  role: text('role').notNull().default('customer'), // customer | coordinator | manager | admin
  marketingConsent: boolean('marketing_consent').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const spaces = pgTable('spaces', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  tagline: text('tagline').notNull(),
  description: text('description').notNull(),
  dimensions: text('dimensions').notNull(),
  areaSqFt: integer('area_sq_ft').notNull(),
  seatedCapacity: integer('seated_capacity').notNull(),
  standingCapacity: integer('standing_capacity').notNull(),
  baseRateCents: integer('base_rate_cents').notNull(),
  setupBufferMinutes: integer('setup_buffer_minutes').notNull().default(90),
  cleanupBufferMinutes: integer('cleanup_buffer_minutes').notNull().default(60),
  isCombinedHall: boolean('is_combined_hall').notNull().default(false),
  constituentSlugs: jsonb('constituent_slugs').$type<string[]>().notNull().default([]),
  amenities: jsonb('amenities').$type<string[]>().notNull().default([]),
  layouts: jsonb('layouts').$type<SpaceLayoutOption[]>().notNull().default([]),
  accessInfo: text('access_info').notNull(),
  heroImageUrl: text('hero_image_url').notNull(),
  published: boolean('published').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const galleryItems = pgTable('gallery_items', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  category: text('category').notNull(), // wedding | birthday | corporate | decor
  spaceSlug: text('space_slug').notNull(),
  spaceName: text('space_name').notNull(),
  imageUrl: text('image_url').notNull(),
  altText: text('alt_text').notNull(),
  caption: text('caption').notNull(),
  photoCredit: text('photo_credit').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  published: boolean('published').notNull().default(true),
});

export const packages = pgTable('packages', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  audience: text('audience').notNull(),
  description: text('description').notNull(),
  startingPriceCents: integer('starting_price_cents').notNull(),
  depositPercent: integer('deposit_percent').notNull().default(30),
  minHours: integer('min_hours').notNull().default(6),
  taxRateBps: integer('tax_rate_bps').notNull().default(850), // 8.5%
  serviceFeeBps: integer('service_fee_bps').notNull().default(1800), // 18%
  inclusions: jsonb('inclusions').$type<string[]>().notNull().default([]),
  exclusions: jsonb('exclusions').$type<string[]>().notNull().default([]),
  addOns: jsonb('add_ons').$type<PackageAddOn[]>().notNull().default([]),
  published: boolean('published').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const faqs = pgTable('faqs', {
  id: serial('id').primaryKey(),
  category: text('category').notNull(),
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  published: boolean('published').notNull().default(true),
});

export const testimonials = pgTable('testimonials', {
  id: serial('id').primaryKey(),
  quote: text('quote').notNull(),
  authorName: text('author_name').notNull(),
  authorRole: text('author_role').notNull(),
  eventType: text('event_type').notNull(),
  outcomeNote: text('outcome_note').notNull(),
  published: boolean('published').notNull().default(true),
});

export const inquiries = pgTable('inquiries', {
  id: serial('id').primaryKey(),
  referenceCode: text('reference_code').notNull().unique(),
  userUid: text('user_uid'),
  contactName: text('contact_name').notNull(),
  contactEmail: text('contact_email').notNull(),
  contactPhone: text('contact_phone').notNull(),
  eventType: text('event_type').notNull(),
  spaceSlug: text('space_slug').notNull(),
  layoutPreference: text('layout_preference').notNull().default('banquet'),
  packageSlug: text('package_slug'),
  selectedAddOnIds: jsonb('selected_add_on_ids').$type<string[]>().notNull().default([]),
  eventDate: text('event_date').notNull(), // YYYY-MM-DD
  startTime: text('start_time').notNull(), // HH:mm
  endTime: text('end_time').notNull(), // HH:mm
  guestCount: integer('guest_count').notNull(),
  notes: text('notes').notNull().default(''),
  marketingConsent: boolean('marketing_consent').notNull().default(false),
  termsAccepted: boolean('terms_accepted').notNull().default(true),
  status: text('status').notNull().default('new'), // new | reviewing | quoted | converted | closed
  assignedStaffEmail: text('assigned_staff_email').notNull().default(''),
  staffNotes: text('staff_notes').notNull().default(''),
  idempotencyKey: text('idempotency_key'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const tourRequests = pgTable('tour_requests', {
  id: serial('id').primaryKey(),
  referenceCode: text('reference_code').notNull().unique(),
  contactName: text('contact_name').notNull(),
  contactEmail: text('contact_email').notNull(),
  contactPhone: text('contact_phone').notNull(),
  spaceSlug: text('space_slug').notNull(),
  preferredDate: text('preferred_date').notNull(),
  preferredTime: text('preferred_time').notNull(),
  eventType: text('event_type').notNull(),
  notes: text('notes').notNull().default(''),
  status: text('status').notNull().default('pending'), // pending | scheduled | completed | canceled
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const quotes = pgTable('quotes', {
  id: serial('id').primaryKey(),
  inquiryId: integer('inquiry_id')
    .references(() => inquiries.id)
    .notNull(),
  quoteNumber: text('quote_number').notNull().unique(),
  version: integer('version').notNull().default(1),
  spaceSlug: text('space_slug').notNull(),
  eventDate: text('event_date').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  guestCount: integer('guest_count').notNull(),
  lineItems: jsonb('line_items').$type<QuoteLineItem[]>().notNull().default([]),
  subtotalCents: integer('subtotal_cents').notNull(),
  serviceFeeCents: integer('service_fee_cents').notNull(),
  taxCents: integer('tax_cents').notNull(),
  discountCents: integer('discount_cents').notNull().default(0),
  totalCents: integer('total_cents').notNull(),
  depositRequiredCents: integer('deposit_required_cents').notNull(),
  currency: text('currency').notNull().default('USD'),
  termsSnapshot: text('terms_snapshot').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  status: text('status').notNull().default('sent'), // draft | sent | accepted | expired | superseded
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  acceptedByEmail: text('accepted_by_email'),
  createdByEmail: text('created_by_email').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const reservations = pgTable('reservations', {
  id: serial('id').primaryKey(),
  bookingRef: text('booking_ref').notNull().unique(),
  inquiryId: integer('inquiry_id').references(() => inquiries.id),
  quoteId: integer('quote_id').references(() => quotes.id),
  userUid: text('user_uid'),
  customerName: text('customer_name').notNull(),
  customerEmail: text('customer_email').notNull(),
  spaceSlug: text('space_slug').notNull(),
  eventType: text('event_type').notNull(),
  layoutPreference: text('layout_preference').notNull().default('banquet'),
  guestCount: integer('guest_count').notNull(),
  eventDate: text('event_date').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  eventStartUtc: timestamp('event_start_utc', { withTimezone: true }).notNull(),
  eventEndUtc: timestamp('event_end_utc', { withTimezone: true }).notNull(),
  bufferedStartUtc: timestamp('buffered_start_utc', { withTimezone: true }).notNull(),
  bufferedEndUtc: timestamp('buffered_end_utc', { withTimezone: true }).notNull(),
  venueTimezone: text('venue_timezone').notNull().default('America/Los_Angeles'),
  status: text('status').notNull().default('held'), // held | awaiting_payment | confirmed | canceled | completed | expired
  holdExpiresAt: timestamp('hold_expires_at', { withTimezone: true }),
  totalCents: integer('total_cents').notNull(),
  depositDueCents: integer('deposit_due_cents').notNull(),
  depositPaidCents: integer('deposit_paid_cents').notNull().default(0),
  balanceDueCents: integer('balance_due_cents').notNull(),
  balanceDueDate: text('balance_due_date').notNull(),
  policySnapshot: text('policy_snapshot').notNull(),
  cancellationReason: text('cancellation_reason'),
  refundStatus: text('refund_status').notNull().default('none'), // none | pending | partially_refunded | refunded
  checklist: jsonb('checklist').$type<ChecklistItem[]>().notNull().default([]),
  documents: jsonb('documents').$type<EventDocument[]>().notNull().default([]),
  runOfShow: jsonb('run_of_show').$type<RunOfShowItem[]>().notNull().default([]),
  vendors: jsonb('vendors').$type<VendorRecord[]>().notNull().default([]),
  guestDetails: jsonb('guest_details').$type<GuestRsvpSummary | null>(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const allocations = pgTable('allocations', {
  id: serial('id').primaryKey(),
  resourceSlug: text('resource_slug').notNull(),
  reservationId: integer('reservation_id').references(() => reservations.id),
  allocationType: text('allocation_type').notNull(), // hold | confirmed | blackout
  blackoutReason: text('blackout_reason'),
  eventDate: text('event_date').notNull(),
  bufferedStartUtc: timestamp('buffered_start_utc', { withTimezone: true }).notNull(),
  bufferedEndUtc: timestamp('buffered_end_utc', { withTimezone: true }).notNull(),
  active: boolean('active').notNull().default(true),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  createdByEmail: text('created_by_email').notNull().default('system'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  reservationId: integer('reservation_id')
    .references(() => reservations.id)
    .notNull(),
  providerRef: text('provider_ref').notNull().unique(),
  amountCents: integer('amount_cents').notNull(),
  currency: text('currency').notNull().default('USD'),
  paymentType: text('payment_type').notNull(), // deposit | balance | refund
  status: text('status').notNull().default('pending'), // pending | succeeded | failed | partially_refunded | refunded
  idempotencyKey: text('idempotency_key').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const changeRequests = pgTable('change_requests', {
  id: serial('id').primaryKey(),
  reservationId: integer('reservation_id')
    .references(() => reservations.id)
    .notNull(),
  requestedByEmail: text('requested_by_email').notNull(),
  proposedSpaceSlug: text('proposed_space_slug').notNull(),
  proposedDate: text('proposed_date').notNull(),
  proposedStartTime: text('proposed_start_time').notNull(),
  proposedEndTime: text('proposed_end_time').notNull(),
  proposedGuestCount: integer('proposed_guest_count').notNull(),
  notes: text('notes').notNull().default(''),
  status: text('status').notNull().default('pending'), // pending | approved | rejected
  reviewedByEmail: text('reviewed_by_email'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const auditEvents = pgTable('audit_events', {
  id: serial('id').primaryKey(),
  actorEmail: text('actor_email').notNull(),
  actorRole: text('actor_role').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  action: text('action').notNull(),
  reason: text('reason').notNull().default(''),
  beforeJson: jsonb('before_json'),
  afterJson: jsonb('after_json'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const outboxEvents = pgTable('outbox_events', {
  id: serial('id').primaryKey(),
  eventType: text('event_type').notNull(),
  recipientEmail: text('recipient_email').notNull(),
  subject: text('subject').notNull(),
  payloadJson: jsonb('payload_json').notNull(),
  status: text('status').notNull().default('dispatched'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
