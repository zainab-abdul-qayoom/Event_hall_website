import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  MapPin,
  Phone,
  X,
} from 'lucide-react';
import type {
  AllocationRecord,
  FaqItem,
  GalleryItem,
  TestimonialItem,
  VenuePackage,
  VenueSpace,
} from '../types/eventhall';
import { formatHumanDate, formatMoney, formatMoneyExact } from '../types/eventhall';
import { FloorPlanPreview } from './FloorPlanPreview';
import { ResilientImage } from './ResilientImage';

interface PublicDiscoveryProps {
  spaces: VenueSpace[];
  gallery: GalleryItem[];
  packages: VenuePackage[];
  faqs: FaqItem[];
  testimonials: TestimonialItem[];
  busyBlocks: AllocationRecord[];
  onInquiryCreated: (ref: string, email: string) => void;
  onNavigatePortal: () => void;
}

interface AvailabilityResponse {
  available: boolean;
  capacityOk: boolean;
  maxCapacity: number;
  conflictReason: string | null;
  alternatives: Array<{
    type: 'room' | 'time';
    spaceSlug: string;
    spaceName: string;
    eventDate: string;
    startTime: string;
    endTime: string;
    note: string;
  }>;
}

interface EstimateResult {
  lineItems: Array<{ label: string; qty: number; unitPriceCents: number; totalCents: number }>;
  subtotalCents: number;
  serviceFeeCents: number;
  taxCents: number;
  discountCents: number;
  totalCents: number;
  depositRequiredCents: number;
  depositPercent: number;
}

