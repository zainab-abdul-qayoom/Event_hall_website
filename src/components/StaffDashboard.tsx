import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  FileText,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  LogIn,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { authFetch, signInWithGoogle } from '../lib/firebase';
import { EventChatbot } from './EventChatbot';
import type {
  AllocationRecord,
  AppUserRecord,
  AuditEventRecord,
  ChangeRequestRecord,
  GalleryItem,
  InquiryRecord,
  OutboxEventRecord,
  PaymentRecord,
  QuoteRecord,
  ReservationRecord,
  TourRequestRecord,
  VenuePackage,
  VenueSpace,
} from '../types/eventhall';
import {
  formatHumanDate,
  formatMoney,
  formatMoneyExact,
  formatStatusLabel,
  formatTimeRemaining,
  statusTextClass,
} from '../types/eventhall';

interface StaffDashboardProps {
  firebaseUser: User | null;
  appUser: AppUserRecord | null;
  spaces: VenueSpace[];
  packages: VenuePackage[];
  onCatalogUpdated: () => void;
}

type StaffTab =
  | 'overview'
  | 'calendar'
  | 'leads'
  | 'reservations'
  | 'finance'
  | 'audit'
  | 'copilot';

export function StaffDashboard({
  firebaseUser,
  appUser,
  spaces,
  packages,
  onCatalogUpdated,
}: StaffDashboardProps) {
  const [activeTab, setActiveTab] = useState<StaffTab>('overview');
  const [copilotDrawerOpen, setCopilotDrawerOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [quotes, setQuotes] = useState<QuoteRecord[]>([]);
  const [reservations, setReservations] = useState<ReservationRecord[]>([]);
  const [allocations, setAllocations] = useState<AllocationRecord[]>([]);
  const [tours, setTours] = useState<TourRequestRecord[]>([]);
  const [changeRequests, setChangeRequests] = useState<ChangeRequestRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEventRecord[]>([]);
  const [outboxEvents, setOutboxEvents] = useState<OutboxEventRecord[]>([]);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [staffUsers, setStaffUsers] = useState<AppUserRecord[]>([]);

  const [leadSearch, setLeadSearch] = useState('');
  const [leadStatusFilter, setLeadStatusFilter] = useState('all');
  const [calSpaceFilter, setCalSpaceFilter] = useState('all');
  const [resFilter, setResFilter] = useState('all');
  const [staffNotesDraft, setStaffNotesDraft] = useState<Record<number, string>>({});

  // Reservation Detail Inspector Drawer
  const [inspectedResId, setInspectedResId] = useState<number | null>(null);

  // Issue Versioned Quote Modal
  const [quoteInquiry, setQuoteInquiry] = useState<InquiryRecord | null>(null);
  const [qSpaceSlug, setQSpaceSlug] = useState('grand-ballroom');
  const [qPkgSlug, setQPkgSlug] = useState('signature-celebration');
  const [qDiscountDollars, setQDiscountDollars] = useState('0');
  const [qHoldHours, setQHoldHours] = useState('72');
  const [qTerms, setQTerms] = useState(
    '30% deposit required within 48 hours of quote acceptance. Remaining balance due 14 days prior to event.',
  );

  // Manual Desk Booking Modal
  const [manualOpen, setManualOpen] = useState(false);
  const [mName, setMName] = useState('');
  const [mEmail, setMEmail] = useState('');
  const [mSpace, setMSpace] = useState(spaces[0]?.slug ?? 'grand-ballroom');
  const [mEventType, setMEventType] = useState('Private Gala');
  const [mDate, setMDate] = useState(() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + 20);
    return d.toISOString().slice(0, 10);
  });
  const [mStart, setMStart] = useState('18:00');
  const [mEnd, setMEnd] = useState('23:00');
  const [mGuests, setMGuests] = useState(120);
  const [mMode, setMMode] = useState<'held' | 'confirmed'>('held');

  // Blackout Modal
  const [blackoutOpen, setBlackoutOpen] = useState(false);
  const [bSpace, setBSpace] = useState(spaces[0]?.slug ?? 'east-hall');
  const [bDate, setBDate] = useState(() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [bStart, setBStart] = useState('08:00');
  const [bEnd, setBEnd] = useState('17:00');
  const [bReason, setBReason] = useState('');

  // Refund Modal
  const [refundTarget, setRefundTarget] = useState<PaymentRecord | null>(null);
  const [refundAmountDollars, setRefundAmountDollars] = useState('');
  const [refundReason, setRefundReason] = useState('');

  const [busy, setBusy] = useState(false);
  const role = appUser?.role ?? 'customer';
  const isStaff = role === 'coordinator' || role === 'manager' || role === 'admin';
  const isManager = role === 'manager' || role === 'admin';

  const spaceName = (slug: string) => spaces.find((s) => s.slug === slug)?.name ?? slug;

  const loadAdminOverview = useCallback(async () => {
    if (!firebaseUser || !isStaff) return;
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/v1/admin/overview');
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not load staff operations.');
      } else {
        setInquiries(data.inquiries ?? []);
        setQuotes(data.quotes ?? []);
        setReservations(data.reservations ?? []);
        setAllocations(data.allocations ?? []);
        setTours(data.tours ?? []);
        setChangeRequests(data.changeRequests ?? []);
        setPayments(data.payments ?? []);
        setAuditEvents(data.auditEvents ?? []);
        setOutboxEvents(data.outboxEvents ?? []);
        setGallery(data.gallery ?? []);
        setStaffUsers(data.users ?? []);
      }
    } catch {
      setError('Unable to reach operations API.');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, isStaff]);

  useEffect(() => {
    loadAdminOverview();
  }, [loadAdminOverview]);

  const inspectedReservation = useMemo(() => {
    if (!inspectedResId) return null;
    return reservations.find((r) => r.id === inspectedResId) ?? null;
  }, [inspectedResId, reservations]);

  // Executive KPIs & Analytics
  const analytics = useMemo(() => {
    const newInqs = inquiries.filter((i) => i.status === 'new').length;
    const reviewingInqs = inquiries.filter((i) => i.status === 'reviewing').length;
    const quotedInqs = inquiries.filter((i) => i.status === 'quoted' || i.status === 'converted').length;
    const activeHolds = reservations.filter((r) => r.status === 'held');
    const urgentHolds = activeHolds.filter(
      (r) => r.holdExpiresAt && new Date(r.holdExpiresAt).getTime() - Date.now() < 24 * 3600000,
    );
    const confirmedEvents = reservations.filter((r) => r.status === 'confirmed' || r.status === 'completed');

    const settledCents = payments
      .filter((p) => p.status === 'succeeded' || p.status === 'partially_refunded')
      .reduce((acc, p) => acc + p.amountCents, 0);

    const collectibleBalanceCents = reservations
      .filter((r) => r.status === 'confirmed' || r.status === 'held')
      .reduce((acc, r) => acc + r.balanceDueCents, 0);

    const sentPipelineCents = quotes
      .filter((q) => q.status === 'sent')
      .reduce((acc, q) => acc + q.totalCents, 0);

    const pendingChanges = changeRequests.filter((c) => c.status === 'pending').length;
    const pendingTours = tours.filter((t) => t.status === 'pending').length;

    const unverifiedCoiCount = reservations
      .filter((r) => r.status === 'confirmed' || r.status === 'held')
      .reduce((acc, r) => acc + (r.vendors ?? []).filter((v) => !v.coiVerified).length, 0);

    // Non-double-counted 30-day Space Utilization:
    // Calculate per physical room wing (east-hall, west-loggia, garden-terrace, ceremony-chapel).
    // When grand-ballroom is booked, constituent allocations already block east-hall & west-loggia once each.
    // To avoid counting grand-ballroom allocations as separate hours on top of its wings, measure physical resource hours against 30 days * 12 sellable hours/day = 360h per wing.
    const nowMs = Date.now();
    const horizonMs = nowMs + 35 * 86400000;
    const sellableHoursPerRoom = 35 * 10; // 10 prime sellable hours/day across 35-day window

    const physicalSlugs = ['east-hall', 'west-loggia', 'garden-terrace', 'ceremony-chapel'];
    const utilizationBySpace = physicalSlugs.map((slug) => {
      const hours = allocations
        .filter((a) => {
          if (a.resourceSlug !== slug) return false;
          const start = new Date(a.bufferedStartUtc).getTime();
          return start >= nowMs - 86400000 && start <= horizonMs;
        })
        .reduce((sum, a) => {
          const hrs =
            (new Date(a.bufferedEndUtc).getTime() - new Date(a.bufferedStartUtc).getTime()) / 3600000;
          return sum + Math.max(0, hrs);
        }, 0);
      const pct = Math.min(100, Math.round((hours / sellableHoursPerRoom) * 100));
      return {
        slug,
        name: spaces.find((s) => s.slug === slug)?.name ?? slug,
        hours: Math.round(hours),
        pct,
      };
    });

    // Contracted Revenue by Booked Space
    const revBySpaceMap: Record<string, number> = {};
    for (const r of reservations) {
      if (r.status === 'canceled') continue;
      revBySpaceMap[r.spaceSlug] = (revBySpaceMap[r.spaceSlug] ?? 0) + r.totalCents;
    }
    const revenueBySpace = Object.entries(revBySpaceMap)
      .map(([slug, cents]) => ({
        slug,
        name: spaces.find((s) => s.slug === slug)?.name ?? slug,
        cents,
      }))
      .sort((a, b) => b.cents - a.cents);

    // Funnel steps
    const totalInq = Math.max(1, inquiries.length);
    const funnel = [
      { label: 'Inquiries Logged', count: inquiries.length, pct: 100 },
      { label: 'Quoted / Active Review', count: reviewingInqs + quotedInqs, pct: Math.round(((reviewingInqs + quotedInqs) / totalInq) * 100) },
      { label: 'Holds Placed', count: activeHolds.length + confirmedEvents.length, pct: Math.min(100, Math.round(((activeHolds.length + confirmedEvents.length) / totalInq) * 100)) },
      { label: 'Confirmed & Completed', count: confirmedEvents.length, pct: Math.min(100, Math.round((confirmedEvents.length / totalInq) * 100)) },
    ];

    return {
      newInqs,
      reviewingInqs,
      activeHoldCount: activeHolds.length,
      urgentHolds,
      confirmedCount: confirmedEvents.length,
      settledCents,
      collectibleBalanceCents,
      sentPipelineCents,
      pendingChanges,
      pendingTours,
      unverifiedCoiCount,
      utilizationBySpace,
      revenueBySpace,
      funnel,
    };
  }, [inquiries, quotes, reservations, payments, changeRequests, tours, allocations, spaces]);

  // Next 14-day matrix columns for Calendar Grid
  const upcomingDays = useMemo(() => {
    const days: { date: string; label: string; dow: string }[] = [];
    const base = new Date();
    for (let i = 0; i < 14; i += 1) {
      const d = new Date(base.getTime() + i * 86400000);
      const iso = d.toISOString().slice(0, 10);
      days.push({
        date: iso,
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
        dow: d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
      });
    }
    return days;
  }, []);

  const filteredInquiries = useMemo(() => {
    return inquiries.filter((inq) => {
      const statusOk = leadStatusFilter === 'all' || inq.status === leadStatusFilter;
      const q = leadSearch.trim().toLowerCase();
      const textOk =
        !q ||
        inq.contactName.toLowerCase().includes(q) ||
        inq.referenceCode.toLowerCase().includes(q) ||
        inq.contactEmail.toLowerCase().includes(q);
      return statusOk && textOk;
    });
  }, [inquiries, leadSearch, leadStatusFilter]);

  const filteredAllocations = useMemo(() => {
    return allocations.filter((a) => calSpaceFilter === 'all' || a.resourceSlug === calSpaceFilter);
  }, [allocations, calSpaceFilter]);

  const filteredReservations = useMemo(() => {
    return reservations.filter((r) => resFilter === 'all' || r.status === resFilter);
  }, [reservations, resFilter]);

  async function handleUpdateInquiry(
    id: number,
    updates: { status?: string; staffNotes?: string; assignedStaffEmail?: string },
  ) {
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch(`/api/v1/admin/inquiries/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error);
      else {
        setNotice(`Inquiry ${data.inquiry.referenceCode} updated.`);
        await loadAdminOverview();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateTour(id: number, status: 'pending' | 'scheduled' | 'completed' | 'canceled') {
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch(`/api/v1/admin/tours/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error);
      else {
        setNotice(`Tour ${data.tour.referenceCode} marked ${formatStatusLabel(status)}.`);
        await loadAdminOverview();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleExtendHold(reservationId: number, hours = 24) {
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch(`/api/v1/admin/reservations/${reservationId}/extend-hold`, {
        method: 'POST',
        body: JSON.stringify({ hours }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error);
      else {
        setNotice(`Extended hold for ${data.reservation.bookingRef} by ${hours} hours.`);
        await loadAdminOverview();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleTransitionReservationStatus(
    reservationId: number,
    status: 'confirmed' | 'completed',
    reason: string,
  ) {
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch(`/api/v1/admin/reservations/${reservationId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, reason }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error);
      else {
        setNotice(`Reservation ${data.reservation.bookingRef} marked ${formatStatusLabel(status)}.`);
        await loadAdminOverview();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleVendorCoi(reservation: ReservationRecord, vendorId: string, verified: boolean) {
    setBusy(true);
    setError(null);
    try {
      const nextVendors = (reservation.vendors ?? []).map((v) =>
        v.id === vendorId ? { ...v, coiVerified: verified } : v,
      );
      const res = await authFetch(`/api/v1/reservations/${reservation.id}/planning`, {
        method: 'PATCH',
        body: JSON.stringify({ vendors: nextVendors }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error);
      else {
        setReservations((prev) => prev.map((r) => (r.id === reservation.id ? data.reservation : r)));
        setNotice(`Updated vendor COI verification status on ${reservation.bookingRef}.`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleIssueQuote(e: React.FormEvent) {
    e.preventDefault();
    if (!quoteInquiry) return;
    setBusy(true);
    setError(null);
    try {
      const discountCents = Math.max(0, Math.round(Number(qDiscountDollars || 0) * 100));
      const res = await authFetch('/api/v1/admin/quotes', {
        method: 'POST',
        body: JSON.stringify({
          inquiryId: quoteInquiry.id,
          spaceSlug: qSpaceSlug,
          packageSlug: qPkgSlug,
          addOnIds: quoteInquiry.selectedAddOnIds,
          eventDate: quoteInquiry.eventDate,
          startTime: quoteInquiry.startTime,
          endTime: quoteInquiry.endTime,
          guestCount: quoteInquiry.guestCount,
          discountCents,
          holdHours: Number(qHoldHours || 72),
          termsSnapshot: qTerms,
        }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Could not issue quote.');
      else {
        setNotice(`Quote ${data.quote.quoteNumber} (v${data.quote.version}) issued and dispatched.`);
        setQuoteInquiry(null);
        await loadAdminOverview();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateManualBooking(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch('/api/v1/admin/reservations/manual', {
        method: 'POST',
        body: JSON.stringify({
          customerName: mName,
          customerEmail: mEmail,
          spaceSlug: mSpace,
          eventType: mEventType,
          eventDate: mDate,
          startTime: mStart,
          endTime: mEnd,
          guestCount: mGuests,
          mode: mMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Could not create desk booking.');
      else {
        setNotice(`Desk reservation ${data.reservation.bookingRef} created (${data.reservation.status}).`);
        setManualOpen(false);
        await loadAdminOverview();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateBlackout(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch('/api/v1/admin/blackouts', {
        method: 'POST',
        body: JSON.stringify({
          spaceSlug: bSpace,
          eventDate: bDate,
          startTime: bStart,
          endTime: bEnd,
          reason: bReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Could not create blackout.');
      else {
        setNotice(`Blackout period saved across ${data.allocations.length} resource allocation(s).`);
        setBlackoutOpen(false);
        setBReason('');
        await loadAdminOverview();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleReleaseBlackout(id: number) {
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch(`/api/v1/admin/blackouts/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) setError(data.error);
      else {
        setNotice('Blackout block released.');
        await loadAdminOverview();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleResolveChangeRequest(id: number, decision: 'approved' | 'rejected') {
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch(`/api/v1/admin/change-requests/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error);
      else {
        setNotice(`Change request #${id} ${decision}.`);
        await loadAdminOverview();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleProcessRefund(e: React.FormEvent) {
    e.preventDefault();
    if (!refundTarget) return;
    setBusy(true);
    setError(null);
    try {
      const refundAmountCents = Math.round(Number(refundAmountDollars || 0) * 100);
      const res = await authFetch(`/api/v1/admin/payments/${refundTarget.id}/refund`, {
        method: 'POST',
        body: JSON.stringify({ refundAmountCents, reason: refundReason }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Refund failed.');
      else {
        setNotice(`Refund recorded for ${data.payment.providerRef}.`);
        setRefundTarget(null);
        setRefundReason('');
        await loadAdminOverview();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleGallery(item: GalleryItem) {
    setBusy(true);
    try {
      const res = await authFetch(`/api/v1/admin/gallery/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ published: !item.published }),
      });
      if (res.ok) {
        onCatalogUpdated();
        await loadAdminOverview();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRoleChange(userId: number, newRole: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch(`/api/v1/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role: newRole }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error);
      else {
        setNotice(`Updated role for ${data.user.email} to ${newRole}.`);
        await loadAdminOverview();
      }
    } finally {
      setBusy(false);
    }
  }

  function exportFinanceCsv() {
    const headers = ['ProviderRef', 'ReservationId', 'Type', 'AmountUSD', 'Status', 'CreatedAt'];
    const rows = payments.map((p) => [
      p.providerRef,
      String(p.reservationId),
      p.paymentType,
      (p.amountCents / 100).toFixed(2),
      p.status,
      p.createdAt,
    ]);
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `eventhall-reconciliation-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-20 text-center space-y-5">
        <Shield className="w-8 h-8 text-[#D4B475] mx-auto" />
        <h1 className="font-display text-4xl text-[#F4EFE6]">Staff Operations Console</h1>
        <p className="text-sm text-[#A6A095]">
          Sign in with an authorized EventHall Coordinator, Manager, or Administrator account to access the calendar, quote builder, blackouts, AI Operations Copilot, and reconciliation ledger.
        </p>
        <button
          type="button"
          onClick={() => signInWithGoogle()}
          className="inline-flex items-center gap-2 rounded-lg bg-[#D4B475] px-6 py-3 text-sm font-semibold text-[#0B0D12]"
        >
          <LogIn className="w-4 h-4" />
          <span>Sign In with Google</span>
        </button>
      </div>
    );
  }

  if (!isStaff) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-20 text-center space-y-4">
        <Shield className="w-8 h-8 text-rose-400 mx-auto" />
        <h1 className="font-display text-3xl text-[#F4EFE6]">Staff Authorization Required</h1>
        <p className="text-sm text-[#A6A095]">
          Your account (<span className="font-mono text-[#F4EFE6]">{appUser?.email ?? firebaseUser.email}</span>) currently holds the{' '}
          <strong className="capitalize text-[#F4EFE6]">{role}</strong> role. Please contact an EventHall Administrator to request Coordinator or Manager permissions, or return to the Customer Portal.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <div className="flex flex-col lg:flex-row gap-8 items-start">
        {/* Sidebar Navigation */}
        <aside className="w-full lg:w-64 shrink-0 bg-[#121620] border border-white/10 rounded-xl p-3 space-y-1">
          <div className="px-3 py-2.5 border-b border-white/10 mb-2">
            <p className="text-xs font-semibold text-[#F4EFE6] truncate">{appUser?.email}</p>
            <p className="text-[11px] text-[#D4B475] capitalize">{role} Access</p>
          </div>
          {(
            [
              { id: 'overview', label: 'Overview & Analytics', icon: LayoutDashboard },
              { id: 'calendar', label: 'Calendar & Matrix', icon: Calendar },
              { id: 'leads', label: 'Leads, Quotes & Tours', icon: Inbox },
              { id: 'reservations', label: 'Reservations & Desk', icon: FileText },
              { id: 'finance', label: 'Finance & Refunds', icon: DollarSign },
              { id: 'audit', label: 'Audit, Content & Roles', icon: ImageIcon },
              { id: 'copilot', label: 'AI Operations Copilot', icon: Sparkles },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#D4B475] text-[#0B0D12] font-semibold'
                    : 'text-[#A6A095] hover:bg-[#171C28] hover:text-[#F4EFE6]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'leads' && analytics.newInqs + analytics.pendingTours > 0 && (
                  <span
                    className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                      active ? 'bg-[#0B0D12]/20 text-[#0B0D12]' : 'bg-[#0E121A] text-[#D4B475]'
                    }`}
                  >
                    {analytics.newInqs + analytics.pendingTours}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 space-y-6 w-full">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <p className="text-xs text-[#A6A095]">EventHall Operations / {formatStatusLabel(activeTab)}</p>
              <h1 className="font-display text-3xl font-medium text-[#F4EFE6]">Staff Operations Console</h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCopilotDrawerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4B475]/50 bg-[#171C28] px-3.5 py-2 text-xs font-semibold text-[#D4B475] hover:bg-[#1F2738]"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Operations Copilot</span>
              </button>
              <button
                type="button"
                onClick={() => setManualOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4B475] px-4 py-2 text-xs font-semibold text-[#0B0D12] hover:bg-[#E2C68D]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Manual Desk Booking</span>
              </button>
              {isManager && (
                <button
                  type="button"
                  onClick={() => setBlackoutOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#121620] px-4 py-2 text-xs font-medium text-[#F4EFE6] hover:bg-[#171C28]"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>Add Blackout</span>
                </button>
              )}
              <button
                type="button"
                onClick={loadAdminOverview}
                aria-label="Refresh operations data"
                className="rounded-lg border border-white/15 bg-[#121620] p-2 text-[#F4EFE6] hover:bg-[#171C28]"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300 flex justify-between"
            >
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300 flex justify-between"
            >
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* OVERVIEW & EXECUTIVE ANALYTICS */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* 6 Executive KPIs */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
                <div className="bg-[#121620] border border-white/10 rounded-xl p-4">
                  <p className="text-[11px] text-[#A6A095]">Settled Revenue</p>
                  <p className="font-mono text-xl font-semibold text-[#D4B475] tabular-nums mt-1">
                    {formatMoney(analytics.settledCents)}
                  </p>
                </div>
                <div className="bg-[#121620] border border-white/10 rounded-xl p-4">
                  <p className="text-[11px] text-[#A6A095]">Collectible Balance</p>
                  <p className="font-mono text-xl font-semibold text-[#F4EFE6] tabular-nums mt-1">
                    {formatMoney(analytics.collectibleBalanceCents)}
                  </p>
                </div>
                <div className="bg-[#121620] border border-white/10 rounded-xl p-4">
                  <p className="text-[11px] text-[#A6A095]">Sent Quote Pipeline</p>
                  <p className="font-mono text-xl font-semibold text-emerald-400 tabular-nums mt-1">
                    {formatMoney(analytics.sentPipelineCents)}
                  </p>
                </div>
                <div className="bg-[#121620] border border-white/10 rounded-xl p-4">
                  <p className="text-[11px] text-[#A6A095]">Active 48h Holds</p>
                  <p className="font-mono text-xl font-semibold text-amber-400 tabular-nums mt-1">
                    {analytics.activeHoldCount}
                    {analytics.urgentHolds.length > 0 && (
                      <span className="text-[10px] text-rose-400 ml-1.5 font-normal">
                        ({analytics.urgentHolds.length} &lt;24h)
                      </span>
                    )}
                  </p>
                </div>
                <div className="bg-[#121620] border border-white/10 rounded-xl p-4">
                  <p className="text-[11px] text-[#A6A095]">Leads Awaiting Triage</p>
                  <p className="font-mono text-xl font-semibold text-[#F4EFE6] tabular-nums mt-1">
                    {analytics.newInqs + analytics.reviewingInqs}
                  </p>
                </div>
                <div className="bg-[#121620] border border-white/10 rounded-xl p-4">
                  <p className="text-[11px] text-[#A6A095]">Ops Queue (COI/Changes)</p>
                  <p className="font-mono text-xl font-semibold text-[#F4EFE6] tabular-nums mt-1">
                    {analytics.pendingChanges + analytics.pendingTours + analytics.unverifiedCoiCount}
                  </p>
                </div>
              </div>

              {/* Analytics Row: Funnel + Space Utilization + Contracted Revenue by Hall */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Sales Funnel */}
                <div className="bg-[#121620] border border-white/10 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-medium text-[#F4EFE6] flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-[#D4B475]" />
                      <span>Sales Conversion Funnel</span>
                    </h2>
                  </div>
                  <div className="space-y-3">
                    {analytics.funnel.map((stage) => (
                      <div key={stage.label} className="space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="text-[#E6E0D6]">{stage.label}</span>
                          <span className="font-mono text-[#D4B475] tabular-nums">
                            {stage.count} ({stage.pct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full rounded bg-[#0E121A] overflow-hidden border border-white/5">
                          <div
                            className="h-full bg-[#D4B475]"
                            style={{ width: `${Math.max(4, stage.pct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Physical Space Utilization (Non-double-counted) */}
                <div className="bg-[#121620] border border-white/10 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-medium text-[#F4EFE6] flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-[#D4B475]" />
                      <span>35-Day Wing Utilization</span>
                    </h2>
                    <span className="text-[10px] font-mono text-[#A6A095]">Deduplicated Wings</span>
                  </div>
                  <div className="space-y-3">
                    {analytics.utilizationBySpace.map((sp) => (
                      <div key={sp.slug} className="space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="text-[#E6E0D6] truncate">{sp.name}</span>
                          <span className="font-mono text-[#A6A095] tabular-nums shrink-0">
                            {sp.hours}h · <strong className="text-emerald-400">{sp.pct}%</strong>
                          </span>
                        </div>
                        <div className="h-2 w-full rounded bg-[#0E121A] overflow-hidden border border-white/5">
                          <div
                            className="h-full bg-emerald-500/80"
                            style={{ width: `${Math.max(3, sp.pct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Revenue Share by Venue Space */}
                <div className="bg-[#121620] border border-white/10 rounded-xl p-5 space-y-4">
                  <h2 className="font-display text-lg font-medium text-[#F4EFE6] flex items-center gap-2">
                    <DollarSign className="w-4 h-4 text-[#D4B475]" />
                    <span>Booked Volume by Space</span>
                  </h2>
                  <div className="space-y-2.5 text-xs">
                    {analytics.revenueBySpace.map((row) => {
                      const topCents = analytics.revenueBySpace[0]?.cents || 1;
                      const pct = Math.round((row.cents / topCents) * 100);
                      return (
                        <div key={row.slug} className="space-y-1">
                          <div className="flex justify-between">
                            <span className="text-[#E6E0D6] truncate">{row.name}</span>
                            <span className="font-mono text-[#D4B475] tabular-nums">
                              {formatMoney(row.cents)}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded bg-[#0E121A] overflow-hidden">
                            <div className="h-full bg-[#D4B475]/80" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Operational Alert Queues */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-4">
                  <h2 className="font-display text-xl font-medium text-[#F4EFE6]">
                    Expiring Holds & Upcoming Bookings
                  </h2>
                  <div className="divide-y divide-white/10 text-xs">
                    {reservations.slice(0, 7).map((r) => {
                      const isUrgent =
                        r.status === 'held' &&
                        r.holdExpiresAt &&
                        new Date(r.holdExpiresAt).getTime() - Date.now() < 24 * 3600000;
                      return (
                        <div key={r.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-medium text-[#F4EFE6] truncate">
                              {r.customerName} ·{' '}
                              <button
                                type="button"
                                onClick={() => setInspectedResId(r.id)}
                                className="font-mono text-[#D4B475] hover:underline"
                              >
                                {r.bookingRef}
                              </button>
                            </p>
                            <p className="text-[#A6A095] truncate">
                              {spaceName(r.spaceSlug)} · {formatHumanDate(r.eventDate)}
                            </p>
                          </div>
                          <div className="text-right shrink-0 flex items-center gap-2">
                            <div>
                              <p className={`font-semibold ${statusTextClass(r.status)}`}>
                                {formatStatusLabel(r.status)}
                              </p>
                              {r.status === 'held' && (
                                <p className={`text-[11px] ${isUrgent ? 'text-rose-400 font-semibold' : 'text-amber-400'}`}>
                                  {formatTimeRemaining(r.holdExpiresAt)}
                                </p>
                              )}
                            </div>
                            {r.status === 'held' && isManager && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleExtendHold(r.id, 24)}
                                className="rounded border border-[#D4B475]/40 bg-[#0E121A] px-2 py-1 text-[11px] text-[#D4B475] hover:bg-[#171C28]"
                              >
                                +24h Hold
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-4">
                  <h2 className="font-display text-xl font-medium text-[#F4EFE6]">
                    Tours, Change Requests & Vendor COI Alerts
                  </h2>
                  <div className="divide-y divide-white/10 text-xs">
                    {tours.map((t) => (
                      <div key={`tour-${t.id}`} className="py-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-medium text-[#F4EFE6]">
                            Tour: {t.contactName} ({t.referenceCode})
                          </p>
                          <p className="text-[#A6A095]">
                            {spaceName(t.spaceSlug)} · {formatHumanDate(t.preferredDate)} at {t.preferredTime}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`font-semibold ${statusTextClass(t.status)}`}>
                            {formatStatusLabel(t.status)}
                          </span>
                          {t.status === 'pending' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleUpdateTour(t.id, 'scheduled')}
                              className="rounded border border-[#D4B475]/40 px-2 py-1 text-[11px] text-[#D4B475] hover:bg-[#171C28]"
                            >
                              Schedule
                            </button>
                          )}
                          {t.status === 'scheduled' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleUpdateTour(t.id, 'completed')}
                              className="rounded border border-emerald-500/40 px-2 py-1 text-[11px] text-emerald-400 hover:bg-emerald-500/10"
                            >
                              Complete
                            </button>
                          )}
                        </div>
                      </div>
                    ))}

                    {changeRequests
                      .filter((c) => c.status === 'pending')
                      .map((c) => (
                        <div key={`cr-${c.id}`} className="py-3 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="font-medium text-[#F4EFE6] flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                              <span>Change Request #{c.id}</span>
                            </p>
                            <p className="text-[#A6A095]">
                              Proposed: {spaceName(c.proposedSpaceSlug)} · {formatHumanDate(c.proposedDate)} ({c.proposedGuestCount} guests)
                            </p>
                          </div>
                          {isManager && (
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleResolveChangeRequest(c.id, 'approved')}
                                className="rounded bg-emerald-600 px-2.5 py-1 text-white"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleResolveChangeRequest(c.id, 'rejected')}
                                className="rounded border border-white/15 px-2.5 py-1 text-[#F4EFE6]"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      ))}

                    {reservations
                      .filter((r) => (r.vendors ?? []).some((v) => !v.coiVerified))
                      .map((r) => {
                        const pendingVendors = (r.vendors ?? []).filter((v) => !v.coiVerified);
                        return (
                          <div key={`coi-${r.id}`} className="py-3 flex items-center justify-between gap-3">
                            <div>
                              <p className="font-medium text-[#F4EFE6] flex items-center gap-1.5">
                                <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                                <span>
                                  {pendingVendors.length} Vendor COI Pending — {r.bookingRef}
                                </span>
                              </p>
                              <p className="text-[#A6A095]">
                                {pendingVendors.map((v) => v.company).join(', ')}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setInspectedResId(r.id)}
                              className="rounded border border-white/15 px-2.5 py-1 text-[11px] text-[#D4B475] hover:bg-[#171C28]"
                            >
                              Inspect COIs
                            </button>
                          </div>
                        );
                      })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* UNIFIED CALENDAR & 14-DAY ROOM MATRIX */}
          {activeTab === 'calendar' && (
            <div className="space-y-6">
              {/* Visual Room × Date Matrix */}
              <div className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-medium text-[#F4EFE6]">
                      14-Day Room Allocation Matrix
                    </h2>
                    <p className="text-xs text-[#A6A095]">
                      Unified snapshot across constituent rooms & shared Grand Ballroom locks.
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-[11px] text-[#A6A095]">
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500/80 inline-block" /> Confirmed
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-amber-400/80 inline-block" /> 48h Hold
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-rose-500/80 inline-block" /> Blackout
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-white/10 text-[#A6A095]">
                        <th className="py-2 pr-3 font-medium min-w-[160px]">Venue Hall / Wing</th>
                        {upcomingDays.map((d) => (
                          <th key={d.date} className="py-2 px-1 text-center font-mono font-normal">
                            <span className="block text-[10px] text-[#6B665D]">{d.dow}</span>
                            <span>{d.label.replace(/\s+/g, '')}</span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {spaces.map((sp) => (
                        <tr key={sp.slug}>
                          <td className="py-2.5 pr-3 font-medium text-[#F4EFE6] truncate max-w-[180px]">
                            {sp.name}
                          </td>
                          {upcomingDays.map((d) => {
                            const dayAllocs = allocations.filter(
                              (a) => a.resourceSlug === sp.slug && a.eventDate === d.date,
                            );
                            const top = dayAllocs[0];
                            const cellClass = !top
                              ? 'bg-[#0E121A] text-[#6B665D]'
                              : top.allocationType === 'confirmed'
                                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 font-semibold'
                                : top.allocationType === 'hold'
                                  ? 'bg-amber-500/20 border-amber-500/40 text-amber-300 font-semibold'
                                  : 'bg-rose-500/20 border-rose-500/40 text-rose-300 font-semibold';
                            const label = !top
                              ? '·'
                              : top.allocationType === 'confirmed'
                                ? 'C'
                                : top.allocationType === 'hold'
                                  ? 'H'
                                  : 'B';
                            return (
                              <td key={`${sp.slug}-${d.date}`} className="p-1 text-center">
                                <div
                                  title={
                                    top
                                      ? `${sp.name} (${d.date}): ${formatStatusLabel(top.allocationType)}${top.blackoutReason ? ` — ${top.blackoutReason}` : ''}`
                                      : `${sp.name} (${d.date}): Open`
                                  }
                                  className={`h-7 rounded border border-white/5 flex items-center justify-center font-mono ${cellClass}`}
                                >
                                  {label}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Filterable Allocation Ledger */}
              <div className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-2xl font-medium text-[#F4EFE6]">
                      Active Room Allocations & Buffers
                    </h2>
                    <p className="text-xs text-[#A6A095]">
                      Includes setup/cleanup buffer intervals and automatic shared-wing locks for the Grand Ballroom.
                    </p>
                  </div>
                  <select
                    aria-label="Filter calendar by space"
                    value={calSpaceFilter}
                    onChange={(e) => setCalSpaceFilter(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-xs font-medium text-[#F4EFE6]"
                  >
                    <option value="all">All Rooms & Wings</option>
                    {spaces.map((s) => (
                      <option key={s.slug} value={s.slug}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-[#A6A095]">
                        <th className="py-3 pr-4 font-medium">Event Date</th>
                        <th className="py-3 pr-4 font-medium">Resource / Room</th>
                        <th className="py-3 pr-4 font-medium">Allocation Type</th>
                        <th className="py-3 pr-4 font-medium">Buffered Window (UTC)</th>
                        <th className="py-3 font-medium text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {filteredAllocations.map((alloc) => (
                        <tr key={alloc.id} className="hover:bg-[#171C28]">
                          <td className="py-3 pr-4 font-mono tabular-nums text-[#F4EFE6]">
                            {formatHumanDate(alloc.eventDate)}
                          </td>
                          <td className="py-3 pr-4 font-medium text-[#F4EFE6]">
                            {spaceName(alloc.resourceSlug)}
                          </td>
                          <td className="py-3 pr-4">
                            <span className={`font-semibold ${statusTextClass(alloc.allocationType)}`}>
                              {formatStatusLabel(alloc.allocationType)}
                            </span>
                            {alloc.blackoutReason && (
                              <span className="block text-[11px] text-[#A6A095]">{alloc.blackoutReason}</span>
                            )}
                          </td>
                          <td className="py-3 pr-4 font-mono tabular-nums text-[#A6A095]">
                            {new Date(alloc.bufferedStartUtc).toISOString().slice(11, 16)}–
                            {new Date(alloc.bufferedEndUtc).toISOString().slice(11, 16)}
                          </td>
                          <td className="py-3 text-right">
                            {alloc.allocationType === 'blackout' && isManager && alloc.id && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleReleaseBlackout(alloc.id!)}
                                className="text-xs text-rose-400 underline"
                              >
                                Release Blackout
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* LEAD INBOX, VERSIONED QUOTES & PRIVATE TOURS */}
          {activeTab === 'leads' && (
            <div className="space-y-6">
              <div className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <input
                    type="search"
                    placeholder="Search by client name, reference, or email..."
                    value={leadSearch}
                    onChange={(e) => setLeadSearch(e.target.value)}
                    className="w-full sm:w-72 rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-xs text-[#F4EFE6] placeholder:text-[#6B665D]"
                  />
                  <div className="flex flex-wrap gap-1 p-1 bg-[#0E121A] border border-white/10 rounded-lg">
                    {['all', 'new', 'reviewing', 'quoted', 'converted', 'closed'].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setLeadStatusFilter(st)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize ${
                          leadStatusFilter === st
                            ? 'bg-[#D4B475] text-[#0B0D12] font-semibold'
                            : 'text-[#A6A095]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-4">
                  {filteredInquiries.map((inq) => {
                    const inqQuotes = quotes.filter((q) => q.inquiryId === inq.id);
                    const noteVal = staffNotesDraft[inq.id] ?? inq.staffNotes ?? '';
                    return (
                      <div key={inq.id} className="border border-white/10 bg-[#0E121A] rounded-xl p-5 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div>
                            <p className="text-xs font-mono text-[#A6A095]">
                              {inq.referenceCode} ·{' '}
                              <span className={`font-semibold ${statusTextClass(inq.status)}`}>
                                {formatStatusLabel(inq.status)}
                              </span>
                              {inq.assignedStaffEmail && (
                                <span> · Owner: {inq.assignedStaffEmail}</span>
                              )}
                            </p>
                            <h3 className="font-display text-xl font-medium text-[#F4EFE6] mt-0.5">
                              {inq.contactName} — {inq.eventType}
                            </h3>
                            <p className="text-xs text-[#A6A095]">
                              {spaceName(inq.spaceSlug)} · {formatHumanDate(inq.eventDate)} ({inq.startTime}–
                              {inq.endTime}) · {inq.guestCount} guests · {inq.contactEmail}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setQuoteInquiry(inq);
                                setQSpaceSlug(inq.spaceSlug);
                                setQPkgSlug(inq.packageSlug || packages[0]?.slug || 'signature-celebration');
                              }}
                              className="rounded-lg bg-[#D4B475] px-3.5 py-2 text-xs font-semibold text-[#0B0D12]"
                            >
                              {inqQuotes.length > 0 ? 'Revise Quote (New Version)' : 'Create Quote'}
                            </button>
                            {inq.status === 'new' && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateInquiry(inq.id, {
                                    status: 'reviewing',
                                    assignedStaffEmail: appUser?.email,
                                  })
                                }
                                className="rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-[#F4EFE6]"
                              >
                                Assign to Me
                              </button>
                            )}
                          </div>
                        </div>

                        {inq.notes && <p className="text-xs text-[#A6A095] bg-[#121620] rounded p-3">{inq.notes}</p>}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <input
                            type="text"
                            placeholder="Internal staff triage note..."
                            value={noteVal}
                            onChange={(e) =>
                              setStaffNotesDraft((prev) => ({ ...prev, [inq.id]: e.target.value }))
                            }
                            className="flex-1 min-w-[200px] rounded border border-white/10 bg-[#121620] px-2.5 py-1.5 text-xs text-[#F4EFE6] placeholder:text-[#6B665D]"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleUpdateInquiry(inq.id, { staffNotes: noteVal })}
                            className="rounded border border-white/15 px-3 py-1.5 text-xs font-medium text-[#D4B475] hover:bg-[#171C28]"
                          >
                            Save Note
                          </button>
                        </div>

                        {inqQuotes.length > 0 && (
                          <div className="flex flex-wrap gap-3 pt-1">
                            {inqQuotes.map((q) => (
                              <span key={q.id} className="text-xs font-mono text-[#A6A095]">
                                {q.quoteNumber} ({formatStatusLabel(q.status)} · {formatMoneyExact(q.totalCents)})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Tour Requests Triage Queue */}
              <div className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-4">
                <h2 className="font-display text-2xl font-medium text-[#F4EFE6]">Private Tour Queue</h2>
                <div className="divide-y divide-white/10 text-xs">
                  {tours.map((t) => (
                    <div key={t.id} className="py-3.5 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="font-mono font-semibold text-[#D4B475]">
                          {t.referenceCode} ·{' '}
                          <span className={statusTextClass(t.status)}>{formatStatusLabel(t.status)}</span>
                        </p>
                        <p className="text-sm font-medium text-[#F4EFE6] mt-0.5">
                          {t.contactName} — {t.eventType}
                        </p>
                        <p className="text-[#A6A095]">
                          {spaceName(t.spaceSlug)} · {formatHumanDate(t.preferredDate)} at {t.preferredTime} ·{' '}
                          {t.contactEmail}
                        </p>
                        {t.notes && <p className="text-[#A6A095] mt-1">{t.notes}</p>}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {(['scheduled', 'completed', 'canceled'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={busy || t.status === st}
                            onClick={() => handleUpdateTour(t.id, st)}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                              t.status === st
                                ? 'border-[#D4B475] bg-[#D4B475]/15 text-[#D4B475]'
                                : 'border-white/15 text-[#E6E0D6] hover:bg-[#171C28]'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* RESERVATIONS & INSPECTOR */}
          {activeTab === 'reservations' && (
            <div className="space-y-6">
              <div className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-2xl font-medium text-[#F4EFE6]">
                      All Reservations & Timed Holds
                    </h2>
                    <p className="text-xs text-[#A6A095]">
                      Select any booking row to inspect Run-of-Show cues, verify vendor COIs, or manage hold expiry.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1 p-1 bg-[#0E121A] border border-white/10 rounded-lg">
                    {['all', 'held', 'confirmed', 'completed', 'canceled'].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setResFilter(st)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize ${
                          resFilter === st
                            ? 'bg-[#D4B475] text-[#0B0D12] font-semibold'
                            : 'text-[#A6A095]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-[#A6A095]">
                        <th className="py-3 pr-4 font-medium">Ref</th>
                        <th className="py-3 pr-4 font-medium">Customer</th>
                        <th className="py-3 pr-4 font-medium">Space & Date</th>
                        <th className="py-3 pr-4 font-medium">Status</th>
                        <th className="py-3 pr-4 font-medium">Planning / COIs</th>
                        <th className="py-3 pr-4 font-medium text-right">Total</th>
                        <th className="py-3 pr-4 font-medium text-right">Balance</th>
                        <th className="py-3 font-medium text-right">Inspect</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {filteredReservations.map((r) => {
                        const vendorCount = r.vendors?.length ?? 0;
                        const verifiedCount = (r.vendors ?? []).filter((v) => v.coiVerified).length;
                        return (
                          <tr key={r.id} className="hover:bg-[#171C28]">
                            <td className="py-3 pr-4 font-mono text-[#D4B475]">{r.bookingRef}</td>
                            <td className="py-3 pr-4">
                              <p className="font-medium text-[#F4EFE6]">{r.customerName}</p>
                              <p className="text-[#A6A095]">{r.customerEmail}</p>
                            </td>
                            <td className="py-3 pr-4">
                              <p className="text-[#F4EFE6]">{spaceName(r.spaceSlug)}</p>
                              <p className="font-mono tabular-nums text-[#A6A095]">
                                {r.eventDate} · {r.startTime}–{r.endTime}
                              </p>
                            </td>
                            <td className="py-3 pr-4">
                              <span className={`font-semibold ${statusTextClass(r.status)}`}>
                                {formatStatusLabel(r.status)}
                              </span>
                              {r.status === 'held' && r.holdExpiresAt && (
                                <span className="block text-[11px] text-amber-400">
                                  {formatTimeRemaining(r.holdExpiresAt)}
                                </span>
                              )}
                              {r.refundStatus !== 'none' && (
                                <span className="block text-[11px] text-[#A6A095]">
                                  Refund: {formatStatusLabel(r.refundStatus)}
                                </span>
                              )}
                            </td>
                            <td className="py-3 pr-4 text-[11px] text-[#A6A095] font-mono">
                              <span>{r.runOfShow?.length ?? 0} cues</span>
                              <span className="block">
                                COI {verifiedCount}/{vendorCount}
                              </span>
                            </td>
                            <td className="py-3 pr-4 font-mono tabular-nums text-right text-[#F4EFE6]">
                              {formatMoneyExact(r.totalCents)}
                            </td>
                            <td className="py-3 pr-4 font-mono tabular-nums text-right text-[#F4EFE6]">
                              {formatMoneyExact(r.balanceDueCents)}
                            </td>
                            <td className="py-3 text-right">
                              <button
                                type="button"
                                onClick={() => setInspectedResId(r.id)}
                                className="rounded border border-white/15 px-2.5 py-1 text-[11px] font-medium text-[#D4B475] hover:bg-[#0E121A]"
                              >
                                Details
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* FINANCE & REFUNDS */}
          {activeTab === 'finance' && (
            <div className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-medium text-[#F4EFE6]">Payments & Refund Ledger</h2>
                  <p className="text-xs text-[#A6A095]">
                    Refund approvals require Manager or Administrator role and log an immutable audit reason.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={exportFinanceCsv}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-[#F4EFE6] hover:bg-[#171C28]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV Reconciliation</span>
                </button>
              </div>

              {payments.length === 0 ? (
                <p className="text-xs text-[#A6A095] py-6">No payment provider events have been recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-[#A6A095]">
                        <th className="py-3 pr-4 font-medium">Provider Ref</th>
                        <th className="py-3 pr-4 font-medium">Type</th>
                        <th className="py-3 pr-4 font-medium">Status</th>
                        <th className="py-3 pr-4 font-medium text-right">Amount</th>
                        <th className="py-3 font-medium text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {payments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-3 pr-4 font-mono text-[#F4EFE6]">{p.providerRef}</td>
                          <td className="py-3 pr-4 capitalize text-[#A6A095]">{p.paymentType}</td>
                          <td className={`py-3 pr-4 font-semibold ${statusTextClass(p.status)}`}>
                            {formatStatusLabel(p.status)}
                          </td>
                          <td className="py-3 pr-4 font-mono tabular-nums text-right text-[#F4EFE6]">
                            {formatMoneyExact(p.amountCents)}
                          </td>
                          <td className="py-3 text-right">
                            {isManager && p.status === 'succeeded' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRefundTarget(p);
                                  setRefundAmountDollars((p.amountCents / 100).toFixed(2));
                                }}
                                className="text-xs text-rose-400 underline"
                              >
                                Process Refund
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* AUDIT, CONTENT & ROLES */}
          {activeTab === 'audit' && (
            <div className="space-y-6">
              <div className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-4">
                <h2 className="font-display text-2xl font-medium text-[#F4EFE6]">Gallery Content Manager</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {gallery.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-4 border border-white/10 bg-[#0E121A] rounded-lg p-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#F4EFE6] truncate">{item.title}</p>
                        <p className="text-[#A6A095] truncate">
                          {item.category} · {item.spaceName}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleToggleGallery(item)}
                        className={`px-3 py-1.5 rounded-md font-medium shrink-0 ${
                          item.published ? 'bg-emerald-500/15 text-emerald-300' : 'bg-[#171C28] text-[#A6A095]'
                        }`}
                      >
                        {item.published ? 'Published' : 'Hidden'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {role === 'admin' && staffUsers.length > 0 && (
                <div className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-4">
                  <h2 className="font-display text-2xl font-medium text-[#F4EFE6]">Staff Role Permissions</h2>
                  <div className="divide-y divide-white/10 text-xs">
                    {staffUsers.map((u) => (
                      <div key={u.id} className="py-3 flex items-center justify-between gap-4">
                        <div>
                          <p className="font-medium text-[#F4EFE6]">{u.email}</p>
                          <p className="text-[#A6A095]">{u.fullName}</p>
                        </div>
                        <select
                          aria-label={`Role for ${u.email}`}
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value)}
                          className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-1.5 text-xs text-[#F4EFE6]"
                        >
                          <option value="customer">Customer</option>
                          <option value="coordinator">Coordinator</option>
                          <option value="manager">Manager</option>
                          <option value="admin">Administrator</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-3">
                  <h2 className="font-display text-xl font-medium text-[#F4EFE6]">Immutable Audit Log</h2>
                  <div className="divide-y divide-white/10 text-xs max-h-96 overflow-y-auto">
                    {auditEvents.map((ev) => (
                      <div key={ev.id} className="py-2.5 space-y-0.5">
                        <div className="flex justify-between gap-2">
                          <span className="font-semibold text-[#F4EFE6]">{ev.action}</span>
                          <span className="font-mono text-[#D4B475]">{ev.entityId}</span>
                        </div>
                        <p className="text-[#A6A095]">
                          {ev.actorEmail} ({ev.actorRole}) · {new Date(ev.createdAt).toLocaleString()}
                        </p>
                        {ev.reason && <p className="text-[#A6A095] italic">{ev.reason}</p>}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-3">
                  <h2 className="font-display text-xl font-medium text-[#F4EFE6]">Transactional Outbox</h2>
                  <div className="divide-y divide-white/10 text-xs max-h-96 overflow-y-auto">
                    {outboxEvents.map((ob) => (
                      <div key={ob.id} className="py-2.5 space-y-0.5">
                        <p className="font-medium text-[#F4EFE6]">{ob.subject}</p>
                        <p className="text-[#A6A095]">
                          To: {ob.recipientEmail} · {ob.eventType} · {ob.status}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* DEDICATED AI OPERATIONS COPILOT TAB */}
          {activeTab === 'copilot' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-8">
                <EventChatbot
                  mode="staff"
                  variant="panel"
                  onDataMutated={loadAdminOverview}
                  userEmail={appUser?.email}
                  userRole={role}
                />
              </div>
              <div className="lg:col-span-4 space-y-4">
                <div className="bg-[#121620] border border-white/10 rounded-xl p-5 space-y-3 text-xs">
                  <h2 className="font-display text-xl font-medium text-[#F4EFE6]">Copilot Tool Capabilities</h2>
                  <ul className="space-y-2 text-[#A6A095]">
                    <li>
                      <strong className="text-[#F4EFE6]">Live Snapshot:</strong> Pulls settled revenue, balances, expiring 48h holds, and unverified vendor COIs.
                    </li>
                    <li>
                      <strong className="text-[#F4EFE6]">Pipeline Search:</strong> Queries inquiries, quotes, tours, and reservations by name, ref, or status.
                    </li>
                    <li>
                      <strong className="text-[#F4EFE6]">Conflict Engine:</strong> Checks buffered windows + Grand Ballroom shared-wing blocks across a 35-day horizon.
                    </li>
                    <li>
                      <strong className="text-[#F4EFE6]">Quote Simulator:</strong> Runs authoritative server pricing, taxes, service fees, and manager discounts.
                    </li>
                    <li>
                      <strong className="text-[#F4EFE6]">Workflow Execution:</strong> Updates inquiry triage status, assigns owners, and advances tour statuses with immutable audit logs.
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Slide-Over Copilot Drawer */}
      <EventChatbot
        mode="staff"
        variant="drawer"
        open={copilotDrawerOpen}
        onClose={() => setCopilotDrawerOpen(false)}
        onDataMutated={loadAdminOverview}
        userEmail={appUser?.email}
        userRole={role}
      />

      {/* Booking Detail Inspector Drawer */}
      {inspectedReservation && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect Reservation ${inspectedReservation.bookingRef}`}
          className="fixed inset-0 z-50 flex justify-end bg-[#07090D]/80"
        >
          <div className="w-full max-w-2xl h-full overflow-y-auto bg-[#121620] border-l border-white/15 p-6 sm:p-8 space-y-6">
            <div className="flex items-start justify-between border-b border-white/10 pb-4">
              <div>
                <p className="text-xs font-mono text-[#D4B475]">
                  {inspectedReservation.bookingRef} · {formatStatusLabel(inspectedReservation.status)}
                </p>
                <h3 className="font-display text-2xl font-medium text-[#F4EFE6] mt-0.5">
                  {inspectedReservation.customerName} — {inspectedReservation.eventType}
                </h3>
                <p className="text-xs text-[#A6A095] mt-1">
                  {spaceName(inspectedReservation.spaceSlug)} · {formatHumanDate(inspectedReservation.eventDate)} ·{' '}
                  {inspectedReservation.startTime}–{inspectedReservation.endTime} · {inspectedReservation.guestCount}{' '}
                  guests
                </p>
              </div>
              <button type="button" onClick={() => setInspectedResId(null)} aria-label="Close inspector">
                <X className="w-5 h-5 text-[#A6A095]" />
              </button>
            </div>

            {/* Manager Quick Lifecycle Controls */}
            {isManager && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-[#0E121A] p-3 text-xs">
                <span className="text-[#A6A095] mr-2 font-medium">Manager Actions:</span>
                {inspectedReservation.status === 'held' && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleExtendHold(inspectedReservation.id, 24)}
                      className="rounded border border-[#D4B475]/50 px-3 py-1.5 text-[#D4B475] hover:bg-[#171C28]"
                    >
                      Extend Hold +24h
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleTransitionReservationStatus(
                          inspectedReservation.id,
                          'confirmed',
                          'Manager manual confirmation override',
                        )
                      }
                      className="rounded bg-emerald-600 px-3 py-1.5 font-medium text-white"
                    >
                      Confirm Booking
                    </button>
                  </>
                )}
                {inspectedReservation.status === 'confirmed' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      handleTransitionReservationStatus(
                        inspectedReservation.id,
                        'completed',
                        'Post-event wrap-up completed',
                      )
                    }
                    className="rounded bg-[#D4B475] px-3 py-1.5 font-semibold text-[#0B0D12]"
                  >
                    Mark Completed
                  </button>
                )}
              </div>
            )}

            {/* Financial Snapshot */}
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="rounded-lg border border-white/10 bg-[#0E121A] p-3">
                <p className="text-[#A6A095]">Contract Total</p>
                <p className="font-mono text-base font-semibold text-[#F4EFE6] mt-0.5">
                  {formatMoneyExact(inspectedReservation.totalCents)}
                </p>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#0E121A] p-3">
                <p className="text-[#A6A095]">Deposits Paid</p>
                <p className="font-mono text-base font-semibold text-emerald-400 mt-0.5">
                  {formatMoneyExact(inspectedReservation.depositPaidCents)}
                </p>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#0E121A] p-3">
                <p className="text-[#A6A095]">Balance Due</p>
                <p className="font-mono text-base font-semibold text-[#D4B475] mt-0.5">
                  {formatMoneyExact(inspectedReservation.balanceDueCents)}
                </p>
              </div>
            </div>

            {/* Vendor COI Verification */}
            <div className="space-y-3">
              <h4 className="font-display text-lg font-medium text-[#F4EFE6]">Vendor Load-In & COI Sign-Off</h4>
              {(inspectedReservation.vendors ?? []).length === 0 ? (
                <p className="text-xs text-[#A6A095]">No external vendors registered on this event yet.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {(inspectedReservation.vendors ?? []).map((v) => (
                    <div
                      key={v.id}
                      className="rounded-lg border border-white/10 bg-[#0E121A] p-3 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-semibold text-[#F4EFE6]">
                          {v.company} · <span className="text-[#D4B475] font-normal">{v.role}</span>
                        </p>
                        <p className="text-[#A6A095] font-mono">
                          Arrival: {v.arrivalTime} {v.notes ? `· ${v.notes}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleToggleVendorCoi(inspectedReservation, v.id, !v.coiVerified)}
                        className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 font-medium shrink-0 ${
                          v.coiVerified
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                            : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                        }`}
                      >
                        {v.coiVerified ? <ShieldCheck className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
                        <span>{v.coiVerified ? 'COI Verified' : 'Verify COI'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Guest Dietary Matrix Summary */}
            {inspectedReservation.guestDetails && (
              <div className="rounded-lg border border-white/10 bg-[#0E121A] p-4 space-y-2 text-xs">
                <p className="font-semibold text-[#F4EFE6] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#D4B475]" />
                  <span>Guest RSVP & Kitchen Dietary Matrix</span>
                </p>
                <p className="text-[#A6A095] font-mono">
                  Confirmed: {inspectedReservation.guestDetails.confirmedRsvp}/{inspectedReservation.guestDetails.invitedCount} · Tables: {inspectedReservation.guestDetails.tablesPlanned}
                </p>
                <p className="text-[#E6E0D6]">
                  Std: {inspectedReservation.guestDetails.dietaryCounts.standard} · Veg:{' '}
                  {inspectedReservation.guestDetails.dietaryCounts.vegetarian} · Vegan:{' '}
                  {inspectedReservation.guestDetails.dietaryCounts.vegan} · GF:{' '}
                  {inspectedReservation.guestDetails.dietaryCounts.glutenFree} · Kosher/Halal:{' '}
                  {inspectedReservation.guestDetails.dietaryCounts.kosherHalal}
                </p>
                {inspectedReservation.guestDetails.dietaryCounts.allergyNotes && (
                  <p className="text-amber-300">
                    Allergy Alerts: {inspectedReservation.guestDetails.dietaryCounts.allergyNotes}
                  </p>
                )}
              </div>
            )}

            {/* Run-of-Show Cues */}
            <div className="space-y-2">
              <h4 className="font-display text-lg font-medium text-[#F4EFE6]">Run-of-Show Timeline</h4>
              {(inspectedReservation.runOfShow ?? []).length === 0 ? (
                <p className="text-xs text-[#A6A095]">No cues logged yet.</p>
              ) : (
                <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-[#0E121A] px-4 text-xs">
                  {(inspectedReservation.runOfShow ?? []).map((cue) => (
                    <div key={cue.id} className="py-2.5 flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <span className="font-mono font-semibold text-[#D4B475] shrink-0">{cue.time}</span>
                        <div>
                          <p className="font-medium text-[#F4EFE6]">{cue.title}</p>
                          <p className="text-[#A6A095]">
                            {cue.location} · Lead: {cue.lead}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-[#A6A095] shrink-0">{cue.durationMins}m</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Checklist Progress */}
            <div className="space-y-2">
              <h4 className="font-display text-lg font-medium text-[#F4EFE6]">Planning Milestones</h4>
              <div className="space-y-1.5 text-xs">
                {inspectedReservation.checklist.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-2 text-[#E6E0D6]">
                    <span className="flex items-center gap-2">
                      <CheckCircle2
                        className={`w-3.5 h-3.5 ${item.completed ? 'text-emerald-400' : 'text-[#6B665D]'}`}
                      />
                      <span className={item.completed ? 'line-through text-[#6B665D]' : ''}>{item.title}</span>
                    </span>
                    <span className="text-[#A6A095] font-mono">{item.dueLabel}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Issue Versioned Quote Modal */}
      {quoteInquiry && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07090D]/80 p-4"
        >
          <div className="bg-[#121620] border border-white/15 rounded-xl max-w-lg w-full p-6 sm:p-8 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs text-[#D4B475] font-medium">Server-Calculated Versioned Quote</p>
                <h3 className="font-display text-2xl font-medium text-[#F4EFE6]">
                  {quoteInquiry.contactName} ({quoteInquiry.referenceCode})
                </h3>
              </div>
              <button type="button" onClick={() => setQuoteInquiry(null)}>
                <X className="w-5 h-5 text-[#A6A095]" />
              </button>
            </div>

            <form onSubmit={handleIssueQuote} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[#F4EFE6] mb-1">Space</label>
                <select
                  value={qSpaceSlug}
                  onChange={(e) => setQSpaceSlug(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm text-[#F4EFE6]"
                >
                  {spaces.map((s) => (
                    <option key={s.slug} value={s.slug}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#F4EFE6] mb-1">Package Basis</label>
                <select
                  value={qPkgSlug}
                  onChange={(e) => setQPkgSlug(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm text-[#F4EFE6]"
                >
                  {packages.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#F4EFE6] mb-1">Quote Validity (Hours)</label>
                  <input
                    type="number"
                    min={12}
                    max={168}
                    value={qHoldHours}
                    onChange={(e) => setQHoldHours(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm font-mono text-[#F4EFE6]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#F4EFE6] mb-1">Manager Discount (USD)</label>
                  <input
                    type="number"
                    min={0}
                    disabled={!isManager}
                    value={qDiscountDollars}
                    onChange={(e) => setQDiscountDollars(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm font-mono text-[#F4EFE6] disabled:opacity-50"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-[#F4EFE6] mb-1">Booking Terms Snapshot</label>
                <textarea
                  rows={2}
                  value={qTerms}
                  onChange={(e) => setQTerms(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm text-[#F4EFE6]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#D4B475] px-4 py-2.5 text-sm font-semibold text-[#0B0D12]"
              >
                <Check className="w-4 h-4 inline mr-1.5" />
                Issue Versioned Quote
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Manual Desk Booking Modal */}
      {manualOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07090D]/80 p-4"
        >
          <div className="bg-[#121620] border border-white/15 rounded-xl max-w-lg w-full p-6 sm:p-8 space-y-4">
            <div className="flex items-start justify-between">
              <h3 className="font-display text-2xl font-medium text-[#F4EFE6]">Manual Phone / Desk Booking</h3>
              <button type="button" onClick={() => setManualOpen(false)}>
                <X className="w-5 h-5 text-[#A6A095]" />
              </button>
            </div>
            <form onSubmit={handleCreateManualBooking} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Customer Name"
                  value={mName}
                  onChange={(e) => setMName(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm text-[#F4EFE6]"
                />
                <input
                  type="email"
                  required
                  placeholder="Customer Email"
                  value={mEmail}
                  onChange={(e) => setMEmail(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm text-[#F4EFE6]"
                />
              </div>
              <select
                value={mSpace}
                onChange={(e) => setMSpace(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm text-[#F4EFE6]"
              >
                {spaces.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-3">
                <input
                  type="date"
                  required
                  value={mDate}
                  onChange={(e) => setMDate(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm font-mono text-[#F4EFE6]"
                />
                <input
                  type="time"
                  required
                  value={mStart}
                  onChange={(e) => setMStart(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm font-mono text-[#F4EFE6]"
                />
                <input
                  type="time"
                  required
                  value={mEnd}
                  onChange={(e) => setMEnd(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm font-mono text-[#F4EFE6]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  min={1}
                  max={600}
                  value={mGuests}
                  onChange={(e) => setMGuests(Number(e.target.value))}
                  className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm font-mono text-[#F4EFE6]"
                />
                <select
                  value={mMode}
                  onChange={(e) => setMMode(e.target.value as 'held' | 'confirmed')}
                  className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm text-[#F4EFE6]"
                >
                  <option value="held">Place 48h Hold</option>
                  {isManager && <option value="confirmed">Confirm Directly (Manager)</option>}
                </select>
              </div>
              <input
                type="text"
                value={mEventType}
                onChange={(e) => setMEventType(e.target.value)}
                placeholder="Event Type"
                className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm text-[#F4EFE6]"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#D4B475] px-4 py-2.5 text-sm font-semibold text-[#0B0D12]"
              >
                Create Booking (Runs Conflict Check)
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Blackout Modal */}
      {blackoutOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07090D]/80 p-4"
        >
          <div className="bg-[#121620] border border-white/15 rounded-xl max-w-md w-full p-6 sm:p-8 space-y-4">
            <div className="flex items-start justify-between">
              <h3 className="font-display text-2xl font-medium text-[#F4EFE6]">Add Maintenance Blackout</h3>
              <button type="button" onClick={() => setBlackoutOpen(false)}>
                <X className="w-5 h-5 text-[#A6A095]" />
              </button>
            </div>
            <form onSubmit={handleCreateBlackout} className="space-y-3 text-xs">
              <select
                value={bSpace}
                onChange={(e) => setBSpace(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm text-[#F4EFE6]"
              >
                {spaces.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="date"
                  required
                  value={bDate}
                  onChange={(e) => setBDate(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#0E121A] px-2.5 py-2 text-sm font-mono text-[#F4EFE6]"
                />
                <input
                  type="time"
                  required
                  value={bStart}
                  onChange={(e) => setBStart(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#0E121A] px-2.5 py-2 text-sm font-mono text-[#F4EFE6]"
                />
                <input
                  type="time"
                  required
                  value={bEnd}
                  onChange={(e) => setBEnd(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#0E121A] px-2.5 py-2 text-sm font-mono text-[#F4EFE6]"
                />
              </div>
              <input
                type="text"
                required
                placeholder="Reason (e.g., Floor refinishing, acoustic rigging)"
                value={bReason}
                onChange={(e) => setBReason(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm text-[#F4EFE6]"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#D4B475] px-4 py-2.5 text-sm font-semibold text-[#0B0D12]"
              >
                Save Blackout Allocation
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Refund Modal */}
      {refundTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07090D]/80 p-4"
        >
          <div className="bg-[#121620] border border-white/15 rounded-xl max-w-md w-full p-6 sm:p-8 space-y-4">
            <div className="flex items-start justify-between">
              <h3 className="font-display text-2xl font-medium text-[#F4EFE6]">Process Refund</h3>
              <button type="button" onClick={() => setRefundTarget(null)}>
                <X className="w-5 h-5 text-[#A6A095]" />
              </button>
            </div>
            <p className="text-xs text-[#A6A095]">
              Settled reference <span className="font-mono text-[#F4EFE6]">{refundTarget.providerRef}</span> · Max{' '}
              {formatMoneyExact(refundTarget.amountCents)}
            </p>
            <form onSubmit={handleProcessRefund} className="space-y-3 text-xs">
              <input
                type="number"
                step="0.01"
                required
                value={refundAmountDollars}
                onChange={(e) => setRefundAmountDollars(e.target.value)}
                placeholder="Refund amount USD"
                className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm font-mono text-[#F4EFE6]"
              />
              <textarea
                required
                rows={3}
                placeholder="Mandatory audit reason..."
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm text-[#F4EFE6]"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-medium text-white"
              >
                Approve & Record Refund
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
