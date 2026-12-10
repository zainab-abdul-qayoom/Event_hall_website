import { and, asc, eq, gt, inArray, lt, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  allocations,
  auditEvents,
  outboxEvents,
  packages,
  reservations,
  spaces,
  type PackageAddOn,
  type QuoteLineItem,
} from '../db/schema.ts';

export const VENUE_TIMEZONE = 'America/Los_Angeles';

// Shared resource graph: booking a combined hall blocks constituent wings; booking a wing blocks the combined hall.
export function getConflictingResourceSlugs(spaceSlug: string): string[] {
  switch (spaceSlug) {
    case 'grand-ballroom':
      return ['grand-ballroom', 'east-hall', 'west-loggia'];
    case 'east-hall':
      return ['east-hall', 'grand-ballroom'];
    case 'west-loggia':
      return ['west-loggia', 'grand-ballroom'];
    default:
      return [spaceSlug];
  }
}

export function getAllocationsToCreate(spaceSlug: string): string[] {
  return getConflictingResourceSlugs(spaceSlug);
}

/**
 * Converts a venue-local date (YYYY-MM-DD) and start/end HH:mm strings to UTC Date objects.
 * Supports overnight events (endTime <= startTime rolls to next calendar day).
 */
export function computeBufferedIntervalUtc(
  eventDate: string,
  startTime: string,
  endTime: string,
  setupBufferMinutes: number,
  cleanupBufferMinutes: number,
): {
  eventStartUtc: Date;
  eventEndUtc: Date;
  bufferedStartUtc: Date;
  bufferedEndUtc: Date;
  durationHours: number;
} {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
    throw new Error('Invalid event date format. Expected YYYY-MM-DD.');
  }
  if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
    throw new Error('Invalid time format. Expected HH:mm.');
  }

  // Determine offset for America/Los_Angeles on that date (-08:00 standard or -07:00 PDT)
  const probe = new Date(`${eventDate}T12:00:00Z`);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: VENUE_TIMEZONE,
    timeZoneName: 'shortOffset',
  }).formatToParts(probe);
  const offsetPart = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT-8';
  const match = offsetPart.match(/GMT([+-]\d{1,2})/);
  const offsetHours = match ? parseInt(match[1], 10) : -8;
  const sign = offsetHours >= 0 ? '+' : '-';
  const absH = String(Math.abs(offsetHours)).padStart(2, '0');
  const tzSuffix = `${sign}${absH}:00`;

  const eventStartUtc = new Date(`${eventDate}T${startTime}:00${tzSuffix}`);
  let eventEndUtc = new Date(`${eventDate}T${endTime}:00${tzSuffix}`);

  if (Number.isNaN(eventStartUtc.getTime()) || Number.isNaN(eventEndUtc.getTime())) {
    throw new Error('Unable to parse event date and time.');
  }

  if (eventEndUtc.getTime() <= eventStartUtc.getTime()) {
    // Overnight event extends into next calendar day
    eventEndUtc = new Date(eventEndUtc.getTime() + 24 * 60 * 60 * 1000);
  }

  const durationHours = Math.max(
    1,
    Math.round(((eventEndUtc.getTime() - eventStartUtc.getTime()) / 3600000) * 10) / 10,
  );

  const bufferedStartUtc = new Date(eventStartUtc.getTime() - setupBufferMinutes * 60 * 1000);
  const bufferedEndUtc = new Date(eventEndUtc.getTime() + cleanupBufferMinutes * 60 * 1000);

  return {
    eventStartUtc,
    eventEndUtc,
    bufferedStartUtc,
    bufferedEndUtc,
    durationHours,
  };
}

export async function reconcileExpiredHoldsTx(tx: Pick<typeof db, 'select' | 'update'>): Promise<void> {
  const now = new Date();
  const expiredAllocRows = await tx
    .select({ id: allocations.id, reservationId: allocations.reservationId })
    .from(allocations)
    .where(
      and(
        eq(allocations.active, true),
        eq(allocations.allocationType, 'hold'),
        lte(allocations.expiresAt, now),
      ),
    );

  if (expiredAllocRows.length === 0) {
    return;
  }

  const allocIds = expiredAllocRows.map((r) => r.id);
  await tx
    .update(allocations)
    .set({ active: false })
    .where(inArray(allocations.id, allocIds));

  const resIds = Array.from(
    new Set(expiredAllocRows.map((r) => r.reservationId).filter((id): id is number => id !== null)),
  );
  if (resIds.length > 0) {
    await tx
      .update(reservations)
      .set({ status: 'expired', updatedAt: now })
      .where(and(inArray(reservations.id, resIds), eq(reservations.status, 'held')));
  }
}