export function PublicDiscovery({
  spaces,
  gallery,
  packages,
  faqs,
  testimonials,
  busyBlocks,
  onInquiryCreated,
  onNavigatePortal,
}: PublicDiscoveryProps) {
  const [selectedSpaceSlug, setSelectedSpaceSlug] = useState<string>(spaces[0]?.slug ?? 'grand-ballroom');
  const activeSpace = useMemo(
    () => spaces.find((s) => s.slug === selectedSpaceSlug) ?? spaces[0],
    [spaces, selectedSpaceSlug],
  );
  const [selectedLayoutId, setSelectedLayoutId] = useState<string>('banquet');

  useEffect(() => {
    if (activeSpace && !activeSpace.layouts.some((l) => l.id === selectedLayoutId)) {
      setSelectedLayoutId(activeSpace.layouts[0]?.id ?? 'banquet');
    }
  }, [activeSpace, selectedLayoutId]);

  const activeLayout = useMemo(
    () => activeSpace?.layouts.find((l) => l.id === selectedLayoutId) ?? activeSpace?.layouts[0],
    [activeSpace, selectedLayoutId],
  );

  const [galleryCategory, setGalleryCategory] = useState<string>('all');
  const [gallerySpaceFilter, setGallerySpaceFilter] = useState<string>('all');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const filteredGallery = useMemo(() => {
    return gallery.filter((item) => {
      const catOk = galleryCategory === 'all' || item.category === galleryCategory;
      const spaceOk = gallerySpaceFilter === 'all' || item.spaceSlug === gallerySpaceFilter;
      return catOk && spaceOk;
    });
  }, [gallery, galleryCategory, gallerySpaceFilter]);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIndex(null);
      if (e.key === 'ArrowRight') setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % filteredGallery.length));
      if (e.key === 'ArrowLeft')
        setLightboxIndex((prev) => (prev === null ? null : (prev - 1 + filteredGallery.length) % filteredGallery.length));
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightboxIndex, filteredGallery.length]);

  const [estSpaceSlug, setEstSpaceSlug] = useState<string>(spaces[0]?.slug ?? 'grand-ballroom');
  const [estPackageSlug, setEstPackageSlug] = useState<string>(packages[0]?.slug ?? 'signature-celebration');
  const [estHours, setEstHours] = useState<number>(8);
  const [estAddOnIds, setEstAddOnIds] = useState<string[]>([]);
  const [estimate, setEstimate] = useState<EstimateResult | null>(null);
  const [estLoading, setEstLoading] = useState(false);

  const activePackage = useMemo(
    () => packages.find((p) => p.slug === estPackageSlug) ?? packages[0],
    [packages, estPackageSlug],
  );

  useEffect(() => {
    if (!estSpaceSlug) return;
    let cancelled = false;
    setEstLoading(true);
    fetch('/api/v1/estimate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        spaceSlug: estSpaceSlug,
        packageSlug: estPackageSlug,
        addOnIds: estAddOnIds,
        hours: estHours,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data) setEstimate(data);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setEstLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [estSpaceSlug, estPackageSlug, estAddOnIds, estHours]);

  const defaultFutureDate = useMemo(() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + 30);
    return d.toISOString().slice(0, 10);
  }, []);

  const [inqSpaceSlug, setInqSpaceSlug] = useState<string>('grand-ballroom');
  const [inqLayout, setInqLayout] = useState<string>('banquet');
  const [inqDate, setInqDate] = useState<string>(defaultFutureDate);
  const [inqStartTime, setInqStartTime] = useState<string>('17:00');
  const [inqEndTime, setInqEndTime] = useState<string>('23:00');
  const [inqGuests, setInqGuests] = useState<number>(150);
  const [inqEventType, setInqEventType] = useState<string>('Wedding Reception');
  const [inqName, setInqName] = useState<string>('');
  const [inqEmail, setInqEmail] = useState<string>('');
  const [inqPhone, setInqPhone] = useState<string>('');
  const [inqNotes, setInqNotes] = useState<string>('');
  const [inqTerms, setInqTerms] = useState<boolean>(false);
  const [inqMarketing, setInqMarketing] = useState<boolean>(false);

  const [availResult, setAvailResult] = useState<AvailabilityResponse | null>(null);
  const [availLoading, setAvailLoading] = useState<boolean>(false);
  const [inqSubmitting, setInqSubmitting] = useState<boolean>(false);
  const [inqError, setInqError] = useState<string | null>(null);
  const [inqSuccess, setInqSuccess] = useState<{ referenceCode: string; email: string } | null>(null);

  const [tourMode, setTourMode] = useState<boolean>(false);
  const [tourName, setTourName] = useState<string>('');
  const [tourEmail, setTourEmail] = useState<string>('');
  const [tourPhone, setTourPhone] = useState<string>('');
  const [tourDate, setTourDate] = useState<string>(defaultFutureDate);
  const [tourTime, setTourTime] = useState<string>('14:00');
  const [tourSpace, setTourSpace] = useState<string>('grand-ballroom');
  const [tourNotes, setTourNotes] = useState<string>('');
  const [tourSubmitting, setTourSubmitting] = useState<boolean>(false);
  const [tourSuccess, setTourSuccess] = useState<string | null>(null);
  const [tourError, setTourError] = useState<string | null>(null);

  const [openFaqId, setOpenFaqId] = useState<number | null>(faqs[0]?.id ?? null);

  const busyDatesForRoom = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const block of busyBlocks) {
      if (
        block.resourceSlug === inqSpaceSlug ||
        (inqSpaceSlug === 'grand-ballroom' && (block.resourceSlug === 'east-hall' || block.resourceSlug === 'west-loggia')) ||
        ((inqSpaceSlug === 'east-hall' || inqSpaceSlug === 'west-loggia') && block.resourceSlug === 'grand-ballroom')
      ) {
        const list = map.get(block.eventDate) ?? [];
        list.push(block.allocationType);
        map.set(block.eventDate, list);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [busyBlocks, inqSpaceSlug]);

  async function handleCheckAvailability() {
    setAvailLoading(true);
    setInqError(null);
    try {
      const qs = new URLSearchParams({
        spaceSlug: inqSpaceSlug,
        eventDate: inqDate,
        startTime: inqStartTime,
        endTime: inqEndTime,
        guestCount: String(inqGuests),
        layoutPreference: inqLayout,
      });
      const res = await fetch(`/api/v1/availability?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setInqError(data.error || 'Could not check availability.');
      } else {
        setAvailResult(data);
      }
    } catch {
      setInqError('Network error while checking room availability.');
    } finally {
      setAvailLoading(false);
    }
  }

  async function handleSubmitInquiry(e: React.FormEvent) {
    e.preventDefault();
    setInqError(null);
    if (!inqTerms) {
      setInqError('Please confirm that you understand an inquiry is a request and not a confirmed reservation.');
      return;
    }
    setInqSubmitting(true);
    try {
      const idempotencyKey = `inq-${inqEmail}-${inqSpaceSlug}-${inqDate}-${inqStartTime}`;
      const res = await fetch('/api/v1/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactName: inqName,
          contactEmail: inqEmail,
          contactPhone: inqPhone,
          eventType: inqEventType,
          spaceSlug: inqSpaceSlug,
          layoutPreference: inqLayout,
          packageSlug: estPackageSlug,
          selectedAddOnIds: estAddOnIds,
          eventDate: inqDate,
          startTime: inqStartTime,
          endTime: inqEndTime,
          guestCount: inqGuests,
          notes: inqNotes,
          marketingConsent: inqMarketing,
          termsAccepted: inqTerms,
          idempotencyKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409 && data.alternatives) {
          setAvailResult({
            available: false,
            capacityOk: true,
            maxCapacity: 450,
            conflictReason: data.error,
            alternatives: data.alternatives,
          });
        }
        setInqError(data.error || 'Unable to submit inquiry.');
      } else {
        setInqSuccess({ referenceCode: data.inquiry.referenceCode, email: data.inquiry.contactEmail });
        onInquiryCreated(data.inquiry.referenceCode, data.inquiry.contactEmail);
      }
    } catch {
      setInqError('Network error while submitting your inquiry.');
    } finally {
      setInqSubmitting(false);
    }
  }

  async function handleSubmitTour(e: React.FormEvent) {
    e.preventDefault();
    setTourError(null);
    setTourSubmitting(true);
    try {
      const res = await fetch('/api/v1/tour-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactName: tourName,
          contactEmail: tourEmail,
          contactPhone: tourPhone,
          spaceSlug: tourSpace,
          preferredDate: tourDate,
          preferredTime: tourTime,
          eventType: 'Private Venue Walkthrough',
          notes: tourNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTourError(data.error || 'Unable to submit tour request.');
      } else {
        setTourSuccess(data.tour.referenceCode);
      }
    } catch {
      setTourError('Network error while booking tour.');
    } finally {
      setTourSubmitting(false);
    }
  }

  function jumpToInquiry(spaceSlug: string) {
    setInqSpaceSlug(spaceSlug);
    setEstSpaceSlug(spaceSlug);
    setAvailResult(null);
    const el = document.getElementById('inquire');
    el?.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <div className="space-y-24 pb-24">
      {/* 1. HERO SECTION */}
      <section className="relative">
        <div className="relative h-[540px] lg:h-[620px] w-full overflow-hidden bg-[#0B0D12]">
          <ResilientImage
            src="/src/assets/images/hero_grand_ballroom_1796874979814.jpg"
            alt="The Grand Limestone Ballroom at EventHall prepared with crystal chandeliers and linen banquet tables at twilight"
            loading="eager"
            className="w-full h-full object-cover opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D12] via-[#0B0D12]/55 to-[#0B0D12]/30" />

          <div className="absolute inset-0 flex items-end">
            <div className="mx-auto w-full max-w-6xl px-6 pb-14 lg:pb-20">
              <div className="max-w-2xl space-y-5">
                <p className="text-xs font-medium tracking-wide text-[#D4B475]">
                  Architectural Venue · 480 Elmwood Avenue
                </p>
                <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-medium tracking-tight text-[#F4EFE6] leading-[1.06]">
                  Beautiful occasions. Effortless bookings.
                </h1>
                <p className="text-base sm:text-lg text-[#D8D1C5] leading-relaxed max-w-xl">
                  Limestone halls, a sunlit glass conservatory, and a twilight rooftop terrace—backed by transparent quotes, protected setup buffers, and calm coordination.
                </p>
                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <a
                    href="#inquire"
                    className="inline-flex items-center gap-2 rounded-lg bg-[#D4B475] px-6 py-3 text-sm font-semibold text-[#0B0D12] hover:bg-[#E2C68D] transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Check Your Date</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setTourMode(true);
                      document.getElementById('contact-tour')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-[#0B0D12]/65 px-6 py-3 text-sm font-medium text-[#F4EFE6] hover:bg-[#171C28] transition-colors whitespace-nowrap shrink-0"
                  >
                    Book a Private Tour
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Full-width 4-Column Anchor Strip */}
        <div className="border-y border-white/10 bg-[#121620]">
          <div className="mx-auto max-w-6xl px-6 py-6 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <p className="text-xs text-[#A6A095]">Curated Architecture</p>
              <p className="font-display text-2xl font-medium text-[#F4EFE6] tabular-nums mt-0.5">5 Distinct Spaces</p>
            </div>
            <div>
              <p className="text-xs text-[#A6A095]">Maximum Capacity</p>
              <p className="font-display text-2xl font-medium text-[#F4EFE6] tabular-nums mt-0.5">450 Guests</p>
            </div>
            <div>
              <p className="text-xs text-[#A6A095]">Protected Buffers</p>
              <p className="font-display text-2xl font-medium text-[#F4EFE6] tabular-nums mt-0.5">90–120 Min Setup</p>
            </div>
            <div>
              <p className="text-xs text-[#A6A095]">Arrival & Access</p>
              <p className="font-display text-2xl font-medium text-[#F4EFE6] mt-0.5">Step-Free & Valet</p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. VENUE SPACES & INTERACTIVE FLOOR-PLAN EXPLORER */}
      <section id="spaces" className="mx-auto max-w-6xl px-6 scroll-mt-24">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#D4B475]">01. The Spaces</p>
            <h2 className="font-display text-3xl sm:text-4xl font-medium text-[#F4EFE6] mt-2">
              Rooms shaped by limestone, light, and acoustic calm
            </h2>
          </div>
          <p className="text-sm text-[#A6A095] max-w-sm">
            Select a room to inspect capacities, supported seating layouts, shared-wing rules, and arrival logistics.
          </p>
        </div>

        {/* Segmented Space Tabs */}
        <div className="flex flex-wrap items-center gap-2 p-1.5 bg-[#121620] rounded-xl mb-8 border border-white/10">
          {spaces.map((space) => {
            const active = space.slug === activeSpace?.slug;
            return (
              <button
                key={space.slug}
                type="button"
                onClick={() => setSelectedSpaceSlug(space.slug)}
                className={`px-4 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#D4B475] text-[#0B0D12]'
                    : 'text-[#A6A095] hover:text-[#F4EFE6]'
                }`}
              >
                {space.name}
              </button>
            );
          })}
        </div>

        {activeSpace && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-6 flex flex-col">
              <div className="relative aspect-[4/3] lg:h-full lg:min-h-[420px] rounded-xl overflow-hidden border border-white/10 bg-[#121620]">
                <ResilientImage
                  src={activeSpace.heroImageUrl}
                  alt={`${activeSpace.name} — ${activeSpace.tagline}`}
                  fallbackTitle={activeSpace.name}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0B0D12]/90 via-[#0B0D12]/50 to-transparent p-6 text-[#F4EFE6]">
                  <p className="text-xs text-[#D4B475] tabular-nums">
                    {activeSpace.areaSqFt.toLocaleString()} sq ft · Up to {activeSpace.seatedCapacity} seated · {activeSpace.standingCapacity} standing
                  </p>
                  <p className="font-display text-2xl font-medium mt-1">{activeSpace.name}</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 flex flex-col justify-between space-y-6 bg-[#121620] border border-white/10 rounded-xl p-6 sm:p-8">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A6A095]">
                  <span>{activeSpace.isCombinedHall ? 'Combined Wing Hall' : 'Individual Architectural Space'}</span>
                  <span className="font-mono tabular-nums text-[#F4EFE6]">
                    From {formatMoney(activeSpace.baseRateCents)} base rental
                  </span>
                </div>
                <p className="text-base text-[#E5DFD5] leading-relaxed">{activeSpace.description}</p>

                {activeSpace.isCombinedHall && (
                  <div className="rounded-lg bg-[#0E121A] border border-[#D4B475]/30 px-4 py-3 text-xs text-[#A6A095]">
                    <span className="font-semibold text-[#D4B475]">Shared-Resource Protection:</span> Reserving the Grand Ballroom automatically locks both East Limestone Hall and West Walnut Salon so no overlapping wing events can occur.
                  </div>
                )}

                <div className="space-y-3 pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F4EFE6]">Interactive Layout Configuration</span>
                    <div className="flex flex-wrap gap-1.5">
                      {activeSpace.layouts.map((layout) => (
                        <button
                          key={layout.id}
                          type="button"
                          onClick={() => setSelectedLayoutId(layout.id)}
                          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            activeLayout?.id === layout.id
                              ? 'bg-[#D4B475] text-[#0B0D12]'
                              : 'bg-[#171C28] text-[#A6A095] hover:text-[#F4EFE6]'
                          }`}
                        >
                          {layout.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  {activeLayout && (
                    <FloorPlanPreview
                      spaceName={activeSpace.name}
                      dimensions={activeSpace.dimensions}
                      layout={activeLayout}
                      isCombinedHall={activeSpace.isCombinedHall}
                    />
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
                  <div>
                    <p className="text-xs font-semibold text-[#F4EFE6] mb-2">Included Amenities</p>
                    <ul className="space-y-1.5 text-xs text-[#A6A095]">
                      {activeSpace.amenities.slice(0, 4).map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-[#D4B475] shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#F4EFE6] mb-2">Access & Buffers</p>
                    <p className="text-xs text-[#A6A095] leading-relaxed">{activeSpace.accessInfo}</p>
                    <p className="text-xs font-mono tabular-nums text-[#F4EFE6] mt-2">
                      +{activeSpace.setupBufferMinutes}m setup · +{activeSpace.cleanupBufferMinutes}m cleanup included
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setInqLayout(activeLayout?.id ?? 'banquet');
                    jumpToInquiry(activeSpace.slug);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#D4B475] px-5 py-2.5 text-sm font-semibold text-[#0B0D12] hover:bg-[#E2C68D] transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Check Dates for {activeSpace.name}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 3. GALLERY WITH CATEGORY + ROOM FILTERS & ACCESSIBLE LIGHTBOX */}
      <section id="gallery" className="mx-auto max-w-6xl px-6 scroll-mt-24">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
          <div>
            <p className="text-xs font-medium text-[#D4B475]">02. Event Gallery</p>
            <h2 className="font-display text-3xl sm:text-4xl font-medium text-[#F4EFE6] mt-2">
              Real celebrations & atmospheric details
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#121620] border border-white/10 rounded-lg">
              {[
                { id: 'all', label: 'All' },
                { id: 'wedding', label: 'Wedding' },
                { id: 'birthday', label: 'Birthday' },
                { id: 'corporate', label: 'Corporate' },
                { id: 'decor', label: 'Decor' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setGalleryCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    galleryCategory === cat.id
                      ? 'bg-[#D4B475] text-[#0B0D12]'
                      : 'text-[#A6A095] hover:text-[#F4EFE6]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter gallery by room"
              value={gallerySpaceFilter}
              onChange={(e) => setGallerySpaceFilter(e.target.value)}
              className="rounded-lg border border-white/15 bg-[#121620] px-3 py-2 text-xs font-medium text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-[#D4B475]"
            >
              <option value="all">All Rooms</option>
              {spaces.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredGallery.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-[#121620] p-12 text-center space-y-3">
            <p className="font-display text-2xl text-[#F4EFE6]">No matching photographs</p>
            <p className="text-sm text-[#A6A095]">Reset your room or category filters to explore our full archive.</p>
            <button
              type="button"
              onClick={() => {
                setGalleryCategory('all');
                setGallerySpaceFilter('all');
              }}
              className="mt-2 rounded-lg bg-[#D4B475] px-4 py-2 text-xs font-semibold text-[#0B0D12]"
            >
              Show All Photos
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredGallery.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setLightboxIndex(idx)}
                className="group text-left bg-[#121620] border border-white/10 rounded-xl overflow-hidden hover:border-[#D4B475]/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4B475]"
              >
                <div className="aspect-[4/3] overflow-hidden bg-[#0E121A]">
                  <ResilientImage
                    src={item.imageUrl}
                    alt={item.altText}
                    fallbackTitle={item.title}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </div>
                <div className="p-5 space-y-1.5">
                  <p className="text-xs text-[#A6A095]">
                    <span className="capitalize text-[#D4B475]">{item.category}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{item.spaceName}</span>
                  </p>
                  <h3 className="font-display text-xl font-medium text-[#F4EFE6]">{item.title}</h3>
                  <p className="text-xs text-[#A6A095] line-clamp-2 leading-relaxed">{item.caption}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Accessible Full-Screen Gallery Lightbox */}
      {lightboxIndex !== null && filteredGallery[lightboxIndex] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={filteredGallery[lightboxIndex].title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07090D]/95 p-4 sm:p-8"
        >
          <button
            type="button"
            onClick={() => setLightboxIndex(null)}
            aria-label="Close image viewer"
            className="absolute top-5 right-5 rounded-lg bg-white/10 p-3 text-[#F4EFE6] hover:bg-white/20"
          >
            <X className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() =>
              setLightboxIndex((prev) => (prev === null ? null : (prev - 1 + filteredGallery.length) % filteredGallery.length))
            }
            aria-label="Previous image"
            className="hidden sm:flex items-center justify-center rounded-lg bg-white/10 p-3 text-[#F4EFE6] hover:bg-white/20 mr-4"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          <div className="max-w-4xl w-full space-y-4">
            <div className="aspect-[4/3] max-h-[70vh] w-full overflow-hidden rounded-xl bg-black border border-white/10">
              <ResilientImage
                src={filteredGallery[lightboxIndex].imageUrl}
                alt={filteredGallery[lightboxIndex].altText}
                className="w-full h-full object-contain"
              />
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[#F4EFE6]">
              <div>
                <h3 className="font-display text-2xl">{filteredGallery[lightboxIndex].title}</h3>
                <p className="text-sm text-[#A6A095] mt-0.5">{filteredGallery[lightboxIndex].caption}</p>
              </div>
              <p className="text-xs text-[#D4B475] shrink-0">
                Photo: {filteredGallery[lightboxIndex].photoCredit}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % filteredGallery.length))}
            aria-label="Next image"
            className="hidden sm:flex items-center justify-center rounded-lg bg-white/10 p-3 text-[#F4EFE6] hover:bg-white/20 ml-4"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </div>
      )}

      {/* 4. PACKAGES & INTERACTIVE SERVER-ALIGNED BUDGET ESTIMATOR */}
      <section id="packages" className="mx-auto max-w-6xl px-6 scroll-mt-24">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-medium text-[#D4B475]">03. Packages & Transparent Pricing</p>
          <h2 className="font-display text-3xl sm:text-4xl font-medium text-[#F4EFE6] mt-2">
            Clear inclusions with an itemized live estimator
          </h2>
          <p className="text-sm text-[#A6A095] mt-2">
            All estimates reflect published base venue rates, an 18% hospitality service fee, and 8.5% local tax. Final itemized quotes are issued by our staff.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-5">
            {packages.map((pkg) => {
              const selected = pkg.slug === estPackageSlug;
              return (
                <div
                  key={pkg.slug}
                  className={`rounded-xl border p-6 transition-colors bg-[#121620] ${
                    selected ? 'border-[#D4B475]' : 'border-white/10'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="text-xs text-[#D4B475] font-medium">{pkg.audience}</p>
                      <h3 className="font-display text-2xl font-medium text-[#F4EFE6] mt-1">{pkg.name}</h3>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-lg font-medium text-[#F4EFE6] tabular-nums">
                        From {formatMoney(pkg.startingPriceCents)}
                      </p>
                      <p className="text-xs text-[#A6A095] tabular-nums">
                        {pkg.minHours}h min · {pkg.depositPercent}% deposit
                      </p>
                    </div>
                  </div>
                  <p className="text-sm text-[#A6A095] mt-3 leading-relaxed">{pkg.description}</p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5 pt-4 border-t border-white/10">
                    <div>
                      <p className="text-xs font-semibold text-[#F4EFE6] mb-2">Included</p>
                      <ul className="space-y-1.5 text-xs text-[#A6A095]">
                        {pkg.inclusions.map((inc) => (
                          <li key={inc} className="flex items-start gap-2">
                            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{inc}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#F4EFE6] mb-2">Exclusions</p>
                      <ul className="space-y-1.5 text-xs text-[#A6A095]">
                        {pkg.exclusions.map((exc) => (
                          <li key={exc} className="flex items-start gap-2">
                            <span className="text-[#A6A095] shrink-0" aria-hidden="true">–</span>
                            <span>{exc}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        setEstPackageSlug(pkg.slug);
                        setEstHours(pkg.minHours);
                        setEstAddOnIds([]);
                      }}
                      className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        selected
                          ? 'bg-[#D4B475] text-[#0B0D12]'
                          : 'bg-[#171C28] text-[#F4EFE6] hover:bg-[#1E2536]'
                      }`}
                    >
                      {selected ? 'Active in Estimator' : 'Configure This Package'}
                    </button>
                    <a
                      href="#inquire"
                      onClick={() => setEstPackageSlug(pkg.slug)}
                      className="text-xs font-medium text-[#F4EFE6] underline underline-offset-4 hover:text-[#D4B475]"
                    >
                      Request a Quote
                    </a>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-5 rounded-xl bg-[#171C28] border border-[#D4B475]/30 text-[#F4EFE6] p-6 sm:p-8 space-y-6 lg:sticky lg:top-24">
            <div>
              <p className="text-xs text-[#D4B475]">Live Budget Estimator</p>
              <h3 className="font-display text-2xl font-medium mt-1">
                {activePackage?.name ?? 'Custom Package'}
              </h3>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs text-[#D8D1C5] mb-1.5" htmlFor="est-space">
                  Venue Space
                </label>
                <select
                  id="est-space"
                  value={estSpaceSlug}
                  onChange={(e) => setEstSpaceSlug(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2.5 text-sm text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-[#D4B475]"
                >
                  {spaces.map((s) => (
                    <option key={s.slug} value={s.slug} className="bg-[#121620] text-[#F4EFE6]">
                      {s.name} (from {formatMoney(s.baseRateCents)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex justify-between text-xs text-[#D8D1C5] mb-1.5">
                  <label htmlFor="est-hours">Event Duration</label>
                  <span className="font-mono tabular-nums">{estHours} hours</span>
                </div>
                <input
                  id="est-hours"
                  type="range"
                  min={activePackage?.minHours ?? 6}
                  max={14}
                  value={estHours}
                  onChange={(e) => setEstHours(Number(e.target.value))}
                  className="w-full accent-[#D4B475]"
                />
              </div>

              {activePackage && activePackage.addOns.length > 0 && (
                <div>
                  <p className="text-xs text-[#D8D1C5] mb-2">Optional Enhancements</p>
                  <div className="space-y-2">
                    {activePackage.addOns.map((addon) => {
                      const checked = estAddOnIds.includes(addon.id);
                      return (
                        <label
                          key={addon.id}
                          className="flex items-start justify-between gap-3 rounded-lg border border-white/10 bg-[#121620] p-3 cursor-pointer hover:border-[#D4B475]/40 transition-colors"
                        >
                          <div className="flex items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setEstAddOnIds((prev) =>
                                  checked ? prev.filter((id) => id !== addon.id) : [...prev, addon.id],
                                )
                              }
                              className="mt-0.5 accent-[#D4B475]"
                            />
                            <div>
                              <p className="text-xs font-medium text-[#F4EFE6]">{addon.name}</p>
                              <p className="text-[11px] text-[#A6A095]">{addon.description}</p>
                            </div>
                          </div>
                          <span className="font-mono text-xs tabular-nums text-[#D4B475] shrink-0">
                            +{formatMoney(addon.priceCents)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {estimate && (
              <div className="border-t border-white/10 pt-4 space-y-2 text-xs">
                {estimate.lineItems.map((li) => (
                  <div key={li.label} className="flex justify-between gap-4 text-[#D8D1C5]">
                    <span className="truncate">{li.label}</span>
                    <span className="font-mono tabular-nums shrink-0">{formatMoneyExact(li.totalCents)}</span>
                  </div>
                ))}
                <div className="flex justify-between text-[#A6A095] pt-2 border-t border-white/10">
                  <span>Service Fee (18%)</span>
                  <span className="font-mono tabular-nums">{formatMoneyExact(estimate.serviceFeeCents)}</span>
                </div>
                <div className="flex justify-between text-[#A6A095]">
                  <span>Local Tax (8.5%)</span>
                  <span className="font-mono tabular-nums">{formatMoneyExact(estimate.taxCents)}</span>
                </div>
                <div className="flex justify-between text-base font-semibold text-[#F4EFE6] pt-2 border-t border-white/15">
                  <span>Estimated Total</span>
                  <span className="font-mono tabular-nums">
                    {estLoading ? '...' : formatMoneyExact(estimate.totalCents)}
                  </span>
                </div>
                <div className="flex justify-between text-xs text-[#D4B475]">
                  <span>Estimated Deposit ({estimate.depositPercent}%)</span>
                  <span className="font-mono tabular-nums">{formatMoneyExact(estimate.depositRequiredCents)}</span>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => jumpToInquiry(estSpaceSlug)}
              className="w-full rounded-lg bg-[#D4B475] px-4 py-3 text-sm font-semibold text-[#0B0D12] hover:bg-[#E2C68D] transition-colors"
            >
              Request Quote with This Estimate
            </button>
          </div>
        </div>
      </section>

      {/* 5. TESTIMONIALS */}
      <section className="bg-[#0E121A] py-16 border-y border-white/10">
        <div className="mx-auto max-w-6xl px-6">
          <p className="text-xs font-medium text-[#D4B475] mb-6">Verified Host Perspectives</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {testimonials.map((t) => (
              <blockquote key={t.id} className="bg-[#121620] border border-white/10 rounded-xl p-7 space-y-4">
                <p className="font-display text-xl text-[#F4EFE6] leading-relaxed">“{t.quote}”</p>
                <footer className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10 text-xs">
                  <div>
                    <p className="font-semibold text-[#F4EFE6]">{t.authorName}</p>
                    <p className="text-[#A6A095]">{t.authorRole}</p>
                  </div>
                  <span className="text-[#D4B475] font-medium">{t.outcomeNote}</span>
                </footer>
              </blockquote>
            ))}
          </div>
        </div>
      </section>

      {/* 6. AVAILABILITY CHECKER & INQUIRY WORKFLOW */}
      <section id="inquire" className="mx-auto max-w-6xl px-6 scroll-mt-24">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-medium text-[#D4B475]">04. Availability & Inquiry</p>
          <h2 className="font-display text-3xl sm:text-4xl font-medium text-[#F4EFE6] mt-2">
            Check your date and submit a booking request
          </h2>
          <p className="text-sm text-[#A6A095] mt-2">
            Our availability engine checks half-open intervals, setup/cleanup buffers, and shared-wing conflicts in real time. Note: submitting an inquiry does not reserve a date until a quote is accepted and confirmed.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 bg-[#121620] border border-white/10 rounded-xl p-6 sm:p-8">
            {inqSuccess ? (
              <div className="space-y-5 py-6">
                <div className="inline-flex items-center gap-2 text-emerald-400 text-sm font-semibold">
                  <Check className="w-5 h-5" />
                  <span>Inquiry Received — Reference {inqSuccess.referenceCode}</span>
                </div>
                <h3 className="font-display text-3xl text-[#F4EFE6]">Thank you for considering EventHall.</h3>
                <p className="text-sm text-[#A6A095] leading-relaxed">
                  We have sent a confirmation receipt to <strong className="text-[#F4EFE6]">{inqSuccess.email}</strong>. Our venue coordinator will review operational buffers and send an itemized quote or tour options within 1 business day. Please remember this inquiry does not lock the date until a formal quote is accepted.
                </p>
                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    onClick={onNavigatePortal}
                    className="rounded-lg bg-[#D4B475] px-5 py-2.5 text-sm font-semibold text-[#0B0D12]"
                  >
                    Track Request in My Event
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInqSuccess(null);
                      setAvailResult(null);
                    }}
                    className="rounded-lg border border-white/15 px-5 py-2.5 text-sm font-medium text-[#F4EFE6]"
                  >
                    Submit Another Inquiry
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitInquiry} className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#F4EFE6] mb-1.5" htmlFor="inq-space">
                      Preferred Space
                    </label>
                    <select
                      id="inq-space"
                      value={inqSpaceSlug}
                      onChange={(e) => {
                        setInqSpaceSlug(e.target.value);
                        setAvailResult(null);
                      }}
                      className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2.5 text-sm text-[#F4EFE6]"
                    >
                      {spaces.map((s) => (
                        <option key={s.slug} value={s.slug}>
                          {s.name} (up to {s.standingCapacity})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#F4EFE6] mb-1.5" htmlFor="inq-event-type">
                      Event Type
                    </label>
                    <select
                      id="inq-event-type"
                      value={inqEventType}
                      onChange={(e) => setInqEventType(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2.5 text-sm text-[#F4EFE6]"
                    >
                      <option>Wedding Reception</option>
                      <option>Milestone Dinner</option>
                      <option>Corporate Summit</option>
                      <option>Birthday Soirée</option>
                      <option>Philanthropic Gala</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#F4EFE6] mb-1.5" htmlFor="inq-date">
                      Event Date
                    </label>
                    <input
                      id="inq-date"
                      type="date"
                      required
                      value={inqDate}
                      onChange={(e) => {
                        setInqDate(e.target.value);
                        setAvailResult(null);
                      }}
                      className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2.5 text-sm font-mono tabular-nums text-[#F4EFE6]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#F4EFE6] mb-1.5" htmlFor="inq-start">
                      Start Time
                    </label>
                    <input
                      id="inq-start"
                      type="time"
                      required
                      value={inqStartTime}
                      onChange={(e) => {
                        setInqStartTime(e.target.value);
                        setAvailResult(null);
                      }}
                      className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2.5 text-sm font-mono tabular-nums text-[#F4EFE6]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#F4EFE6] mb-1.5" htmlFor="inq-end">
                      End Time
                    </label>
                    <input
                      id="inq-end"
                      type="time"
                      required
                      value={inqEndTime}
                      onChange={(e) => {
                        setInqEndTime(e.target.value);
                        setAvailResult(null);
                      }}
                      className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2.5 text-sm font-mono tabular-nums text-[#F4EFE6]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-medium text-[#F4EFE6] mb-1.5" htmlFor="inq-guests">
                      Estimated Guest Count
                    </label>
                    <input
                      id="inq-guests"
                      type="number"
                      min={1}
                      max={600}
                      required
                      value={inqGuests}
                      onChange={(e) => {
                        setInqGuests(Number(e.target.value));
                        setAvailResult(null);
                      }}
                      className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2.5 text-sm font-mono tabular-nums text-[#F4EFE6]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleCheckAvailability}
                    disabled={availLoading}
                    className="rounded-lg border border-[#D4B475]/50 bg-[#171C28] px-4 py-2.5 text-sm font-medium text-[#D4B475] hover:bg-[#1E2536] transition-colors disabled:opacity-60"
                  >
                    {availLoading ? 'Checking Room & Buffers...' : 'Check Slot Availability'}
                  </button>
                </div>

                {availResult && (
                  <div
                    role="status"
                    className={`rounded-lg border p-4 text-sm ${
                      availResult.available
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                    }`}
                  >
                    {availResult.available ? (
                      <div className="flex items-start gap-2.5">
                        <Check className="w-4 h-4 mt-0.5 shrink-0" />
                        <div>
                          <p className="font-semibold">This slot and its setup/cleanup buffers are currently open.</p>
                          <p className="text-xs mt-0.5 opacity-90">
                            Capacity fits cleanly (up to {availResult.maxCapacity} guests in selected layout). Complete your details below to request a formal quote.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <p className="font-semibold">{availResult.conflictReason}</p>
                        {availResult.alternatives.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-xs font-medium">Available Alternatives:</p>
                            <div className="flex flex-wrap gap-2">
                              {availResult.alternatives.map((alt, idx) => (
                                <button
                                  key={`${alt.spaceSlug}-${alt.eventDate}-${idx}`}
                                  type="button"
                                  onClick={() => {
                                    setInqSpaceSlug(alt.spaceSlug);
                                    setInqDate(alt.eventDate);
                                    setInqStartTime(alt.startTime);
                                    setInqEndTime(alt.endTime);
                                    setAvailResult(null);
                                  }}
                                  className="rounded-md bg-[#121620] border border-white/15 px-3 py-1.5 text-xs font-medium text-[#F4EFE6] hover:border-[#D4B475]"
                                >
                                  {alt.spaceName} · {formatHumanDate(alt.eventDate)}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-4 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#F4EFE6] mb-1.5" htmlFor="inq-name">
                      Full Name
                    </label>
                    <input
                      id="inq-name"
                      type="text"
                      required
                      value={inqName}
                      onChange={(e) => setInqName(e.target.value)}
                      placeholder="Clara Sterling"
                      className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2.5 text-sm text-[#F4EFE6] placeholder:text-[#6B665D]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#F4EFE6] mb-1.5" htmlFor="inq-email">
                      Email Address
                    </label>
                    <input
                      id="inq-email"
                      type="email"
                      required
                      value={inqEmail}
                      onChange={(e) => setInqEmail(e.target.value)}
                      placeholder="clara@example.com"
                      className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2.5 text-sm text-[#F4EFE6] placeholder:text-[#6B665D]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#F4EFE6] mb-1.5" htmlFor="inq-phone">
                      Phone Number
                    </label>
                    <input
                      id="inq-phone"
                      type="tel"
                      required
                      value={inqPhone}
                      onChange={(e) => setInqPhone(e.target.value)}
                      placeholder="+1 (415) 555-0199"
                      className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2.5 text-sm text-[#F4EFE6] placeholder:text-[#6B665D]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#F4EFE6] mb-1.5" htmlFor="inq-notes">
                    Event Vision & Catering Notes (Optional)
                  </label>
                  <textarea
                    id="inq-notes"
                    rows={3}
                    value={inqNotes}
                    onChange={(e) => setInqNotes(e.target.value)}
                    placeholder="Share timing preferences, AV needs, or catering notes..."
                    className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2.5 text-sm text-[#F4EFE6] placeholder:text-[#6B665D]"
                  />
                </div>

                <div className="space-y-2.5 text-xs text-[#A6A095]">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={inqTerms}
                      onChange={(e) => setInqTerms(e.target.checked)}
                      className="mt-0.5 accent-[#D4B475]"
                    />
                    <span>
                      I understand submitting this inquiry does not reserve the date until a formal quote is accepted and confirmed by EventHall.
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={inqMarketing}
                      onChange={(e) => setInqMarketing(e.target.checked)}
                      className="mt-0.5 accent-[#D4B475]"
                    />
                    <span>Optional: send seasonal showcase invitations and venue availability updates.</span>
                  </label>
                </div>

                {inqError && (
                  <p role="alert" className="text-xs font-medium text-rose-400">
                    {inqError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={inqSubmitting}
                  className="w-full sm:w-auto rounded-lg bg-[#D4B475] px-7 py-3 text-sm font-semibold text-[#0B0D12] hover:bg-[#E2C68D] transition-colors disabled:opacity-60"
                >
                  {inqSubmitting ? 'Submitting Request...' : 'Submit Availability Inquiry'}
                </button>
              </form>
            )}
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-xl font-medium text-[#F4EFE6]">
                  Scheduled Blocks · {spaces.find((s) => s.slug === inqSpaceSlug)?.name}
                </h3>
                <Calendar className="w-4 h-4 text-[#D4B475]" aria-hidden="true" />
              </div>
              <p className="text-xs text-[#A6A095]">
                Anonymized upcoming reservations, active holds, and maintenance blackouts (including setup/cleanup buffers). No guest identities are ever exposed.
              </p>

              {busyDatesForRoom.length === 0 ? (
                <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg p-3">
                  No upcoming conflicts currently scheduled for this space.
                </p>
              ) : (
                <div className="divide-y divide-white/10">
                  {busyDatesForRoom.map(([dateStr, types]) => (
                    <div key={dateStr} className="py-2.5 flex items-center justify-between text-xs">
                      <span className="font-mono tabular-nums text-[#F4EFE6]">{formatHumanDate(dateStr)}</span>
                      <span className="text-amber-400 font-medium capitalize">
                        {types.includes('confirmed')
                          ? 'Reserved'
                          : types.includes('blackout')
                            ? 'Venue Blackout'
                            : 'Active Hold'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-3 text-xs text-[#A6A095]">
              <div className="flex items-center gap-2 text-[#F4EFE6] font-semibold">
                <Info className="w-4 h-4 text-[#D4B475]" aria-hidden="true" />
                <span>How Confirmation Works</span>
              </div>
              <p>01. Submit your preferred space, timing, and guest count.</p>
              <p>02. Receive an itemized, versioned quote with a complimentary hold window.</p>
              <p>03. Accept terms in My Event and complete deposit checkout for instant confirmation.</p>
            </div>
          </div>
        </div>
      </section>

      {/* 7. PRIVATE TOUR, CONTACT & ACCESSIBLE FAQS */}
      <section id="contact-tour" className="mx-auto max-w-6xl px-6 scroll-mt-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-5 bg-[#121620] border border-white/10 rounded-xl p-6 sm:p-8 space-y-6">
            <div>
              <p className="text-xs font-medium text-[#D4B475]">05. Visit & Contact</p>
              <h2 className="font-display text-3xl font-medium text-[#F4EFE6] mt-1">
                Schedule a private walkthrough
              </h2>
            </div>

            <div className="space-y-3 text-sm text-[#A6A095]">
              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-[#D4B475] mt-1 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-medium text-[#F4EFE6]">480 Elmwood Avenue, Arts District</p>
                  <p className="text-xs">180-car underground garage · Valet porte-cochere</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Clock className="w-4 h-4 text-[#D4B475] mt-1 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-medium text-[#F4EFE6]">Private Tours: Tue–Sun, 10:00 AM – 6:00 PM</p>
                  <p className="text-xs">By appointment so occupied events remain undisturbed</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Phone className="w-4 h-4 text-[#D4B475] mt-1 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-medium text-[#F4EFE6]">+1 (415) 555-0180 · concierge@eventhall.studio</p>
                </div>
              </div>
            </div>

            {tourSuccess ? (
              <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-4 text-sm text-emerald-300 space-y-2">
                <p className="font-semibold">Tour Request Received ({tourSuccess})</p>
                <p className="text-xs">Our coordinator will confirm your private arrival slot via email.</p>
                <button
                  type="button"
                  onClick={() => setTourSuccess(null)}
                  className="text-xs underline font-medium"
                >
                  Request another time
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitTour} className="space-y-3 pt-2 border-t border-white/10">
                <p className="text-xs font-semibold text-[#F4EFE6]">
                  {tourMode ? 'Complete Your Private Tour Request' : 'Book a Tour'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Your Name"
                    aria-label="Tour contact name"
                    value={tourName}
                    onChange={(e) => setTourName(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm text-[#F4EFE6] placeholder:text-[#6B665D]"
                  />
                  <input
                    type="email"
                    required
                    placeholder="Email Address"
                    aria-label="Tour contact email"
                    value={tourEmail}
                    onChange={(e) => setTourEmail(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm text-[#F4EFE6] placeholder:text-[#6B665D]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="date"
                    required
                    aria-label="Preferred tour date"
                    value={tourDate}
                    onChange={(e) => setTourDate(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm font-mono tabular-nums text-[#F4EFE6]"
                  />
                  <input
                    type="time"
                    required
                    aria-label="Preferred tour time"
                    value={tourTime}
                    onChange={(e) => setTourTime(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm font-mono tabular-nums text-[#F4EFE6]"
                  />
                </div>
                <select
                  aria-label="Space to tour"
                  value={tourSpace}
                  onChange={(e) => setTourSpace(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm text-[#F4EFE6]"
                >
                  {spaces.map((s) => (
                    <option key={s.slug} value={s.slug}>
                      Tour: {s.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Phone or notes (optional)"
                  aria-label="Tour notes"
                  value={tourPhone || tourNotes}
                  onChange={(e) => {
                    setTourPhone(e.target.value);
                    setTourNotes(e.target.value);
                  }}
                  className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm text-[#F4EFE6] placeholder:text-[#6B665D]"
                />
                {tourError && <p className="text-xs text-rose-400">{tourError}</p>}
                <button
                  type="submit"
                  disabled={tourSubmitting}
                  className="w-full rounded-lg bg-[#D4B475] px-4 py-2.5 text-sm font-semibold text-[#0B0D12] hover:bg-[#E2C68D]"
                >
                  {tourSubmitting ? 'Requesting Tour...' : 'Book a Tour'}
                </button>
              </form>
            )}
          </div>

          <div className="lg:col-span-7 space-y-5">
            <div>
              <p className="text-xs font-medium text-[#D4B475]">06. Policies & FAQs</p>
              <h2 className="font-display text-3xl font-medium text-[#F4EFE6] mt-1">
                Catering, curfews, accessibility & cancellation rules
              </h2>
            </div>

            <div className="divide-y divide-white/10 border border-white/10 rounded-xl bg-[#121620] overflow-hidden">
              {faqs.map((faq) => {
                const isOpen = openFaqId === faq.id;
                return (
                  <div key={faq.id}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                      className="w-full flex items-center justify-between gap-4 px-6 py-4 text-left hover:bg-[#171C28] transition-colors"
                    >
                      <div>
                        <p className="text-[11px] font-medium text-[#D4B475]">{faq.category}</p>
                        <p className="text-sm font-medium text-[#F4EFE6] mt-0.5">{faq.question}</p>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-[#A6A095] shrink-0 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-6 pb-5 text-sm text-[#A6A095] leading-relaxed">
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
