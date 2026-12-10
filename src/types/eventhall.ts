export interface SpaceLayoutOption {
  id: string;
  name: string;
  capacity: number;
  setupMinutes: number;
  description: string;
}

export interface VenueSpace {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  dimensions: string;
  areaSqFt: number;
  seatedCapacity: number;
  standingCapacity: number;
  baseRateCents: number;
  setupBufferMinutes: number;
  cleanupBufferMinutes: number;
  isCombinedHall: boolean;
  constituentSlugs: string[];
  amenities: string[];
  layouts: SpaceLayoutOption[];
  accessInfo: string;
  heroImageUrl: string;
  published: boolean;
  sortOrder: number;
}

export interface GalleryItem {
  id: number;
  title: string;
  category: 'wedding' | 'birthday' | 'corporate' | 'decor' | string;
  spaceSlug: string;
  spaceName: string;
  imageUrl: string;
  altText: string;
  caption: string;
  photoCredit: string;
  sortOrder: number;
  published: boolean;
}

export interface PackageAddOn {
  id: string;
  name: string;
  priceCents: number;
  unit: string;
  description: string;
}

export interface VenuePackage {
  id: number;
  slug: string;
  name: string;
  audience: string;
  description: string;
  startingPriceCents: number;
  depositPercent: number;
  minHours: number;
  taxRateBps: number;
  serviceFeeBps: number;
  inclusions: string[];
  exclusions: string[];
  addOns: PackageAddOn[];
  published: boolean;
  sortOrder: number;
}

export interface FaqItem {
  id: number;
  category: string;
  question: string;
  answer: string;
  sortOrder: number;
}

export interface TestimonialItem {
  id: number;
  quote: string;
  authorName: string;
  authorRole: string;
  eventType: string;
  outcomeNote: string;
}

export interface QuoteLineItem {
  label: string;
  qty: number;
  unitPriceCents: number;
  totalCents: number;
}

export interface InquiryRecord {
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
  createdAt: string;
}

export interface QuoteRecord {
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
  expiresAt: string;
  status: string;
  acceptedAt: string | null;
  acceptedByEmail: string | null;
  createdByEmail: string;
  createdAt: string;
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

export interface ReservationRecord {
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
  eventStartUtc: string;
  eventEndUtc: string;
  bufferedStartUtc: string;
  bufferedEndUtc: string;
  venueTimezone: string;
  status: string;
  holdExpiresAt: string | null;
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
  runOfShow?: RunOfShowItem[];
  vendors?: VendorRecord[];
  guestDetails?: GuestRsvpSummary | null;
  createdAt: string;
}

export interface AllocationRecord {
  id?: number;
  resourceSlug: string;
  reservationId?: number | null;
  allocationType: 'hold' | 'confirmed' | 'blackout' | string;
  blackoutReason?: string | null;
  eventDate: string;
  bufferedStartUtc: string;
  bufferedEndUtc: string;
  active?: boolean;
  expiresAt?: string | null;
}

export interface PaymentRecord {
  id: number;
  reservationId: number;
  providerRef: string;
  amountCents: number;
  currency: string;
  paymentType: string;
  status: string;
  createdAt: string;
}

export interface ChangeRequestRecord {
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
  createdAt: string;
}

export interface TourRequestRecord {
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
  createdAt: string;
}

export interface AuditEventRecord {
  id: number;
  actorEmail: string;
  actorRole: string;
  entityType: string;
  entityId: string;
  action: string;
  reason: string;
  beforeJson: unknown;
  afterJson: unknown;
  createdAt: string;
}

export interface OutboxEventRecord {
  id: number;
  eventType: string;
  recipientEmail: string;
  subject: string;
  payloadJson: unknown;
  status: string;
  createdAt: string;
}

export interface AppUserRecord {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: 'customer' | 'coordinator' | 'manager' | 'admin' | string;
}

export function formatMoney(cents: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

export function formatMoneyExact(cents: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export function formatTimeRemaining(isoString: string | null): string {
  if (!isoString) return 'No expiry';
  const diffMs = new Date(isoString).getTime() - Date.now();
  if (diffMs <= 0) return 'Expired';
  const hours = Math.floor(diffMs / 3600000);
  const mins = Math.floor((diffMs % 3600000) / 60000);
  return `${hours}h ${mins}m remaining`;
}

export function formatHumanDate(dateStr: string): string {
  if (!dateStr) return '';
  const d = new Date(`${dateStr}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function statusTextClass(status: string): string {
  switch (status) {
    case 'confirmed':
    case 'accepted':
    case 'succeeded':
    case 'approved':
    case 'completed':
      return 'text-emerald-400';
    case 'held':
    case 'sent':
    case 'pending':
    case 'reviewing':
    case 'quoted':
    case 'awaiting_payment':
    case 'partially_refunded':
      return 'text-amber-400';
    case 'canceled':
    case 'expired':
    case 'failed':
    case 'rejected':
    case 'blackout':
      return 'text-rose-400';
    default:
      return 'text-[#A6A095]';
  }
}

export function formatStatusLabel(status: string): string {
  return status
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