export interface AvailabilityResult {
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

export async function checkAvailability(params: {
  spaceSlug: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  guestCount: number;
  layoutPreference?: string;
  excludeReservationId?: number;
}): Promise<AvailabilityResult> {
  return db.transaction(async (tx) => {
    const allSpaces = await tx.select().from(spaces).orderBy(asc(spaces.slug));
    const targetSpace = allSpaces.find((s) => s.slug === params.spaceSlug);
    if (!targetSpace) {
      throw new Error('Selected venue space was not found.');
    }

    const lockSlugs = getConflictingResourceSlugs(params.spaceSlug).sort();
    // Deterministic row-level lock across shared resources
    await tx
      .select({ id: spaces.id })
      .from(spaces)
      .where(inArray(spaces.slug, lockSlugs))
      .orderBy(asc(spaces.slug))
      .for('update');

    await reconcileExpiredHoldsTx(tx);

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

    const conflictingAllocs = await tx
      .select({
        id: allocations.id,
        resourceSlug: allocations.resourceSlug,
        allocationType: allocations.allocationType,
        reservationId: allocations.reservationId,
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

    const filteredConflicts = params.excludeReservationId
      ? conflictingAllocs.filter((c) => c.reservationId !== params.excludeReservationId)
      : conflictingAllocs;

    let conflictReason: string | null = null;
    if (!capacityOk) {
      conflictReason = `${targetSpace.name} supports up to ${maxCapacity} guests in the selected configuration.`;
    } else if (filteredConflicts.length > 0) {
      const hasBlackout = filteredConflicts.some((c) => c.allocationType === 'blackout');
      conflictReason = hasBlackout
        ? 'This time window overlaps a scheduled venue maintenance or private blackout block (including setup/cleanup buffers).'
        : 'This room or an overlapping wing is already reserved or held during part of your requested window and buffer period.';
    }

    const alternatives: AvailabilityResult['alternatives'] = [];
    if (!capacityOk || filteredConflicts.length > 0) {
      // Find alternative published rooms that fit guestCount & have no overlap on the same date/time
      for (const candidate of allSpaces) {
        if (!candidate.published || candidate.slug === targetSpace.slug) continue;
        const candCap = candidate.standingCapacity;
        if (params.guestCount > candCap) continue;

        const candSlugs = getConflictingResourceSlugs(candidate.slug);
        const candInterval = computeBufferedIntervalUtc(
          params.eventDate,
          params.startTime,
          params.endTime,
          candidate.setupBufferMinutes,
          candidate.cleanupBufferMinutes,
        );
        const candConflicts = await tx
          .select({ id: allocations.id })
          .from(allocations)
          .where(
            and(
              eq(allocations.active, true),
              inArray(allocations.resourceSlug, candSlugs),
              lt(allocations.bufferedStartUtc, candInterval.bufferedEndUtc),
              gt(allocations.bufferedEndUtc, candInterval.bufferedStartUtc),
            ),
          );
        if (candConflicts.length === 0) {
          alternatives.push({
            type: 'room',
            spaceSlug: candidate.slug,
            spaceName: candidate.name,
            eventDate: params.eventDate,
            startTime: params.startTime,
            endTime: params.endTime,
            note: `Available for up to ${candCap} guests`,
          });
        }
      }

      // Suggest next-day same-room window if same room had a conflict
      if (filteredConflicts.length > 0 && capacityOk) {
        const nextDayDate = new Date(`${params.eventDate}T12:00:00Z`);
        nextDayDate.setUTCDate(nextDayDate.getUTCDate() + 1);
        const nextDayStr = nextDayDate.toISOString().slice(0, 10);
        const nextInterval = computeBufferedIntervalUtc(
          nextDayStr,
          params.startTime,
          params.endTime,
          targetSpace.setupBufferMinutes,
          targetSpace.cleanupBufferMinutes,
        );
        const nextDayConflicts = await tx
          .select({ id: allocations.id })
          .from(allocations)
          .where(
            and(
              eq(allocations.active, true),
              inArray(allocations.resourceSlug, lockSlugs),
              lt(allocations.bufferedStartUtc, nextInterval.bufferedEndUtc),
              gt(allocations.bufferedEndUtc, nextInterval.bufferedStartUtc),
            ),
          );
        if (nextDayConflicts.length === 0) {
          alternatives.push({
            type: 'time',
            spaceSlug: targetSpace.slug,
            spaceName: targetSpace.name,
            eventDate: nextDayStr,
            startTime: params.startTime,
            endTime: params.endTime,
            note: 'Next available calendar day in this space',
          });
        }
      }
    }

    return {
      available: capacityOk && filteredConflicts.length === 0,
      capacityOk,
      maxCapacity,
      conflictReason,
      alternatives: alternatives.slice(0, 3),
    };
  });
}

export async function calculateServerEstimate(params: {
  spaceSlug: string;
  packageSlug?: string;
  addOnIds?: string[];
  hours?: number;
  discountCents?: number;
}): Promise<{
  lineItems: QuoteLineItem[];
  subtotalCents: number;
  serviceFeeCents: number;
  taxCents: number;
  discountCents: number;
  totalCents: number;
  depositRequiredCents: number;
  depositPercent: number;
}> {
  const [space] = await db.select().from(spaces).where(eq(spaces.slug, params.spaceSlug));
  if (!space) {
    throw new Error('Space not found.');
  }

  let pkg = null;
  if (params.packageSlug) {
    const [foundPkg] = await db.select().from(packages).where(eq(packages.slug, params.packageSlug));
    pkg = foundPkg ?? null;
  }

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

  const availableAddOns: PackageAddOn[] = pkg?.addOns ?? [];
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

export async function recordAuditAndOutboxTx(
  tx: Pick<typeof db, 'insert'>,
  audit: {
    actorEmail: string;
    actorRole: string;
    entityType: string;
    entityId: string;
    action: string;
    reason?: string;
    beforeJson?: unknown;
    afterJson?: unknown;
  },
  outbox?: {
    eventType: string;
    recipientEmail: string;
    subject: string;
    payloadJson: unknown;
  },
): Promise<void> {
  await tx.insert(auditEvents).values({
    actorEmail: audit.actorEmail,
    actorRole: audit.actorRole,
    entityType: audit.entityType,
    entityId: audit.entityId,
    action: audit.action,
    reason: audit.reason ?? '',
    beforeJson: audit.beforeJson ?? null,
    afterJson: audit.afterJson ?? null,
  });

  if (outbox) {
    await tx.insert(outboxEvents).values({
      eventType: outbox.eventType,
      recipientEmail: outbox.recipientEmail,
      subject: outbox.subject,
      payloadJson: outbox.payloadJson,
      status: 'dispatched',
    });
  }
}
