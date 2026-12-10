import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileText,
  ListChecks,
  LogIn,
  Mail,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { authFetch, signInWithGoogle } from '../lib/firebase';
import { EventChatbot } from './EventChatbot';
import { FloorPlanPreview } from './FloorPlanPreview';
import type {
  AppUserRecord,
  ChangeRequestRecord,
  GuestRsvpSummary,
  InquiryRecord,
  OutboxEventRecord,
  PaymentRecord,
  QuoteRecord,
  ReservationRecord,
  RunOfShowItem,
  VendorRecord,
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

interface CustomerPortalProps {
  firebaseUser: User | null;
  appUser: AppUserRecord | null;
  spaces: VenueSpace[];
  initialLookupRef?: string;
  initialLookupEmail?: string;
  onGoExplore: () => void;
}

type PortalTab = 'bookings' | 'planning' | 'guests' | 'concierge';

const DEFAULT_GUEST_SUMMARY: GuestRsvpSummary = {
  invitedCount: 0,
  confirmedRsvp: 0,
  declinedRsvp: 0,
  tablesPlanned: 0,
  dietaryCounts: {
    standard: 0,
    vegetarian: 0,
    vegan: 0,
    glutenFree: 0,
    kosherHalal: 0,
    allergyNotes: '',
  },
};

const ROS_CATEGORIES: { id: RunOfShowItem['category']; label: string; badgeClass: string }[] = [
  { id: 'setup', label: 'Setup & Load-In', badgeClass: 'border-white/20 bg-white/5 text-[#E6E0D6]' },
  { id: 'guest', label: 'Guest Program', badgeClass: 'border-[#D4B475]/40 bg-[#D4B475]/10 text-[#D4B475]' },
  { id: 'catering', label: 'Culinary & Bar', badgeClass: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300' },
  { id: 'av', label: 'AV & Lighting', badgeClass: 'border-sky-500/35 bg-sky-500/10 text-sky-300' },
  { id: 'strike', label: 'Strike & Closeout', badgeClass: 'border-rose-500/35 bg-rose-500/10 text-rose-300' },
];

export function CustomerPortal({
  firebaseUser,
  appUser,
  spaces,
  initialLookupRef = '',
  initialLookupEmail = '',
  onGoExplore,
}: CustomerPortalProps) {
  const [activeTab, setActiveTab] = useState<PortalTab>('bookings');
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [quotes, setQuotes] = useState<QuoteRecord[]>([]);
  const [reservations, setReservations] = useState<ReservationRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [changeRequests, setChangeRequests] = useState<ChangeRequestRecord[]>([]);
  const [messages, setMessages] = useState<OutboxEventRecord[]>([]);

  const [selectedResId, setSelectedResId] = useState<number | null>(null);
  const [previewLayoutId, setPreviewLayoutId] = useState<string>('banquet');

  // New Run-of-Show Cue state
  const [rosTime, setRosTime] = useState('18:30');
  const [rosDuration, setRosDuration] = useState(45);
  const [rosTitle, setRosTitle] = useState('');
  const [rosLocation, setRosLocation] = useState('Main Hall');
  const [rosLead, setRosLead] = useState('Venue Captain');
  const [rosCategory, setRosCategory] = useState<RunOfShowItem['category']>('guest');

  // New Vendor state
  const [vndRole, setVndRole] = useState('Floral Designer');
  const [vndCompany, setVndCompany] = useState('');
  const [vndEmail, setVndEmail] = useState('');
  const [vndArrival, setVndArrival] = useState('14:00');
  const [vndNotes, setVndNotes] = useState('');

  // Guest RSVP & Dietary draft state synced to selected reservation
  const [guestDraft, setGuestDraft] = useState<GuestRsvpSummary>(DEFAULT_GUEST_SUMMARY);

  // Quick checklist add per reservation
  const [newTaskTitle, setNewTaskTitle] = useState<Record<number, string>>({});

  // Public lookup state
  const [lookupRef, setLookupRef] = useState(initialLookupRef || 'INQ-2026-1041');
  const [lookupEmail, setLookupEmail] = useState(initialLookupEmail || 'elena.rostova@example.com');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupData, setLookupData] = useState<{ inquiry: InquiryRecord; quotes: QuoteRecord[] } | null>(null);

  // Checkout / Change / Cancel / Receipt modals
  const [checkoutTarget, setCheckoutTarget] = useState<{
    reservation: ReservationRecord;
    paymentType: 'deposit' | 'balance';
  } | null>(null);
  const [checkoutProcessing, setCheckoutProcessing] = useState(false);
  const [simulateDecline, setSimulateDecline] = useState(false);

  const [changeTarget, setChangeTarget] = useState<ReservationRecord | null>(null);
  const [changeSpace, setChangeSpace] = useState('');
  const [changeDate, setChangeDate] = useState('');
  const [changeStart, setChangeStart] = useState('');
  const [changeEnd, setChangeEnd] = useState('');
  const [changeGuests, setChangeGuests] = useState(100);
  const [changeNotes, setChangeNotes] = useState('');

  const [cancelTarget, setCancelTarget] = useState<ReservationRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelAck, setCancelAck] = useState(false);

  const [receiptTarget, setReceiptTarget] = useState<ReservationRecord | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const spaceName = (slug: string) => spaces.find((s) => s.slug === slug)?.name ?? slug;

  const loadMyOverview = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/v1/me/overview');
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not load your event portal.');
      } else {
        const resList: ReservationRecord[] = data.reservations ?? [];
        setInquiries(data.inquiries ?? []);
        setQuotes(data.quotes ?? []);
        setReservations(resList);
        setPayments(data.payments ?? []);
        setChangeRequests(data.changeRequests ?? []);
        setMessages(data.messages ?? []);
        if (resList.length > 0) {
          setSelectedResId((prev) => {
            if (prev && resList.some((r) => r.id === prev)) return prev;
            const active = resList.find((r) => r.status === 'confirmed' || r.status === 'held');
            return active ? active.id : resList[0].id;
          });
        }
      }
    } catch {
      setError('Unable to reach server.');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    loadMyOverview();
  }, [loadMyOverview]);

  const selectedReservation = useMemo(() => {
    if (reservations.length === 0) return null;
    return reservations.find((r) => r.id === selectedResId) ?? reservations[0];
  }, [reservations, selectedResId]);

  useEffect(() => {
    if (!selectedReservation) return;
    setGuestDraft(selectedReservation.guestDetails ?? DEFAULT_GUEST_SUMMARY);
    setPreviewLayoutId(selectedReservation.layoutPreference || 'banquet');
  }, [selectedReservation]);

  const kpis = useMemo(() => {
    const activeReservations = reservations.filter((r) => r.status === 'confirmed' || r.status === 'held');
    const settledCents = reservations
      .filter((r) => r.status !== 'canceled')
      .reduce((acc, r) => acc + Math.max(0, r.totalCents - r.balanceDueCents), 0);
    const balanceCents = reservations
      .filter((r) => r.status === 'confirmed' || r.status === 'held')
      .reduce((acc, r) => acc + r.balanceDueCents, 0);

    const allTasks = reservations.flatMap((r) => r.checklist ?? []);
    const doneTasks = allTasks.filter((t) => t.completed).length;
    const checklistPct = allTasks.length > 0 ? Math.round((doneTasks / allTasks.length) * 100) : 0;

    const upcoming = activeReservations
      .filter((r) => new Date(`${r.eventDate}T12:00:00Z`).getTime() >= Date.now() - 86400000)
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate))[0];

    let countdownLabel = 'No upcoming date';
    if (upcoming) {
      const days = Math.max(
        0,
        Math.ceil((new Date(`${upcoming.eventDate}T12:00:00Z`).getTime() - Date.now()) / 86400000),
      );
      countdownLabel = days === 0 ? 'Today' : `${days} days away`;
    }

    return {
      activeCount: activeReservations.length,
      holdCount: reservations.filter((r) => r.status === 'held').length,
      settledCents,
      balanceCents,
      doneTasks,
      totalTasks: allTasks.length,
      checklistPct,
      countdownLabel,
      upcomingRef: upcoming?.bookingRef ?? null,
    };
  }, [reservations]);

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    setLookupLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ referenceCode: lookupRef, email: lookupEmail });
      const res = await fetch(`/api/v1/inquiries/lookup?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'No matching inquiry found.');
        setLookupData(null);
      } else {
        setLookupData(data);
      }
    } catch {
      setError('Network error during lookup.');
    } finally {
      setLookupLoading(false);
    }
  }

  async function handleAcceptQuote(quoteId: number) {
    setActionBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/v1/quotes/${quoteId}/accept`, {
        method: 'POST',
        body: JSON.stringify({ termsAccepted: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to accept quote.');
      } else {
        setNotice(
          `Quote accepted! A 48-hour hold (${data.reservation.bookingRef}) is now active—complete your deposit checkout to confirm.`,
        );
        await loadMyOverview();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quote acceptance failed.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleProcessCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (!checkoutTarget) return;
    setCheckoutProcessing(true);
    setError(null);
    setNotice(null);
    try {
      await new Promise((r) => setTimeout(r, 750));
      const res = await authFetch('/api/v1/payments/checkout', {
        method: 'POST',
        body: JSON.stringify({
          reservationId: checkoutTarget.reservation.id,
          paymentType: checkoutTarget.paymentType,
          idempotencyKey: `pay-${checkoutTarget.reservation.id}-${checkoutTarget.paymentType}-${Date.now()}`,
          simulateOutcome: simulateDecline ? 'failed' : 'succeeded',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Payment failed.');
      } else {
        setNotice(
          `Payment verified (${data.payment.providerRef}). Reservation ${data.reservation.bookingRef} is now Confirmed.`,
        );
        setCheckoutTarget(null);
        await loadMyOverview();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout error.');
    } finally {
      setCheckoutProcessing(false);
    }
  }

  async function handleToggleChecklist(reservationId: number, itemId: string, completed: boolean) {
    try {
      const res = await authFetch(`/api/v1/reservations/${reservationId}/checklist`, {
        method: 'PATCH',
        body: JSON.stringify({ itemId, completed }),
      });
      if (res.ok) {
        const data = await res.json();
        setReservations((prev) => prev.map((r) => (r.id === reservationId ? data.reservation : r)));
      }
    } catch {
      // ignore transient toggle error
    }
  }

  async function handleAddChecklistTask(reservationId: number) {
    const title = (newTaskTitle[reservationId] ?? '').trim();
    if (!title) return;
    setActionBusy(true);
    try {
      const res = await authFetch(`/api/v1/reservations/${reservationId}/planning`, {
        method: 'PATCH',
        body: JSON.stringify({ newChecklistTitle: title, newChecklistDue: 'Upcoming' }),
      });
      if (res.ok) {
        const data = await res.json();
        setReservations((prev) => prev.map((r) => (r.id === reservationId ? data.reservation : r)));
        setNewTaskTitle((prev) => ({ ...prev, [reservationId]: '' }));
      }
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSavePlanning(
    reservationId: number,
    payload: {
      runOfShow?: RunOfShowItem[];
      vendors?: VendorRecord[];
      guestDetails?: GuestRsvpSummary;
    },
    successMsg: string,
  ) {
    setActionBusy(true);
    setError(null);
    try {
      const res = await authFetch(`/api/v1/reservations/${reservationId}/planning`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not save planning updates.');
      } else {
        setReservations((prev) => prev.map((r) => (r.id === reservationId ? data.reservation : r)));
        setNotice(successMsg);
      }
    } catch {
      setError('Network error saving planning updates.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleAddRosCue(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedReservation || !rosTitle.trim()) return;
    const nextCue: RunOfShowItem = {
      id: `ros-${Date.now().toString(36)}`,
      time: rosTime,
      durationMins: rosDuration,
      title: rosTitle.trim(),
      location: rosLocation.trim() || 'Main Hall',
      lead: rosLead.trim() || 'Venue Captain',
      category: rosCategory,
    };
    const nextList = [...(selectedReservation.runOfShow ?? []), nextCue].sort((a, b) =>
      a.time.localeCompare(b.time),
    );
    await handleSavePlanning(selectedReservation.id, { runOfShow: nextList }, 'Run-of-Show timeline updated.');
    setRosTitle('');
  }

  async function handleRemoveRosCue(cueId: string) {
    if (!selectedReservation) return;
    const nextList = (selectedReservation.runOfShow ?? []).filter((c) => c.id !== cueId);
    await handleSavePlanning(selectedReservation.id, { runOfShow: nextList }, 'Cue removed from timeline.');
  }

  async function handleAddVendor(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedReservation || !vndCompany.trim()) return;
    const nextVendor: VendorRecord = {
      id: `vnd-${Date.now().toString(36)}`,
      role: vndRole.trim() || 'Vendor',
      company: vndCompany.trim(),
      contactEmail: vndEmail.trim(),
      arrivalTime: vndArrival,
      coiVerified: false,
      notes: vndNotes.trim(),
    };
    const nextVendors = [...(selectedReservation.vendors ?? []), nextVendor];
    await handleSavePlanning(
      selectedReservation.id,
      { vendors: nextVendors },
      'Vendor added to load-in roster (pending Coordinator COI review).',
    );
    setVndCompany('');
    setVndEmail('');
    setVndNotes('');
  }

  async function handleRemoveVendor(vendorId: string) {
    if (!selectedReservation) return;
    const nextVendors = (selectedReservation.vendors ?? []).filter((v) => v.id !== vendorId);
    await handleSavePlanning(selectedReservation.id, { vendors: nextVendors }, 'Vendor removed from roster.');
  }

  async function handleSaveGuestSummary(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedReservation) return;
    await handleSavePlanning(
      selectedReservation.id,
      { guestDetails: guestDraft },
      'Guest RSVP & dietary matrix saved for culinary team.',
    );
  }

  async function handleDownloadIcs(reservation: ReservationRecord) {
    try {
      const res = await authFetch(`/api/v1/reservations/${reservation.id}/ics`);
      if (!res.ok) return;
      const text = await res.text();
      const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${reservation.bookingRef}.ics`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      setError('Unable to export calendar file.');
    }
  }

  async function handleSubmitChangeRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!changeTarget) return;
    setActionBusy(true);
    setError(null);
    try {
      const res = await authFetch(`/api/v1/reservations/${changeTarget.id}/change-requests`, {
        method: 'POST',
        body: JSON.stringify({
          proposedSpaceSlug: changeSpace,
          proposedDate: changeDate,
          proposedStartTime: changeStart,
          proposedEndTime: changeEnd,
          proposedGuestCount: changeGuests,
          notes: changeNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not submit change request.');
      } else {
        setNotice('Change request submitted. Your existing reservation stays intact until staff approves.');
        setChangeTarget(null);
        await loadMyOverview();
      }
    } catch {
      setError('Network error submitting change request.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSubmitCancellation(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelTarget) return;
    setActionBusy(true);
    setError(null);
    try {
      const res = await authFetch(`/api/v1/reservations/${cancelTarget.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason, policyAcknowledged: cancelAck }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not cancel reservation.');
      } else {
        setNotice(
          `Cancellation recorded for ${cancelTarget.bookingRef}. Refund status: ${formatStatusLabel(data.reservation.refundStatus)}.`,
        );
        setCancelTarget(null);
        setCancelReason('');
        setCancelAck(false);
        await loadMyOverview();
      }
    } catch {
      setError('Network error while logging cancellation.');
    } finally {
      setActionBusy(false);
    }
  }

  const selectedSpaceObj = useMemo(() => {
    if (!selectedReservation) return null;
    return spaces.find((s) => s.slug === selectedReservation.spaceSlug) ?? spaces[0] ?? null;
  }, [selectedReservation, spaces]);

  const selectedLayoutObj = useMemo(() => {
    if (!selectedSpaceObj) return null;
    return (
      selectedSpaceObj.layouts.find((l) => l.id === previewLayoutId) ??
      selectedSpaceObj.layouts[0] ??
      null
    );
  }, [selectedSpaceObj, previewLayoutId]);

  const dietaryTotal =
    guestDraft.dietaryCounts.standard +
    guestDraft.dietaryCounts.vegetarian +
    guestDraft.dietaryCounts.vegan +
    guestDraft.dietaryCounts.glutenFree +
    guestDraft.dietaryCounts.kosherHalal;

  return (
    <div className="mx-auto max-w-7xl px-6 py-10 space-y-8">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="text-xs font-medium text-[#D4B475]">Customer Self-Service Workspace</p>
          <h1 className="font-display text-3xl sm:text-4xl font-medium text-[#F4EFE6] mt-1">
            My Event & Planning Studio
          </h1>
          <p className="text-sm text-[#A6A095] mt-1">
            Manage quotes, timed holds, payment milestones, Run-of-Show timelines, vendor load-in, and dietary rosters.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {firebaseUser ? (
            <>
              <button
                type="button"
                onClick={() => setChatDrawerOpen(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#D4B475] px-4 py-2 text-xs font-semibold text-[#0B0D12] hover:bg-[#E2C68D]"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>AI Event Concierge</span>
              </button>
              <button
                type="button"
                onClick={loadMyOverview}
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#121620] px-4 py-2 text-xs font-medium text-[#F4EFE6] hover:bg-[#171C28]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => signInWithGoogle()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D4B475] px-5 py-2.5 text-sm font-semibold text-[#0B0D12] hover:bg-[#E2C68D]"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In with Google</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-5 py-3.5 text-sm text-rose-300 flex items-center justify-between gap-4"
        >
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-5 py-3.5 text-sm text-emerald-300 flex items-center justify-between gap-4"
        >
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Signed-out view */}
      {!firebaseUser && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-6 bg-[#121620] border border-white/10 rounded-xl p-6 sm:p-8 space-y-5">
            <h2 className="font-display text-2xl font-medium text-[#F4EFE6]">
              Sign in for full event planning & AI Concierge
            </h2>
            <p className="text-sm text-[#A6A095] leading-relaxed">
              Sign in with the Google account matching your inquiry or reservation email to accept versioned quotes, pay deposits or balances, edit your minute-by-minute Run-of-Show, manage vendor COIs, and chat with the EventHall Private Concierge.
            </p>
            <button
              type="button"
              onClick={() => signInWithGoogle()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D4B475] px-6 py-3 text-sm font-semibold text-[#0B0D12] hover:bg-[#E2C68D]"
            >
              <LogIn className="w-4 h-4" />
              <span>Continue with Google</span>
            </button>
          </div>

          <div className="lg:col-span-6 bg-[#121620] border border-white/10 rounded-xl p-6 sm:p-8 space-y-5">
            <div>
              <h2 className="font-display text-2xl font-medium text-[#F4EFE6]">
                Quick Request & Quote Lookup
              </h2>
              <p className="text-xs text-[#A6A095] mt-1">
                Verify an inquiry using your reference code and email (e.g.,{' '}
                <span className="font-mono text-[#F4EFE6]">INQ-2026-1041</span> and{' '}
                <span className="font-mono text-[#F4EFE6]">elena.rostova@example.com</span>).
              </p>
            </div>

            <form onSubmit={handleLookup} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={lookupRef}
                  onChange={(e) => setLookupRef(e.target.value)}
                  placeholder="INQ-2026-1041"
                  aria-label="Inquiry reference code"
                  className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2.5 text-sm font-mono text-[#F4EFE6]"
                />
                <input
                  type="email"
                  required
                  value={lookupEmail}
                  onChange={(e) => setLookupEmail(e.target.value)}
                  placeholder="your@email.com"
                  aria-label="Matching email address"
                  className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2.5 text-sm text-[#F4EFE6]"
                />
              </div>
              <button
                type="submit"
                disabled={lookupLoading}
                className="inline-flex items-center gap-2 rounded-lg border border-[#D4B475]/50 bg-[#171C28] px-4 py-2.5 text-xs font-semibold text-[#D4B475] hover:bg-[#1E2536]"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{lookupLoading ? 'Checking...' : 'Look Up Request'}</span>
              </button>
            </form>

            {lookupData && (
              <div className="border-t border-white/10 pt-4 space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-[#F4EFE6]">
                    {lookupData.inquiry.referenceCode}
                  </span>
                  <span className={`text-xs font-semibold ${statusTextClass(lookupData.inquiry.status)}`}>
                    {formatStatusLabel(lookupData.inquiry.status)}
                  </span>
                </div>
                <p className="text-xs text-[#A6A095]">
                  {spaceName(lookupData.inquiry.spaceSlug)} · {formatHumanDate(lookupData.inquiry.eventDate)} ·{' '}
                  {lookupData.inquiry.guestCount} guests
                </p>
                {lookupData.quotes.map((q) => (
                  <div
                    key={q.id}
                    className="rounded-lg bg-[#0E121A] border border-white/10 p-3 text-xs space-y-1"
                  >
                    <div className="flex justify-between font-medium text-[#F4EFE6]">
                      <span>
                        {q.quoteNumber} (v{q.version})
                      </span>
                      <span className="font-mono tabular-nums">{formatMoneyExact(q.totalCents)}</span>
                    </div>
                    <p className={statusTextClass(q.status)}>
                      Status: {formatStatusLabel(q.status)} · Deposit: {formatMoneyExact(q.depositRequiredCents)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Authenticated Client Workspace */}
      {firebaseUser && (
        <div className="space-y-8">
          {/* Account & KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#121620] border border-white/10 rounded-xl p-4 sm:p-5">
              <p className="text-xs text-[#A6A095]">Active Bookings & Holds</p>
              <p className="font-mono text-2xl font-semibold text-[#F4EFE6] tabular-nums mt-1">
                {kpis.activeCount}
              </p>
              <p className="text-[11px] text-[#D4B475] mt-1">
                {kpis.holdCount > 0 ? `${kpis.holdCount} timed hold active` : `${reservations.length} total records`}
              </p>
            </div>

            <div className="bg-[#121620] border border-white/10 rounded-xl p-4 sm:p-5">
              <p className="text-xs text-[#A6A095]">Payments Settled / Open</p>
              <p className="font-mono text-2xl font-semibold text-emerald-400 tabular-nums mt-1">
                {formatMoney(kpis.settledCents)}
              </p>
              <p className="text-[11px] text-[#A6A095] font-mono tabular-nums mt-1">
                Balance due: {formatMoneyExact(kpis.balanceCents)}
              </p>
            </div>

            <div className="bg-[#121620] border border-white/10 rounded-xl p-4 sm:p-5">
              <p className="text-xs text-[#A6A095]">Planning Checklist</p>
              <p className="font-mono text-2xl font-semibold text-[#D4B475] tabular-nums mt-1">
                {kpis.checklistPct}%
              </p>
              <p className="text-[11px] text-[#A6A095] tabular-nums mt-1">
                {kpis.doneTasks} of {kpis.totalTasks} milestones complete
              </p>
            </div>

            <div className="bg-[#121620] border border-white/10 rounded-xl p-4 sm:p-5">
              <p className="text-xs text-[#A6A095]">Next Event Countdown</p>
              <p className="font-mono text-2xl font-semibold text-[#F4EFE6] tabular-nums mt-1">
                {kpis.countdownLabel}
              </p>
              <p className="text-[11px] text-[#A6A095] font-mono mt-1">
                {kpis.upcomingRef ?? appUser?.email ?? firebaseUser.email}
              </p>
            </div>
          </div>

          {/* Workspace Navigation Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-3">
            <div className="flex flex-wrap gap-1.5 bg-[#121620] border border-white/10 rounded-xl p-1">
              {(
                [
                  { id: 'bookings', label: 'Bookings & Quotes', icon: FileText },
                  { id: 'planning', label: 'Run-of-Show & Floor Plan', icon: Clock },
                  { id: 'guests', label: 'Vendors & Guest Roster', icon: Users },
                  { id: 'concierge', label: 'AI Concierge & Notices', icon: Sparkles },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-[#D4B475] text-[#0B0D12] font-semibold'
                        : 'text-[#A6A095] hover:bg-[#171C28] hover:text-[#F4EFE6]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {reservations.length > 0 && (activeTab === 'planning' || activeTab === 'guests') && (
              <div className="flex items-center gap-2">
                <label htmlFor="portal-res-select" className="text-xs text-[#A6A095]">
                  Active Event:
                </label>
                <select
                  id="portal-res-select"
                  value={selectedReservation?.id ?? ''}
                  onChange={(e) => setSelectedResId(Number(e.target.value))}
                  className="rounded-lg border border-white/15 bg-[#121620] px-3 py-2 text-xs font-medium text-[#F4EFE6]"
                >
                  {reservations.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.bookingRef} · {r.eventType} ({r.eventDate})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {loading ? (
            <div className="space-y-4">
              <div className="h-36 rounded-xl bg-[#121620] animate-pulse" />
              <div className="h-36 rounded-xl bg-[#121620] animate-pulse" />
            </div>
          ) : reservations.length === 0 && quotes.length === 0 && inquiries.length === 0 && activeTab !== 'concierge' ? (
            <div className="rounded-xl border border-white/10 bg-[#121620] p-12 text-center space-y-4">
              <h2 className="font-display text-3xl text-[#F4EFE6]">No events on your account yet</h2>
              <p className="text-sm text-[#A6A095] max-w-md mx-auto">
                Explore our architectural halls and submit an availability inquiry using your signed-in email ({firebaseUser.email}) to track quotes and bookings here, or ask the AI Event Concierge for instant estimates.
              </p>
              <div className="flex justify-center gap-3">
                <button
                  type="button"
                  onClick={onGoExplore}
                  className="rounded-lg bg-[#D4B475] px-6 py-2.5 text-sm font-semibold text-[#0B0D12]"
                >
                  Explore Venue Spaces
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('concierge')}
                  className="rounded-lg border border-white/15 px-5 py-2.5 text-sm font-medium text-[#F4EFE6] hover:bg-[#171C28]"
                >
                  Open AI Concierge
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* TAB 1: BOOKINGS & QUOTES */}
              {activeTab === 'bookings' && (
                <div className="space-y-10">
                  {reservations.length > 0 && (
                    <section className="space-y-5">
                      <h2 className="font-display text-2xl font-medium text-[#F4EFE6]">
                        Reservations & Timed Holds
                      </h2>
                      <div className="space-y-6">
                        {reservations.map((res) => {
                          const resPayments = payments.filter((p) => p.reservationId === res.id);
                          const resChanges = changeRequests.filter((c) => c.reservationId === res.id);
                          const settledTotal = Math.max(0, res.totalCents - res.balanceDueCents);
                          const paidPct =
                            res.totalCents > 0 ? Math.min(100, Math.round((settledTotal / res.totalCents) * 100)) : 0;

                          return (
                            <div
                              key={res.id}
                              className="bg-[#121620] border border-white/10 rounded-xl p-6 sm:p-8 space-y-6"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
                                <div>
                                  <p className="text-xs font-mono text-[#A6A095]">
                                    {res.bookingRef} ·{' '}
                                    <span className={`font-semibold ${statusTextClass(res.status)}`}>
                                      {formatStatusLabel(res.status)}
                                    </span>
                                    {res.refundStatus !== 'none' && (
                                      <span> · Refund: {formatStatusLabel(res.refundStatus)}</span>
                                    )}
                                  </p>
                                  <h3 className="font-display text-2xl font-medium text-[#F4EFE6] mt-1">
                                    {res.eventType} — {spaceName(res.spaceSlug)}
                                  </h3>
                                  <p className="text-sm text-[#A6A095] mt-1 tabular-nums">
                                    {formatHumanDate(res.eventDate)} · {res.startTime}–{res.endTime} ({res.venueTimezone}) ·{' '}
                                    {res.guestCount} guests
                                  </p>
                                </div>

                                <div className="text-right space-y-1.5 min-w-[210px]">
                                  <p className="font-mono text-xl font-semibold text-[#F4EFE6] tabular-nums">
                                    {formatMoneyExact(res.totalCents)}
                                  </p>
                                  <p className="text-xs text-[#A6A095] font-mono tabular-nums">
                                    Settled: {formatMoneyExact(settledTotal)} · Due: {formatMoneyExact(res.balanceDueCents)}
                                  </p>
                                  <div className="h-1.5 w-full rounded bg-[#0E121A] overflow-hidden border border-white/5">
                                    <div
                                      className="h-full bg-[#D4B475] transition-all"
                                      style={{ width: `${paidPct}%` }}
                                    />
                                  </div>
                                  {res.status === 'held' && res.holdExpiresAt && (
                                    <p className="text-xs font-medium text-amber-400 inline-flex items-center gap-1 justify-end">
                                      <Clock className="w-3.5 h-3.5" />
                                      <span>{formatTimeRemaining(res.holdExpiresAt)}</span>
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2.5">
                                {(res.status === 'held' || res.status === 'awaiting_payment') &&
                                  res.depositPaidCents < res.depositDueCents && (
                                    <button
                                      type="button"
                                      onClick={() => setCheckoutTarget({ reservation: res, paymentType: 'deposit' })}
                                      className="inline-flex items-center gap-2 rounded-lg bg-[#D4B475] px-5 py-2.5 text-xs font-semibold text-[#0B0D12] hover:bg-[#E2C68D]"
                                    >
                                      <CreditCard className="w-4 h-4" />
                                      <span>Pay Deposit ({formatMoneyExact(res.depositDueCents - res.depositPaidCents)})</span>
                                    </button>
                                  )}

                                {res.status === 'confirmed' && res.balanceDueCents > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setCheckoutTarget({ reservation: res, paymentType: 'balance' })}
                                    className="inline-flex items-center gap-2 rounded-lg bg-[#D4B475] px-5 py-2.5 text-xs font-semibold text-[#0B0D12] hover:bg-[#E2C68D]"
                                  >
                                    <CreditCard className="w-4 h-4" />
                                    <span>Pay Remaining Balance ({formatMoneyExact(res.balanceDueCents)})</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedResId(res.id);
                                    setActiveTab('planning');
                                  }}
                                  className="inline-flex items-center gap-2 rounded-lg border border-[#D4B475]/40 bg-[#0E121A] px-4 py-2.5 text-xs font-medium text-[#D4B475] hover:bg-[#171C28]"
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  <span>Run-of-Show ({res.runOfShow?.length ?? 0} cues)</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedResId(res.id);
                                    setActiveTab('guests');
                                  }}
                                  className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2.5 text-xs font-medium text-[#F4EFE6] hover:bg-[#171C28]"
                                >
                                  <Users className="w-3.5 h-3.5" />
                                  <span>Vendors & RSVPs</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleDownloadIcs(res)}
                                  className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2.5 text-xs font-medium text-[#F4EFE6] hover:bg-[#171C28]"
                                >
                                  <Calendar className="w-3.5 h-3.5" />
                                  <span>.ICS</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setReceiptTarget(res)}
                                  className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2.5 text-xs font-medium text-[#F4EFE6] hover:bg-[#171C28]"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  <span>Documents</span>
                                </button>

                                {res.status !== 'canceled' && res.status !== 'expired' && res.status !== 'completed' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setChangeTarget(res);
                                        setChangeSpace(res.spaceSlug);
                                        setChangeDate(res.eventDate);
                                        setChangeStart(res.startTime);
                                        setChangeEnd(res.endTime);
                                        setChangeGuests(res.guestCount);
                                      }}
                                      className="rounded-lg border border-white/15 px-4 py-2.5 text-xs font-medium text-[#F4EFE6] hover:bg-[#171C28]"
                                    >
                                      Request Change
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setCancelTarget(res)}
                                      className="rounded-lg border border-rose-500/35 px-4 py-2.5 text-xs font-medium text-rose-400 hover:bg-rose-500/10"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                )}
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                                <div className="rounded-lg bg-[#0E121A] border border-white/10 p-4 space-y-3">
                                  <div className="flex items-center justify-between">
                                    <p className="text-xs font-semibold text-[#F4EFE6] flex items-center gap-1.5">
                                      <ListChecks className="w-3.5 h-3.5 text-[#D4B475]" />
                                      <span>Event Planning Checklist</span>
                                    </p>
                                    <span className="text-[11px] font-mono text-[#A6A095] tabular-nums">
                                      {res.checklist.filter((c) => c.completed).length}/{res.checklist.length}
                                    </span>
                                  </div>
                                  <div className="space-y-2">
                                    {res.checklist.map((item) => (
                                      <label
                                        key={item.id}
                                        className="flex items-start justify-between gap-3 text-xs cursor-pointer"
                                      >
                                        <span className="flex items-start gap-2">
                                          <input
                                            type="checkbox"
                                            checked={item.completed}
                                            onChange={(e) => handleToggleChecklist(res.id, item.id, e.target.checked)}
                                            className="mt-0.5 accent-[#D4B475]"
                                          />
                                          <span className={item.completed ? 'line-through text-[#6B665D]' : 'text-[#F4EFE6]'}>
                                            {item.title}
                                          </span>
                                        </span>
                                        <span className="text-[11px] text-[#A6A095] shrink-0">{item.dueLabel}</span>
                                      </label>
                                    ))}
                                  </div>
                                  <div className="pt-2 border-t border-white/10 flex gap-2">
                                    <input
                                      type="text"
                                      placeholder="Add personal planning task..."
                                      value={newTaskTitle[res.id] ?? ''}
                                      onChange={(e) =>
                                        setNewTaskTitle((prev) => ({ ...prev, [res.id]: e.target.value }))
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          handleAddChecklistTask(res.id);
                                        }
                                      }}
                                      className="flex-1 rounded border border-white/15 bg-[#121620] px-2.5 py-1.5 text-xs text-[#F4EFE6] placeholder:text-[#6B665D]"
                                    />
                                    <button
                                      type="button"
                                      disabled={actionBusy}
                                      onClick={() => handleAddChecklistTask(res.id)}
                                      className="rounded border border-white/15 px-3 py-1.5 text-xs font-medium text-[#D4B475] hover:bg-[#171C28]"
                                    >
                                      Add
                                    </button>
                                  </div>
                                </div>

                                <div className="rounded-lg bg-[#0E121A] border border-white/10 p-4 space-y-2.5 text-xs">
                                  <p className="text-xs font-semibold text-[#F4EFE6]">Payments & Change History</p>
                                  {resPayments.length === 0 && resChanges.length === 0 && (
                                    <p className="text-[#A6A095]">No payment transactions or change requests recorded yet.</p>
                                  )}
                                  {resPayments.map((p) => (
                                    <div key={p.id} className="flex justify-between gap-2">
                                      <span className="font-mono text-[#F4EFE6]">
                                        {p.providerRef} ({p.paymentType})
                                      </span>
                                      <span className={`font-medium ${statusTextClass(p.status)}`}>
                                        {formatMoneyExact(p.amountCents)} · {formatStatusLabel(p.status)}
                                      </span>
                                    </div>
                                  ))}
                                  {resChanges.map((cr) => (
                                    <div key={cr.id} className="pt-1 border-t border-white/10 flex justify-between gap-2">
                                      <span className="text-[#A6A095]">
                                        Change to {spaceName(cr.proposedSpaceSlug)} ({formatHumanDate(cr.proposedDate)})
                                      </span>
                                      <span className={`font-medium ${statusTextClass(cr.status)}`}>
                                        {formatStatusLabel(cr.status)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {quotes.length > 0 && (
                    <section className="space-y-4">
                      <h2 className="font-display text-2xl font-medium text-[#F4EFE6]">Versioned Quotes</h2>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {quotes.map((q) => (
                          <div key={q.id} className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-4">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <p className="text-xs font-mono text-[#A6A095]">
                                  {q.quoteNumber} · v{q.version} ·{' '}
                                  <span className={`font-semibold ${statusTextClass(q.status)}`}>
                                    {formatStatusLabel(q.status)}
                                  </span>
                                </p>
                                <h3 className="font-display text-xl font-medium text-[#F4EFE6] mt-1">
                                  {spaceName(q.spaceSlug)} · {formatHumanDate(q.eventDate)}
                                </h3>
                              </div>
                              <p className="font-mono text-lg font-semibold text-[#F4EFE6] tabular-nums">
                                {formatMoneyExact(q.totalCents)}
                              </p>
                            </div>

                            <div className="space-y-1.5 text-xs border-t border-white/10 pt-3">
                              {q.lineItems.map((li) => (
                                <div key={li.label} className="flex justify-between text-[#A6A095]">
                                  <span>{li.label}</span>
                                  <span className="font-mono tabular-nums">{formatMoneyExact(li.totalCents)}</span>
                                </div>
                              ))}
                              {q.discountCents > 0 && (
                                <div className="flex justify-between text-emerald-400">
                                  <span>Manager Courtesy Adjustment</span>
                                  <span className="font-mono tabular-nums">-{formatMoneyExact(q.discountCents)}</span>
                                </div>
                              )}
                              <div className="flex justify-between text-[#A6A095] pt-1 border-t border-white/5">
                                <span>Service Fee + Tax</span>
                                <span className="font-mono tabular-nums">
                                  {formatMoneyExact(q.serviceFeeCents + q.taxCents)}
                                </span>
                              </div>
                              <div className="flex justify-between font-semibold text-[#F4EFE6]">
                                <span>Deposit Due Upon Acceptance</span>
                                <span className="font-mono tabular-nums">{formatMoneyExact(q.depositRequiredCents)}</span>
                              </div>
                            </div>

                            <p className="text-[11px] text-[#A6A095] leading-relaxed">{q.termsSnapshot}</p>

                            {q.status === 'sent' && (
                              <div className="flex items-center justify-between pt-2">
                                <span className="text-xs text-amber-400">{formatTimeRemaining(q.expiresAt)}</span>
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => handleAcceptQuote(q.id)}
                                  className="inline-flex items-center gap-2 rounded-lg bg-[#D4B475] px-4 py-2 text-xs font-semibold text-[#0B0D12] hover:bg-[#E2C68D]"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Accept Quote & Place Hold</span>
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {inquiries.length > 0 && (
                    <section className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-4">
                      <h2 className="font-display text-2xl font-medium text-[#F4EFE6]">Submitted Inquiries</h2>
                      <div className="divide-y divide-white/10">
                        {inquiries.map((inq) => (
                          <div key={inq.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                            <div>
                              <p className="font-mono font-semibold text-[#F4EFE6]">{inq.referenceCode}</p>
                              <p className="text-[#A6A095]">
                                {spaceName(inq.spaceSlug)} · {formatHumanDate(inq.eventDate)} · {inq.guestCount} guests ·{' '}
                                {inq.eventType}
                              </p>
                            </div>
                            <span className={`font-semibold ${statusTextClass(inq.status)}`}>
                              {formatStatusLabel(inq.status)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              )}

              {/* TAB 2: RUN-OF-SHOW & FLOOR PLAN */}
              {activeTab === 'planning' && (
                selectedReservation ? (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                    <div className="lg:col-span-7 bg-[#121620] border border-white/10 rounded-xl p-6 space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                        <div>
                          <p className="text-xs font-mono text-[#D4B475]">{selectedReservation.bookingRef}</p>
                          <h2 className="font-display text-2xl font-medium text-[#F4EFE6]">
                            Minute-by-Minute Run-of-Show
                          </h2>
                        </div>
                        <button
                          type="button"
                          onClick={() => setChatDrawerOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4B475]/40 bg-[#0E121A] px-3 py-1.5 text-xs font-medium text-[#D4B475] hover:bg-[#171C28]"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Ask AI to Draft Cues</span>
                        </button>
                      </div>

                      {/* Cue Timeline */}
                      <div className="space-y-3">
                        {(selectedReservation.runOfShow ?? []).length === 0 ? (
                          <p className="text-xs text-[#A6A095] py-4">
                            No cues scheduled yet. Add your arrival, doors-open, dinner, or AV cues below—or ask the AI Concierge to build your evening schedule.
                          </p>
                        ) : (
                          (selectedReservation.runOfShow ?? []).map((cue) => {
                            const meta =
                              ROS_CATEGORIES.find((c) => c.id === cue.category) ?? ROS_CATEGORIES[1];
                            return (
                              <div
                                key={cue.id}
                                className="flex items-start justify-between gap-4 rounded-lg border border-white/10 bg-[#0E121A] p-4"
                              >
                                <div className="flex items-start gap-4 min-w-0">
                                  <div className="text-center shrink-0 min-w-[54px]">
                                    <p className="font-mono text-sm font-semibold text-[#D4B475] tabular-nums">
                                      {cue.time}
                                    </p>
                                    <p className="text-[11px] font-mono text-[#A6A095] tabular-nums">
                                      {cue.durationMins}m
                                    </p>
                                  </div>
                                  <div className="space-y-1 min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span
                                        className={`inline-block rounded border px-2 py-0.5 text-[10px] font-medium ${meta.badgeClass}`}
                                      >
                                        {meta.label}
                                      </span>
                                      <p className="text-sm font-medium text-[#F4EFE6]">{cue.title}</p>
                                    </div>
                                    <p className="text-xs text-[#A6A095]">
                                      Location: <span className="text-[#E6E0D6]">{cue.location}</span> · Lead:{' '}
                                      <span className="text-[#E6E0D6]">{cue.lead}</span>
                                    </p>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveRosCue(cue.id)}
                                  aria-label={`Remove cue ${cue.title}`}
                                  className="text-[#A6A095] hover:text-rose-400 p-1 shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>

                      {/* Add Cue Form */}
                      <form
                        onSubmit={handleAddRosCue}
                        className="border-t border-white/10 pt-5 space-y-3 text-xs"
                      >
                        <p className="font-semibold text-[#F4EFE6]">Add Timeline Cue</p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div>
                            <label className="block text-[#A6A095] mb-1">Start Time</label>
                            <input
                              type="time"
                              required
                              value={rosTime}
                              onChange={(e) => setRosTime(e.target.value)}
                              className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-2.5 py-2 font-mono text-[#F4EFE6]"
                            />
                          </div>
                          <div>
                            <label className="block text-[#A6A095] mb-1">Duration (min)</label>
                            <input
                              type="number"
                              min={5}
                              max={360}
                              value={rosDuration}
                              onChange={(e) => setRosDuration(Number(e.target.value))}
                              className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-2.5 py-2 font-mono text-[#F4EFE6]"
                            />
                          </div>
                          <div className="col-span-2">
                            <label className="block text-[#A6A095] mb-1">Category</label>
                            <select
                              value={rosCategory}
                              onChange={(e) => setRosCategory(e.target.value as RunOfShowItem['category'])}
                              className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-2.5 py-2 text-[#F4EFE6]"
                            >
                              {ROS_CATEGORIES.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <input
                            type="text"
                            required
                            placeholder="Cue Title (e.g., Champagne Welcome Toast)"
                            value={rosTitle}
                            onChange={(e) => setRosTitle(e.target.value)}
                            className="sm:col-span-2 rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-[#F4EFE6] placeholder:text-[#6B665D]"
                          />
                          <input
                            type="text"
                            placeholder="Location (e.g., East Hall)"
                            value={rosLocation}
                            onChange={(e) => setRosLocation(e.target.value)}
                            className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-[#F4EFE6] placeholder:text-[#6B665D]"
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <input
                            type="text"
                            placeholder="Lead Contact / Captain"
                            value={rosLead}
                            onChange={(e) => setRosLead(e.target.value)}
                            className="flex-1 min-w-[200px] rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-[#F4EFE6] placeholder:text-[#6B665D]"
                          />
                          <button
                            type="submit"
                            disabled={actionBusy}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4B475] px-4 py-2 font-semibold text-[#0B0D12] hover:bg-[#E2C68D]"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add to Run-of-Show</span>
                          </button>
                        </div>
                      </form>
                    </div>

                    {/* Right Column: Interactive Layout & Floor Plan */}
                    <div className="lg:col-span-5 space-y-5">
                      {selectedSpaceObj && selectedLayoutObj && (
                        <div className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-4">
                          <div>
                            <p className="text-xs text-[#D4B475] font-medium">Spatial Configuration</p>
                            <h3 className="font-display text-xl font-medium text-[#F4EFE6]">
                              Floor Plan & Buffer Reference
                            </h3>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {selectedSpaceObj.layouts.map((l) => (
                              <button
                                key={l.id}
                                type="button"
                                onClick={() => setPreviewLayoutId(l.id)}
                                className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                                  previewLayoutId === l.id
                                    ? 'bg-[#D4B475] border-[#D4B475] text-[#0B0D12] font-semibold'
                                    : 'border-white/15 bg-[#0E121A] text-[#A6A095] hover:text-[#F4EFE6]'
                                }`}
                              >
                                {l.name}
                              </button>
                            ))}
                          </div>

                          <FloorPlanPreview
                            spaceName={selectedSpaceObj.name}
                            dimensions={selectedSpaceObj.dimensions}
                            layout={selectedLayoutObj}
                            isCombinedHall={selectedSpaceObj.isCombinedHall}
                          />

                          <div className="rounded-lg border border-white/10 bg-[#0E121A] p-4 text-xs space-y-1.5 text-[#A6A095]">
                            <p className="font-semibold text-[#F4EFE6]">Access & Operational Buffers</p>
                            <p>{selectedSpaceObj.accessInfo}</p>
                            <p className="font-mono text-[#D4B475]">
                              Included Load-In: {selectedSpaceObj.setupBufferMinutes}m before · Strike:{' '}
                              {selectedSpaceObj.cleanupBufferMinutes}m after
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-[#A6A095]">Select or confirm a reservation to plan your Run-of-Show.</p>
                )
              )}

              {/* TAB 3: VENDORS & GUEST ROSTER */}
              {activeTab === 'guests' && (
                selectedReservation ? (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                    {/* Vendor Load-In & COI Roster */}
                    <div className="lg:col-span-6 bg-[#121620] border border-white/10 rounded-xl p-6 space-y-5">
                      <div className="border-b border-white/10 pb-4">
                        <p className="text-xs font-mono text-[#D4B475]">{selectedReservation.bookingRef}</p>
                        <h2 className="font-display text-2xl font-medium text-[#F4EFE6]">
                          Vendor Load-In & COI Status
                        </h2>
                        <p className="text-xs text-[#A6A095] mt-1">
                          Register outside florists, AV engineers, and entertainment partners. Insurance certificates (COIs) are verified by EventHall Coordinators.
                        </p>
                      </div>

                      <div className="space-y-3">
                        {(selectedReservation.vendors ?? []).length === 0 ? (
                          <p className="text-xs text-[#A6A095] py-3">
                            No external vendors added yet. Add your florist, AV, or band below.
                          </p>
                        ) : (
                          (selectedReservation.vendors ?? []).map((v) => (
                            <div
                              key={v.id}
                              className="rounded-lg border border-white/10 bg-[#0E121A] p-4 flex items-start justify-between gap-3 text-xs"
                            >
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-[#F4EFE6] text-sm">{v.company}</span>
                                  <span className="rounded border border-white/15 bg-[#121620] px-2 py-0.5 text-[11px] text-[#D4B475]">
                                    {v.role}
                                  </span>
                                </div>
                                <p className="text-[#A6A095] font-mono">
                                  Load-in: {v.arrivalTime} {v.contactEmail ? `· ${v.contactEmail}` : ''}
                                </p>
                                {v.notes && <p className="text-[#A6A095]">{v.notes}</p>}
                                <div className="pt-1 flex items-center gap-1.5">
                                  {v.coiVerified ? (
                                    <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                                      <ShieldCheck className="w-3.5 h-3.5" />
                                      <span>COI Verified by Venue</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-amber-400 font-medium">
                                      <ShieldAlert className="w-3.5 h-3.5" />
                                      <span>COI Pending Staff Review</span>
                                    </span>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveVendor(v.id)}
                                aria-label={`Remove ${v.company}`}
                                className="text-[#A6A095] hover:text-rose-400 p-1"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>

                      <form onSubmit={handleAddVendor} className="border-t border-white/10 pt-4 space-y-3 text-xs">
                        <p className="font-semibold text-[#F4EFE6]">Register Partner Vendor</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            required
                            placeholder="Company / Studio Name"
                            value={vndCompany}
                            onChange={(e) => setVndCompany(e.target.value)}
                            className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-[#F4EFE6]"
                          />
                          <input
                            type="text"
                            required
                            placeholder="Role (e.g., Florist, String Quartet)"
                            value={vndRole}
                            onChange={(e) => setVndRole(e.target.value)}
                            className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-[#F4EFE6]"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="email"
                            placeholder="Vendor Contact Email"
                            value={vndEmail}
                            onChange={(e) => setVndEmail(e.target.value)}
                            className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-[#F4EFE6]"
                          />
                          <div className="flex items-center gap-2">
                            <span className="text-[#A6A095] shrink-0">Load-In:</span>
                            <input
                              type="time"
                              value={vndArrival}
                              onChange={(e) => setVndArrival(e.target.value)}
                              className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 font-mono text-[#F4EFE6]"
                            />
                          </div>
                        </div>
                        <input
                          type="text"
                          placeholder="Dock access or power drop notes..."
                          value={vndNotes}
                          onChange={(e) => setVndNotes(e.target.value)}
                          className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-[#F4EFE6]"
                        />
                        <button
                          type="submit"
                          disabled={actionBusy}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4B475] px-4 py-2 font-semibold text-[#0B0D12] hover:bg-[#E2C68D]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Vendor Partner</span>
                        </button>
                      </form>
                    </div>

                    {/* Guest RSVP & Dietary Matrix */}
                    <form
                      onSubmit={handleSaveGuestSummary}
                      className="lg:col-span-6 bg-[#121620] border border-white/10 rounded-xl p-6 space-y-5 text-xs"
                    >
                      <div className="border-b border-white/10 pb-4 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-medium text-[#D4B475] flex items-center gap-1.5">
                            <Utensils className="w-3.5 h-3.5" />
                            <span>Culinary & Seating Matrix</span>
                          </p>
                          <h2 className="font-display text-2xl font-medium text-[#F4EFE6] mt-0.5">
                            Guest RSVP & Dietary Tracker
                          </h2>
                        </div>
                        <span className="font-mono text-xs text-[#A6A095] tabular-nums">
                          Contracted: {selectedReservation.guestCount}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-[#A6A095] mb-1">Invited</label>
                          <input
                            type="number"
                            min={0}
                            max={1000}
                            value={guestDraft.invitedCount}
                            onChange={(e) =>
                              setGuestDraft((prev) => ({ ...prev, invitedCount: Number(e.target.value) }))
                            }
                            className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 font-mono text-sm text-[#F4EFE6]"
                          />
                        </div>
                        <div>
                          <label className="block text-emerald-400 mb-1">Confirmed</label>
                          <input
                            type="number"
                            min={0}
                            max={1000}
                            value={guestDraft.confirmedRsvp}
                            onChange={(e) =>
                              setGuestDraft((prev) => ({ ...prev, confirmedRsvp: Number(e.target.value) }))
                            }
                            className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 font-mono text-sm text-[#F4EFE6]"
                          />
                        </div>
                        <div>
                          <label className="block text-rose-400 mb-1">Declined</label>
                          <input
                            type="number"
                            min={0}
                            max={1000}
                            value={guestDraft.declinedRsvp}
                            onChange={(e) =>
                              setGuestDraft((prev) => ({ ...prev, declinedRsvp: Number(e.target.value) }))
                            }
                            className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 font-mono text-sm text-[#F4EFE6]"
                          />
                        </div>
                        <div>
                          <label className="block text-[#D4B475] mb-1">Tables</label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={guestDraft.tablesPlanned}
                            onChange={(e) =>
                              setGuestDraft((prev) => ({ ...prev, tablesPlanned: Number(e.target.value) }))
                            }
                            className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 font-mono text-sm text-[#F4EFE6]"
                          />
                        </div>
                      </div>

                      {/* Visual Dietary Bar */}
                      <div className="rounded-lg border border-white/10 bg-[#0E121A] p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#F4EFE6]">Dietary Breakdown</span>
                          <span className="font-mono text-[#A6A095] tabular-nums">
                            {dietaryTotal} plated covers logged
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                          {(
                            [
                              { key: 'standard', label: 'Standard Menu' },
                              { key: 'vegetarian', label: 'Vegetarian' },
                              { key: 'vegan', label: 'Plant-Based / Vegan' },
                              { key: 'glutenFree', label: 'Gluten-Free' },
                              { key: 'kosherHalal', label: 'Kosher / Halal' },
                            ] as const
                          ).map((item) => (
                            <div key={item.key}>
                              <label className="block text-[#A6A095] mb-1">{item.label}</label>
                              <input
                                type="number"
                                min={0}
                                value={guestDraft.dietaryCounts[item.key]}
                                onChange={(e) =>
                                  setGuestDraft((prev) => ({
                                    ...prev,
                                    dietaryCounts: {
                                      ...prev.dietaryCounts,
                                      [item.key]: Number(e.target.value),
                                    },
                                  }))
                                }
                                className="w-full rounded-lg border border-white/15 bg-[#121620] px-2.5 py-1.5 font-mono text-[#F4EFE6]"
                              />
                            </div>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[#A6A095] mb-1">
                          Severe Allergy & Kitchen Safety Notes
                        </label>
                        <textarea
                          rows={3}
                          value={guestDraft.dietaryCounts.allergyNotes}
                          onChange={(e) =>
                            setGuestDraft((prev) => ({
                              ...prev,
                              dietaryCounts: {
                                ...prev.dietaryCounts,
                                allergyNotes: e.target.value,
                              },
                            }))
                          }
                          placeholder="e.g., Table 4 nut-free service; VIP seat 2 celiac-safe plating..."
                          className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-[#F4EFE6]"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={actionBusy}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#D4B475] px-5 py-2.5 font-semibold text-[#0B0D12] hover:bg-[#E2C68D]"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Save Guest & Dietary Roster</span>
                      </button>
                    </form>
                  </div>
                ) : (
                  <p className="text-sm text-[#A6A095]">Select a reservation to coordinate vendors and guest seating.</p>
                )
              )}

              {/* TAB 4: AI CONCIERGE & TRANSACTIONAL NOTICES */}
              {activeTab === 'concierge' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  <div className="lg:col-span-8">
                    <EventChatbot
                      mode="customer"
                      variant="panel"
                      onDataMutated={loadMyOverview}
                      userEmail={appUser?.email ?? firebaseUser.email ?? undefined}
                    />
                  </div>

                  <div className="lg:col-span-4 space-y-6">
                    <section className="bg-[#121620] border border-white/10 rounded-xl p-6 space-y-4">
                      <div className="flex items-center gap-2">
                        <Mail className="w-4 h-4 text-[#D4B475]" />
                        <h2 className="font-display text-xl font-medium text-[#F4EFE6]">Transactional Notices</h2>
                      </div>
                      {messages.length === 0 ? (
                        <p className="text-xs text-[#A6A095]">
                          Your confirmation emails, quote dispatches, and hold reminders appear here.
                        </p>
                      ) : (
                        <div className="divide-y divide-white/10 max-h-[420px] overflow-y-auto">
                          {messages.map((m) => (
                            <div key={m.id} className="py-3 text-xs space-y-1">
                              <p className="font-medium text-[#F4EFE6]">{m.subject}</p>
                              <p className="text-[#A6A095] font-mono text-[11px]">
                                {m.eventType} · {new Date(m.createdAt).toLocaleString()}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Slide-Over Concierge Drawer */}
      <EventChatbot
        mode="customer"
        variant="drawer"
        open={chatDrawerOpen}
        onClose={() => setChatDrawerOpen(false)}
        onDataMutated={loadMyOverview}
        userEmail={appUser?.email ?? firebaseUser?.email ?? undefined}
      />

      {/* Hosted Deposit / Balance Checkout Modal */}
      {checkoutTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07090D]/80 p-4"
        >
          <div className="bg-[#121620] border border-white/15 rounded-xl max-w-md w-full p-6 sm:p-8 space-y-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs text-[#D4B475] font-medium">Hosted Checkout</p>
                <h3 className="font-display text-2xl font-medium text-[#F4EFE6]">
                  {checkoutTarget.paymentType === 'deposit' ? 'Reservation Deposit' : 'Remaining Balance'}
                </h3>
              </div>
              <button type="button" onClick={() => setCheckoutTarget(null)} aria-label="Close checkout">
                <X className="w-5 h-5 text-[#A6A095]" />
              </button>
            </div>

            <div className="rounded-lg bg-[#0E121A] border border-white/10 p-4 space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-[#A6A095]">Booking Reference</span>
                <span className="font-mono font-semibold text-[#F4EFE6]">{checkoutTarget.reservation.bookingRef}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A6A095]">Amount Due Now</span>
                <span className="font-mono font-semibold text-[#D4B475]">
                  {formatMoneyExact(
                    checkoutTarget.paymentType === 'deposit'
                      ? checkoutTarget.reservation.depositDueCents - checkoutTarget.reservation.depositPaidCents
                      : checkoutTarget.reservation.balanceDueCents,
                  )}
                </span>
              </div>
            </div>

            <form onSubmit={handleProcessCheckout} className="space-y-4">
              <p className="text-xs text-[#A6A095] leading-relaxed">
                Your payment outcome is verified server-side via signed settlement event before confirmation is finalized—never from a browser redirect alone.
              </p>

              <label className="flex items-center gap-2 text-xs text-[#A6A095] cursor-pointer">
                <input
                  type="checkbox"
                  checked={simulateDecline}
                  onChange={(e) => setSimulateDecline(e.target.checked)}
                  className="accent-[#D4B475]"
                />
                <span>Simulate card decline (verifies hold remains intact for retry)</span>
              </label>

              <button
                type="submit"
                disabled={checkoutProcessing}
                className="w-full rounded-lg bg-[#D4B475] px-5 py-3 text-sm font-semibold text-[#0B0D12] hover:bg-[#E2C68D] disabled:opacity-60"
              >
                {checkoutProcessing ? 'Payment processing...' : 'Authorize & Verify Payment'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Change Request Modal */}
      {changeTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07090D]/80 p-4"
        >
          <div className="bg-[#121620] border border-white/15 rounded-xl max-w-lg w-full p-6 sm:p-8 space-y-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs text-[#D4B475] font-medium">Propose Schedule Change</p>
                <h3 className="font-display text-2xl font-medium text-[#F4EFE6]">{changeTarget.bookingRef}</h3>
              </div>
              <button type="button" onClick={() => setChangeTarget(null)} aria-label="Close modal">
                <X className="w-5 h-5 text-[#A6A095]" />
              </button>
            </div>
            <p className="text-xs text-[#A6A095]">
              Your existing reservation remains protected and unchanged until staff validates availability and approves this proposal.
            </p>
            <form onSubmit={handleSubmitChangeRequest} className="space-y-3">
              <select
                value={changeSpace}
                onChange={(e) => setChangeSpace(e.target.value)}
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
                  value={changeDate}
                  onChange={(e) => setChangeDate(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm font-mono text-[#F4EFE6]"
                />
                <input
                  type="time"
                  required
                  value={changeStart}
                  onChange={(e) => setChangeStart(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm font-mono text-[#F4EFE6]"
                />
                <input
                  type="time"
                  required
                  value={changeEnd}
                  onChange={(e) => setChangeEnd(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm font-mono text-[#F4EFE6]"
                />
              </div>
              <input
                type="number"
                min={1}
                max={600}
                value={changeGuests}
                onChange={(e) => setChangeGuests(Number(e.target.value))}
                className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm font-mono text-[#F4EFE6]"
              />
              <textarea
                rows={3}
                placeholder="Reason for schedule or guest-count update..."
                value={changeNotes}
                onChange={(e) => setChangeNotes(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm text-[#F4EFE6]"
              />
              <button
                type="submit"
                disabled={actionBusy}
                className="w-full rounded-lg bg-[#D4B475] px-4 py-2.5 text-sm font-semibold text-[#0B0D12]"
              >
                Submit Change Proposal
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Cancellation Modal */}
      {cancelTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07090D]/80 p-4"
        >
          <div className="bg-[#121620] border border-white/15 rounded-xl max-w-md w-full p-6 sm:p-8 space-y-4">
            <div className="flex items-start justify-between">
              <h3 className="font-display text-2xl font-medium text-[#F4EFE6]">Cancel {cancelTarget.bookingRef}</h3>
              <button type="button" onClick={() => setCancelTarget(null)} aria-label="Close modal">
                <X className="w-5 h-5 text-[#A6A095]" />
              </button>
            </div>
            <p className="text-xs text-[#A6A095] bg-[#0E121A] border border-white/10 rounded-lg p-3">
              <strong className="text-[#F4EFE6]">Applicable Policy Snapshot:</strong> {cancelTarget.policySnapshot}
            </p>
            <form onSubmit={handleSubmitCancellation} className="space-y-3">
              <textarea
                required
                rows={3}
                placeholder="Reason for cancellation..."
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0E121A] px-3 py-2 text-sm text-[#F4EFE6]"
              />
              <label className="flex items-start gap-2 text-xs text-[#A6A095]">
                <input
                  type="checkbox"
                  checked={cancelAck}
                  onChange={(e) => setCancelAck(e.target.checked)}
                  className="mt-0.5 accent-[#D4B475]"
                />
                <span>
                  I confirm cancellation and understand any settled deposit refund is routed through staff approval.
                </span>
              </label>
              <button
                type="submit"
                disabled={actionBusy || !cancelAck}
                className="w-full rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
              >
                Confirm Cancellation
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Documents & Receipt Modal */}
      {receiptTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07090D]/80 p-4"
        >
          <div className="bg-[#121620] border border-white/15 rounded-xl max-w-lg w-full p-6 sm:p-8 space-y-5">
            <div className="flex items-start justify-between border-b border-white/10 pb-4">
              <div>
                <p className="text-xs text-[#D4B475] font-medium">Booking Record & Receipts</p>
                <h3 className="font-display text-2xl font-medium text-[#F4EFE6]">{receiptTarget.bookingRef}</h3>
              </div>
              <button type="button" onClick={() => setReceiptTarget(null)} aria-label="Close modal">
                <X className="w-5 h-5 text-[#A6A095]" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[#A6A095]">Customer</span>
                <span className="text-[#F4EFE6] font-medium">{receiptTarget.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A6A095]">Venue Space</span>
                <span className="text-[#F4EFE6] font-medium">{spaceName(receiptTarget.spaceSlug)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A6A095]">Event Window</span>
                <span className="font-mono text-[#F4EFE6]">
                  {receiptTarget.eventDate} · {receiptTarget.startTime}–{receiptTarget.endTime}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A6A095]">Contract Total</span>
                <span className="font-mono text-[#F4EFE6]">{formatMoneyExact(receiptTarget.totalCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A6A095]">Deposits Settled</span>
                <span className="font-mono text-emerald-400">{formatMoneyExact(receiptTarget.depositPaidCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A6A095]">Balance Remaining (Due {receiptTarget.balanceDueDate})</span>
                <span className="font-mono text-[#F4EFE6]">{formatMoneyExact(receiptTarget.balanceDueCents)}</span>
              </div>
            </div>

            <div className="space-y-2 border-t border-white/10 pt-4">
              <p className="text-xs font-semibold text-[#F4EFE6]">Generated Documents</p>
              {receiptTarget.documents.length === 0 ? (
                <p className="text-xs text-[#A6A095]">Receipts will appear once a payment settles.</p>
              ) : (
                receiptTarget.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between rounded-lg bg-[#0E121A] px-3 py-2 text-xs text-[#F4EFE6]"
                  >
                    <span>{doc.title}</span>
                    <span className="text-[#A6A095] capitalize">{doc.docType}</span>
                  </div>
                ))
              )}
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-[#F4EFE6]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Print Receipt</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
