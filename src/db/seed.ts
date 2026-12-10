import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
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
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (seedPromise) {
    return seedPromise;
  }
  seedPromise = runSeed().catch((err) => {
    seedPromise = null;
    throw err;
  });
  return seedPromise;
}

const DEFAULT_RUN_OF_SHOW: RunOfShowItem[] = [
  {
    id: 'ros-1',
    time: '15:00',
    durationMins: 120,
    title: 'Floral Rigging, Candle Staging & Catering Load-In',
    location: 'Main Service Bay & Hall',
    lead: 'Venue Captain + Floral Director',
    category: 'setup',
  },
  {
    id: 'ros-2',
    time: '16:30',
    durationMins: 30,
    title: 'AV Line Check, Chandelier Dimming & Acoustic Sweep',
    location: 'Main Hall',
    lead: 'Lead AV Engineer',
    category: 'av',
  },
  {
    id: 'ros-3',
    time: '17:00',
    durationMins: 60,
    title: 'Valet Arrival & Welcome Champagne Reception',
    location: 'Marble Foyer & Terrace',
    lead: 'Hospitality Team',
    category: 'guest',
  },
  {
    id: 'ros-4',
    time: '18:15',
    durationMins: 90,
    title: 'Seated Three-Course Dinner & Sommelier Pours',
    location: 'Main Dining Floor',
    lead: 'Executive Chef',
    category: 'catering',
  },
  {
    id: 'ros-5',
    time: '20:00',
    durationMins: 150,
    title: 'Keynote Toasts, First Dance & Evening Reception',
    location: 'Central Dance Floor',
    lead: 'String Quartet / DJ',
    category: 'guest',
  },
  {
    id: 'ros-6',
    time: '23:30',
    durationMins: 90,
    title: 'Guest Departure & Scheduled Vendor Breakdown Buffer',
    location: 'All Wings',
    lead: 'EventHall Operations Crew',
    category: 'strike',
  },
];

const DEFAULT_VENDORS: VendorRecord[] = [
  {
    id: 'vnd-1',
    role: 'Executive Catering',
    company: 'Atelier Sauvage Culinary',
    contactEmail: 'events@ateliersauvage.example',
    arrivalTime: '14:30',
    coiVerified: true,
    notes: 'Staging kitchen + freight lift assigned; 24 vegan plated entrées confirmed.',
  },
  {
    id: 'vnd-2',
    role: 'Floral Architecture',
    company: 'Loom & Stem Botanicals',
    contactEmail: 'studio@loomandstem.example',
    arrivalTime: '15:00',
    coiVerified: true,
    notes: 'Requires 2x rolling carts; zero open-flame taper policy (hurricane sleeves).',
  },
  {
    id: 'vnd-3',
    role: 'Live String Quartet & Audio',
    company: 'San Francisco Conservatory Ensemble',
    contactEmail: 'bookings@sfensemble.example',
    arrivalTime: '16:15',
    coiVerified: false,
    notes: 'Awaiting updated COI certificate due 14 days before event.',
  },
];

const DEFAULT_GUEST_DETAILS: GuestRsvpSummary = {
  invitedCount: 200,
  confirmedRsvp: 178,
  declinedRsvp: 14,
  tablesPlanned: 18,
  dietaryCounts: {
    standard: 128,
    vegetarian: 24,
    vegan: 12,
    glutenFree: 9,
    kosherHalal: 5,
    allergyNotes: '2 severe tree-nut allergies (Table 4 & Table 11); zero-shellfish plating for Head Table seat 3.',
  },
};

async function runSeed(): Promise<void> {
  const [{ value: existingSpaces }] = await db.select({ value: count() }).from(spaces);
  if (Number(existingSpaces) === 0) {
    await seedInitialCatalog();
  }
  await seedRichOperationalDataset();
}

async function seedInitialCatalog(): Promise<void> {
  await db
    .insert(spaces)
    .values([
      {
        slug: 'grand-ballroom',
        name: 'The Grand Limestone Ballroom',
        tagline: 'Soaring arched windows, crystal chandeliers, and full-wing exclusivity.',
        description:
          'Our flagship architectural hall unites the East Limestone Hall and West Garden Loggia into one sweeping reception canvas. Designed for black-tie weddings, philanthropic galas, and flagship summits with seamless acoustic isolation and private arrival porte-cochere.',
        dimensions: '110 ft × 62 ft · 28 ft vaulted ceiling',
        areaSqFt: 6820,
        seatedCapacity: 320,
        standingCapacity: 450,
        baseRateCents: 680000,
        setupBufferMinutes: 120,
        cleanupBufferMinutes: 90,
        isCombinedHall: true,
        constituentSlugs: ['east-hall', 'west-loggia'],
        amenities: [
          'Private marble arrival foyer & coat check',
          'Concealed architectural rigging & dimmable 2700K chandeliers',
          'Commercial staging kitchen with separate freight elevator',
          'Dedicated bridal & VIP green room suite',
          'Step-free ADA access across all wings',
        ],
        layouts: [
          {
            id: 'banquet',
            name: 'Banquet Rounds',
            capacity: 320,
            setupMinutes: 120,
            description: '32 round tables of 10 with central dance floor & stage.',
          },
          {
            id: 'estate',
            name: 'Long Estate Tables',
            capacity: 260,
            setupMinutes: 120,
            description: 'Four parallel architectural estate runs for candlelit dining.',
          },
          {
            id: 'theater',
            name: 'Keynote Theater',
            capacity: 400,
            setupMinutes: 90,
            description: 'Tiered seating oriented toward the arched limestone apse.',
          },
          {
            id: 'cocktail',
            name: 'Cocktail Reception',
            capacity: 450,
            setupMinutes: 60,
            description: 'Open gallery flow with three perimeter champagne bars.',
          },
        ],
        accessInfo: 'Valet porte-cochere on Elmwood Ave · Underground 180-car garage · Freight loading dock at Rear Courtyard.',
        heroImageUrl: '/src/assets/images/hero_grand_ballroom_1796874979814.jpg',
        published: true,
        sortOrder: 1,
      },
      {
        slug: 'east-hall',
        name: 'East Limestone Hall',
        tagline: 'Intimate vaulted stonework suited for milestone dinners and ceremonies.',
        description:
          'The eastern wing of the main hall features hand-carved limestone arches, warm oak parquet flooring, and dual terrace doors. Note: reserving this space automatically places a conflict hold on the combined Grand Ballroom.',
        dimensions: '68 ft × 52 ft · 28 ft vaulted ceiling',
        areaSqFt: 3536,
        seatedCapacity: 160,
        standingCapacity: 220,
        baseRateCents: 380000,
        setupBufferMinutes: 90,
        cleanupBufferMinutes: 60,
        isCombinedHall: false,
        constituentSlugs: [],
        amenities: [
          'Hand-carved limestone acoustic arches',
          'Integrated Meyer Sound line-array audio',
          'Direct prep pantry access',
          'Dedicated private restroom gallery',
        ],
        layouts: [
          {
            id: 'banquet',
            name: 'Banquet Rounds',
            capacity: 160,
            setupMinutes: 90,
            description: '16 rounds of 10 with sweetheart or speaker dais.',
          },
          {
            id: 'estate',
            name: 'Long Estate Tables',
            capacity: 140,
            setupMinutes: 90,
            description: 'Two sweeping banquet tables down the central axis.',
          },
          {
            id: 'theater',
            name: 'Ceremony / Keynote',
            capacity: 200,
            setupMinutes: 60,
            description: 'Aisle seating facing the south arched window.',
          },
          {
            id: 'cocktail',
            name: 'Cocktail Salon',
            capacity: 220,
            setupMinutes: 60,
            description: 'Lounge vignettes paired with passed hors d’oeuvres stations.',
          },
        ],
        accessInfo: 'East Garden entrance · Step-free lift access from garage level P1.',
        heroImageUrl: '/src/assets/images/gallery_wedding_reception_1796874978418.jpg',
        published: true,
        sortOrder: 2,
      },
      {
        slug: 'west-loggia',
        name: 'West Walnut Salon',
        tagline: 'Warm walnut paneling and recessed architectural illumination for summits.',
        description:
          'Crafted with acoustic fluted walnut walls and an integrated 4K laser projection alcove, the West Walnut Salon transitions seamlessly from executive leadership forums to formal evening dinners.',
        dimensions: '58 ft × 48 ft · 18 ft coffered plaster ceiling',
        areaSqFt: 2784,
        seatedCapacity: 130,
        standingCapacity: 180,
        baseRateCents: 320000,
        setupBufferMinutes: 90,
        cleanupBufferMinutes: 60,
        isCombinedHall: false,
        constituentSlugs: [],
        amenities: [
          'Concealed 18-foot motorized projection screen',
          'Fluted acoustic walnut paneling & executive podium',
          'Dedicated high-density fiber Wi-Fi (10 Gbps)',
          'Adjoining espresso & cocktail vestibule',
        ],
        layouts: [
          {
            id: 'banquet',
            name: 'Banquet Rounds',
            capacity: 120,
            setupMinutes: 90,
            description: '12 formal dinner rounds with clear sightlines to lectern.',
          },
          {
            id: 'estate',
            name: 'Executive Boardroom / Estate',
            capacity: 100,
            setupMinutes: 90,
            description: 'Three long walnut-and-linen tables for summits & dinners.',
          },
          {
            id: 'theater',
            name: 'Keynote Auditorium',
            capacity: 170,
            setupMinutes: 60,
            description: 'Ergonomic upholstered chairs with full AV stage.',
          },
          {
            id: 'cocktail',
            name: 'Evening Reception',
            capacity: 180,
            setupMinutes: 45,
            description: 'Artisan bar setup with cocktail high-tops.',
          },
        ],
        accessInfo: 'West Courtyard entrance · Direct elevator to VIP green room.',
        heroImageUrl: '/src/assets/images/gallery_corporate_summit_1796874979090.jpg',
        published: true,
        sortOrder: 3,
      },
      {
        slug: 'glass-conservatory',
        name: 'The Botanical Conservatory',
        tagline: 'Daylit bronze-and-glass atrium framed by olive trees and travertine stone.',
        description:
          'Flooded with diffused natural light by day and warm amber uplighting by night, the Botanical Conservatory offers an evergreen sanctuary for daytime ceremonies, bridal luncheons, and intimate milestone celebrations.',
        dimensions: '74 ft × 38 ft · 24 ft glass gable',
        areaSqFt: 2812,
        seatedCapacity: 140,
        standingCapacity: 190,
        baseRateCents: 440000,
        setupBufferMinutes: 90,
        cleanupBufferMinutes: 60,
        isCombinedHall: false,
        constituentSlugs: [],
        amenities: [
          'Climate-controlled architectural glasshouse year-round',
          'Mature potted olive trees & trailing jasmine',
          'Automated motorized solar shades for midday glare control',
          'Honed Italian travertine heated stone flooring',
        ],
        layouts: [
          {
            id: 'estate',
            name: 'Garden Estate Tables',
            capacity: 140,
            setupMinutes: 90,
            description: 'Two parallel long tables beneath the central glass ridge.',
          },
          {
            id: 'banquet',
            name: 'Botanical Rounds',
            capacity: 120,
            setupMinutes: 90,
            description: '12 intimate rounds nestled among conservatory plantings.',
          },
          {
            id: 'theater',
            name: 'Glasshouse Ceremony',
            capacity: 160,
            setupMinutes: 60,
            description: 'Center-aisle seating framed by olive trees.',
          },
          {
            id: 'cocktail',
            name: 'Garden Soirée',
            capacity: 190,
            setupMinutes: 45,
            description: 'Indoor-outdoor flow opening onto the south parterre.',
          },
        ],
        accessInfo: 'Private south garden gate · Step-free travertine pathway from valet.',
        heroImageUrl: '/src/assets/images/space_conservatory_1796874978239.jpg',
        published: true,
        sortOrder: 4,
      },
      {
        slug: 'terrace-pavilion',
        name: 'The Rooftop Terrace Pavilion',
        tagline: 'Open-air stone colonnade overlooking manicured gardens at twilight.',
        description:
          'Crowned by classical limestone columns and timber eaves, the Terrace Pavilion brings open-air serenity to golden-hour cocktail receptions, anniversary toasts, and twilight seated dinners with sheltered architectural coverage.',
        dimensions: '64 ft × 42 ft · Covered colonnade + open stone deck',
        areaSqFt: 2688,
        seatedCapacity: 90,
        standingCapacity: 150,
        baseRateCents: 350000,
        setupBufferMinutes: 60,
        cleanupBufferMinutes: 60,
        isCombinedHall: false,
        constituentSlugs: [],
        amenities: [
          'Covered timber-and-stone colonnade with discreet radiant heaters',
          'Custom brass lantern and architectural column uplighting',
          'Built-in stone service bar and acoustic sound zone',
          'Rain-backup transition option when paired with East Hall',
        ],
        layouts: [
          {
            id: 'cocktail',
            name: 'Twilight Lounge & Cocktails',
            capacity: 150,
            setupMinutes: 60,
            description: 'Linen lounge groupings and stone balustrade cocktail service.',
          },
          {
            id: 'estate',
            name: 'Al Fresco Long Table',
            capacity: 80,
            setupMinutes: 60,
            description: 'Single or twin candlelight tables under the colonnade.',
          },
          {
            id: 'banquet',
            name: 'Terrace Rounds',
            capacity: 90,
            setupMinutes: 60,
            description: '9 tables of 10 overlooking the formal parterre.',
          },
          {
            id: 'theater',
            name: 'Sunset Vows',
            capacity: 110,
            setupMinutes: 45,
            description: 'Intimate ceremony facing the western garden horizon.',
          },
        ],
        accessInfo: 'Private express elevator from main lobby · Dedicated terrace pantry.',
        heroImageUrl: '/src/assets/images/space_terrace_pavilion_1796874978732.jpg',
        published: true,
        sortOrder: 5,
      },
    ])
    .onConflictDoNothing();

  await db.insert(galleryItems).values([
    {
      title: 'Twilight Gala in the Grand Ballroom',
      category: 'wedding',
      spaceSlug: 'grand-ballroom',
      spaceName: 'The Grand Limestone Ballroom',
      imageUrl: '/src/assets/images/hero_grand_ballroom_1796874979814.jpg',
      altText: 'Grand Limestone Ballroom prepared for a twilight wedding gala with crystal chandeliers and white florals',
      caption: '280-guest autumn reception with long ivory linen tables and crystal chandelier dimming.',
      photoCredit: 'Atelier Vance Photography',
      sortOrder: 1,
      published: true,
    },
    {
      title: 'Botanical Afternoon Luncheon',
      category: 'birthday',
      spaceSlug: 'glass-conservatory',
      spaceName: 'The Botanical Conservatory',
      imageUrl: '/src/assets/images/space_conservatory_1796874978239.jpg',
      altText: 'Sunlit glass botanical conservatory set with long ivory tables and potted olive trees',
      caption: 'Milestone 50th celebration styled with white orchids, taper candles, and olive branches.',
      photoCredit: 'Clara & Loom Studio',
      sortOrder: 2,
      published: true,
    },
    {
      title: 'Colonnade Twilight Reception',
      category: 'birthday',
      spaceSlug: 'terrace-pavilion',
      spaceName: 'The Rooftop Terrace Pavilion',
      imageUrl: '/src/assets/images/space_terrace_pavilion_1796874978732.jpg',
      altText: 'Rooftop stone terrace pavilion illuminated at twilight overlooking formal gardens',
      caption: 'Golden-hour aperitifs and linen lounge seating beneath the stone colonnade.',
      photoCredit: 'Atelier Vance Photography',
      sortOrder: 3,
      published: true,
    },
    {
      title: 'Candlelit Limestone Banquet',
      category: 'wedding',
      spaceSlug: 'east-hall',
      spaceName: 'East Limestone Hall',
      imageUrl: '/src/assets/images/gallery_wedding_reception_1796874978418.jpg',
      altText: 'Candlelit wedding banquet beneath vaulted limestone arches',
      caption: '140-guest winter ceremony and seated dinner surrounded by hurricane glass candlelight.',
      photoCredit: 'Soren Lindqvist',
      sortOrder: 4,
      published: true,
    },
    {
      title: 'Annual Leadership Summit Gala',
      category: 'corporate',
      spaceSlug: 'west-loggia',
      spaceName: 'West Walnut Salon',
      imageUrl: '/src/assets/images/gallery_corporate_summit_1796874979090.jpg',
      altText: 'Executive gala dinner and keynote stage inside walnut-paneled West Walnut Salon',
      caption: 'Keynote presentation followed by plated three-course executive dinner for 110 guests.',
      photoCredit: 'Mercer Architectural Media',
      sortOrder: 5,
      published: true,
    },
    {
      title: 'Travertine & Champagne Tablescape',
      category: 'decor',
      spaceSlug: 'glass-conservatory',
      spaceName: 'The Botanical Conservatory',
      imageUrl: '/src/assets/images/gallery_floral_tablescape_1796874981179.jpg',
      altText: 'Close editorial view of travertine dining table with stoneware, brushed champagne cutlery, and white garden roses',
      caption: 'Custom stoneware place setting with letterpress menus and organic white garden roses.',
      photoCredit: 'Clara & Loom Studio',
      sortOrder: 6,
      published: true,
    },
  ]);

  await db
    .insert(packages)
    .values([
      {
        slug: 'signature-celebration',
        name: 'Signature Celebration',
        audience: 'For milestone dinners, anniversaries & daytime receptions',
        description:
          'Essential architectural venue access paired with foundational hospitality staffing, house tables and linens, and dedicated event coordination.',
        startingPriceCents: 480000,
        depositPercent: 30,
        minHours: 6,
        taxRateBps: 850,
        serviceFeeBps: 1800,
        inclusions: [
          '6-hour private event window plus 90-minute setup & 60-minute breakdown',
          'On-site EventHall Venue Captain & coat-check attendant',
          'House oak dining tables, cross-back chairs, and ivory Belgian linens',
          'Architectural lighting pre-sets & wireless speech microphone',
        ],
        exclusions: [
          'External catering & bar service (licensed caterer required)',
          'Bespoke floral installations & live entertainment',
          'Valet attendants beyond complimentary garage self-parking',
        ],
        addOns: [
          {
            id: 'floral-atelier',
            name: 'In-House White Floral Tablescape',
            priceCents: 185000,
            unit: 'per event',
            description: 'Seasonal white garden roses, ranunculus, and glass cylinder taper candles.',
          },
          {
            id: 'sommelier-bar',
            name: 'Champagne Tower & Sommelier Hour',
            priceCents: 140000,
            unit: 'per event',
            description: 'Vintage blanc de blancs welcome pour with dedicated sommelier.',
          },
          {
            id: 'valet-team',
            name: 'Dedicated White-Glove Valet Team',
            priceCents: 95000,
            unit: 'per event',
            description: 'Four uniformed attendants stationed at the Elmwood porte-cochere.',
          },
          {
            id: 'extra-hour',
            name: 'Extended Evening Hour',
            priceCents: 75000,
            unit: 'per hour',
            description: 'Extend reception curfew up to 12:30 AM (subject to noise ordinance).',
          },
        ],
        published: true,
        sortOrder: 1,
      },
      {
        slug: 'grand-estate-wedding',
        name: 'Grand Estate Wedding',
        audience: 'For full-day weddings & multi-wing ceremonies',
        description:
          'Comprehensive full-day celebration uniting ceremony, garden aperitifs, and candlelit reception with private suite access and end-to-end production oversight.',
        startingPriceCents: 920000,
        depositPercent: 35,
        minHours: 10,
        taxRateBps: 850,
        serviceFeeBps: 1800,
        inclusions: [
          '10-hour full-day venue exclusivity plus extended 2-hour load-in window',
          'Private Bridal & VIP Lounge with chilled champagne service',
          'Two-space ceremony + reception transition (Conservatory or Terrace + Hall)',
          'Full house china, crystal stemware, brushed champagne flatware & valet',
        ],
        exclusions: [
          'Multi-course catering food cost & custom wedding cake',
          'Personal photography, videography & officiant',
        ],
        addOns: [
          {
            id: 'string-quartet',
            name: 'Conservatory String Quartet',
            priceCents: 220000,
            unit: 'per event',
            description: 'Classical quartet for ceremony procession and twilight cocktail hour.',
          },
          {
            id: 'arch-lighting',
            name: 'Bespoke Architectural Pin-Spotting',
            priceCents: 145000,
            unit: 'per event',
            description: 'Warm 2700K pin-spots highlighting every centerpiece and limestone arch.',
          },
          {
            id: 'floral-atelier',
            name: 'In-House White Floral Tablescape',
            priceCents: 240000,
            unit: 'per event',
            description: 'Full ballroom floral runner & ceremony arch installation.',
          },
        ],
        published: true,
        sortOrder: 2,
      },
      {
        slug: 'executive-summit',
        name: 'Executive Summit & Gala',
        audience: 'For leadership forums, product unveilings & awards dinners',
        description:
          'Turnkey corporate hospitality featuring broadcast-grade AV, redundant 10 Gbps fiber, theatrical staging, and seamless transition from keynote to gala dining.',
        startingPriceCents: 640000,
        depositPercent: 30,
        minHours: 8,
        taxRateBps: 850,
        serviceFeeBps: 1800,
        inclusions: [
          '8-hour production access with dedicated AV technician on site',
          'Dual wireless lavalier & podium microphones + 4K laser projection',
          'Morning registration desk, coffee service & breakout lounge',
          'Dedicated 10 Gbps private VLAN for live broadcast or hybrid streaming',
        ],
        exclusions: [
          'Custom stage scenic fabrication & external catering menus',
          'Overnight equipment storage without prior security booking',
        ],
        addOns: [
          {
            id: 'broadcast-kit',
            name: 'Multi-Camera Broadcast Package',
            priceCents: 260000,
            unit: 'per event',
            description: 'Three robotic cinema cameras with live switching and recording.',
          },
          {
            id: 'valet-team',
            name: 'Executive Arrival Valet',
            priceCents: 95000,
            unit: 'per event',
            description: 'Priority curb arrival and badge check coordination.',
          },
        ],
        published: true,
        sortOrder: 3,
      },
    ])
    .onConflictDoNothing();

  await db.insert(faqs).values([
    {
      category: 'Booking & Holds',
      question: 'Does submitting an inquiry or receiving a quote reserve my date?',
      answer:
        'No. Inquiries and quotes are advisory until our staff validates operational buffers, issues a formal quote version, and you accept the exact quote terms. Confirmed status is granted only after required deposit verification or authorized staff approval.',
      sortOrder: 1,
      published: true,
    },
    {
      category: 'Catering & Alcohol',
      question: 'Can we bring our own caterer or specialty bar service?',
      answer:
        'You may select from our curated preferred culinary partners or bring a licensed, insured outside caterer subject to a standard kitchen-use fee and certificate of insurance filed 14 days before the event.',
      sortOrder: 2,
      published: true,
    },
    {
      category: 'Timing & Noise',
      question: 'How do setup, cleanup buffers, and sound curfews work?',
      answer:
        'Every reservation automatically reserves a 60–120 minute setup buffer beforehand and a 60–90 minute cleanup buffer afterward so adjacent events never collide. Outdoor terrace amplified sound concludes at 10:00 PM; indoor halls operate until 12:00 AM.',
      sortOrder: 3,
      published: true,
    },
    {
      category: 'Cancellations & Changes',
      question: 'What is the cancellation and date-change policy?',
      answer:
        'Date or guest-count change requests keep your existing confirmed reservation intact until revised availability and pricing are approved. Cancellations more than 90 days prior qualify for a 50% deposit refund or 100% credit toward a rescheduled date within 12 months.',
      sortOrder: 4,
      published: true,
    },
    {
      category: 'Accessibility & Parking',
      question: 'Is the entire venue step-free and accessible?',
      answer:
        'Yes. Every hall, garden conservatory, rooftop terrace, restroom suite, and garage level is connected by wide step-free travertine pathways and oversized passenger elevators.',
      sortOrder: 5,
      published: true,
    },
  ]);

  await db.insert(testimonials).values([
    {
      quote:
        'Knowing our setup buffer, floor plan, and deposit timeline were locked in writing gave our entire planning team total calm. Our guests still talk about the candlelight reflecting off the limestone arches.',
      authorName: 'Camille & Henrik Lindholm',
      authorRole: 'Autumn Wedding · 240 Guests',
      eventType: 'Wedding Reception',
      outcomeNote: 'Grand Ballroom · Zero timeline overruns',
      published: true,
    },
    {
      quote:
        'Transitioning from a 150-person morning keynote in the West Walnut Salon to a sunset cocktail hour on the Terrace Pavilion was effortless. Their operations team ran like clockwork.',
      authorName: 'Marcus Vance',
      authorRole: 'VP of Brand, Aurelia Capital',
      eventType: 'Leadership Summit',
      outcomeNote: 'West Salon + Terrace · 98% attendee satisfaction',
      published: true,
    },
  ]);
}

async function seedRichOperationalDataset(): Promise<void> {
  // Check idempotency marker: if expanded dataset reservation EVH-2026-5012 already exists, skip re-insertion
  const existingRich = await db
    .select({ id: reservations.id })
    .from(reservations)
    .where(eq(reservations.bookingRef, 'EVH-2026-5012'));
  if (existingRich.length > 0) {
    return;
  }

  // Enrich packages with a 4th flagship package if missing
  await db
    .insert(packages)
    .values({
      slug: 'philanthropic-black-tie',
      name: 'Philanthropic Black-Tie Gala',
      audience: 'For charity auctions, symphony benefits & museum patron nights',
      description:
        'Full production elegance including live-auction stage lighting, coat-check & donor VIP concierge, custom architectural pin-spotting, and valet brigade.',
      startingPriceCents: 1150000,
      depositPercent: 35,
      minHours: 9,
      taxRateBps: 850,
      serviceFeeBps: 1800,
      inclusions: [
        '9-hour full-hall exclusivity with 2.5-hour scenic rigging access',
        'Dedicated Auction & Stage AV Crew with wireless bidder spotlights',
        'Private Patron Reception Suite & coat-check staffing',
        'Full tableware, crystal flutes, and 6-attendant valet brigade',
      ],
      exclusions: [
        'Auction paddle printing & charitable merchant terminal',
        'Custom floral chandeliers & specialty linen rentals',
      ],
      addOns: [
        {
          id: 'arch-lighting',
          name: 'Bespoke Architectural Pin-Spotting',
          priceCents: 145000,
          unit: 'per event',
          description: 'Warm 2700K pin-spots highlighting every auction table and centerpiece.',
        },
        {
          id: 'sommelier-bar',
          name: 'Champagne Tower & Sommelier Hour',
          priceCents: 180000,
          unit: 'per event',
          description: 'VIP patron pre-gala vintage reserve pour.',
        },
      ],
      published: true,
      sortOrder: 4,
    })
    .onConflictDoNothing();

  // Seed realistic staff & VIP client accounts
  await db
    .insert(users)
    .values([
      {
        uid: 'seed-admin-gondal',
        email: 'gondalzainab34@gmail.com',
        fullName: 'Zainab Gondal',
        phone: '+1 (415) 555-0101',
        role: 'admin',
        marketingConsent: true,
      },
      {
        uid: 'seed-manager-claire',
        email: 'manager@eventhall.studio',
        fullName: 'Claire Moreau',
        phone: '+1 (415) 555-0110',
        role: 'manager',
        marketingConsent: false,
      },
      {
        uid: 'seed-coord-julian',
        email: 'coordinator@eventhall.studio',
        fullName: 'Julian Hawthorne',
        phone: '+1 (415) 555-0114',
        role: 'coordinator',
        marketingConsent: false,
      },
      {
        uid: 'seed-client-elena',
        email: 'elena.rostova@example.com',
        fullName: 'Elena Rostova',
        phone: '+1 (415) 555-0148',
        role: 'customer',
        marketingConsent: true,
      },
      {
        uid: 'seed-client-aurelia',
        email: 'events@aureliacapital.example',
        fullName: 'Marcus Vance',
        phone: '+1 (415) 555-0180',
        role: 'customer',
        marketingConsent: true,
      },
    ])
    .onConflictDoNothing();

  const today = new Date();
  const plusDays = (days: number) => {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };

  // Seed 10 rich inquiries across all workflow stages (including 2 directly under gondalzainab34@gmail.com)
  const inquirySpecs = [
    {
      referenceCode: 'INQ-2026-1041',
      contactName: 'Elena Rostova',
      contactEmail: 'elena.rostova@example.com',
      contactPhone: '+1 (415) 555-0148',
      eventType: 'Wedding Reception',
      spaceSlug: 'grand-ballroom',
      layoutPreference: 'estate',
      packageSlug: 'grand-estate-wedding',
      selectedAddOnIds: ['floral-atelier', 'string-quartet'],
      eventDate: plusDays(12),
      startTime: '17:00',
      endTime: '23:30',
      guestCount: 220,
      notes: 'Seeking long estate tables with candlelit limestone ambiance and early floral load-in.',
      marketingConsent: false,
      termsAccepted: true,
      status: 'quoted',
      assignedStaffEmail: 'coordinator@eventhall.studio',
      staffNotes: 'Verified catering kitchen access; issued Quote v1 with 48h hold.',
    },
    {
      referenceCode: 'INQ-2026-1042',
      contactName: 'Devon Sterling',
      contactEmail: 'd.sterling@sterlingpartners.example',
      contactPhone: '+1 (415) 555-0192',
      eventType: 'Corporate Summit',
      spaceSlug: 'west-loggia',
      layoutPreference: 'theater',
      packageSlug: 'executive-summit',
      selectedAddOnIds: ['broadcast-kit'],
      eventDate: plusDays(18),
      startTime: '09:00',
      endTime: '17:00',
      guestCount: 140,
      notes: 'Annual partner forum requiring dual lavaliers and fiber uplink for London office.',
      marketingConsent: true,
      termsAccepted: true,
      status: 'new',
      assignedStaffEmail: '',
      staffNotes: '',
    },
    {
      referenceCode: 'INQ-2026-1039',
      contactName: 'Sophia & Liam Chen',
      contactEmail: 'sophia.chen@example.com',
      contactPhone: '+1 (415) 555-0117',
      eventType: 'Milestone Dinner',
      spaceSlug: 'glass-conservatory',
      layoutPreference: 'estate',
      packageSlug: 'signature-celebration',
      selectedAddOnIds: ['sommelier-bar'],
      eventDate: plusDays(25),
      startTime: '18:00',
      endTime: '22:30',
      guestCount: 95,
      notes: 'Anniversary dinner beneath the glasshouse olive trees.',
      marketingConsent: false,
      termsAccepted: true,
      status: 'converted',
      assignedStaffEmail: 'coordinator@eventhall.studio',
      staffNotes: 'Deposit settled; checklist active.',
    },
    {
      referenceCode: 'INQ-2026-1055',
      contactName: 'Zainab Gondal',
      contactEmail: 'gondalzainab34@gmail.com',
      contactPhone: '+1 (415) 555-0101',
      eventType: 'Autumn Architectural Gala',
      spaceSlug: 'grand-ballroom',
      layoutPreference: 'banquet',
      packageSlug: 'philanthropic-black-tie',
      selectedAddOnIds: ['arch-lighting', 'sommelier-bar'],
      eventDate: plusDays(34),
      startTime: '18:00',
      endTime: '23:30',
      guestCount: 260,
      notes: 'Flagship charity dinner & silent auction with champagne welcome reception.',
      marketingConsent: true,
      termsAccepted: true,
      status: 'converted',
      assignedStaffEmail: 'manager@eventhall.studio',
      staffNotes: 'VIP house account; deposit verified and full production run-of-show drafted.',
    },
    {
      referenceCode: 'INQ-2026-1056',
      contactName: 'Zainab Gondal',
      contactEmail: 'gondalzainab34@gmail.com',
      contactPhone: '+1 (415) 555-0101',
      eventType: 'Founder Salon & Tasting',
      spaceSlug: 'terrace-pavilion',
      layoutPreference: 'cocktail',
      packageSlug: 'signature-celebration',
      selectedAddOnIds: ['floral-atelier', 'valet-team'],
      eventDate: plusDays(42),
      startTime: '17:30',
      endTime: '21:30',
      guestCount: 85,
      notes: 'Executive twilight gathering on the stone colonnade with sommelier tasting stations.',
      marketingConsent: true,
      termsAccepted: true,
      status: 'quoted',
      assignedStaffEmail: 'coordinator@eventhall.studio',
      staffNotes: 'Quote v2 issued with twilight colonnade setup; awaiting quote acceptance.',
    },
    {
      referenceCode: 'INQ-2026-1060',
      contactName: 'Priya Kapoor',
      contactEmail: 'priya.kapoor@luminahealth.example',
      contactPhone: '+1 (415) 555-0133',
      eventType: 'Biotech Product Unveiling',
      spaceSlug: 'east-hall',
      layoutPreference: 'theater',
      packageSlug: 'executive-summit',
      selectedAddOnIds: ['broadcast-kit', 'valet-team'],
      eventDate: plusDays(29),
      startTime: '13:00',
      endTime: '20:00',
      guestCount: 150,
      notes: 'Press briefing at 2 PM followed by cocktail demo stations and press interviews.',
      marketingConsent: true,
      termsAccepted: true,
      status: 'reviewing',
      assignedStaffEmail: 'coordinator@eventhall.studio',
      staffNotes: 'Checking loading dock clearance for medical hardware display plinths.',
    },
    {
      referenceCode: 'INQ-2026-1063',
      contactName: 'Henrik & Clara Beaumont',
      contactEmail: 'clara.b@example.com',
      contactPhone: '+1 (415) 555-0177',
      eventType: 'Vow Renewal & Brunch',
      spaceSlug: 'glass-conservatory',
      layoutPreference: 'estate',
      packageSlug: 'signature-celebration',
      selectedAddOnIds: ['floral-atelier'],
      eventDate: plusDays(38),
      startTime: '11:00',
      endTime: '15:30',
      guestCount: 72,
      notes: 'Sunlit morning jazz trio and plated brunch among the olive trees.',
      marketingConsent: false,
      termsAccepted: true,
      status: 'new',
      assignedStaffEmail: '',
      staffNotes: '',
    },
    {
      referenceCode: 'INQ-2026-1068',
      contactName: 'Arthur Pendelton',
      contactEmail: 'apendelton@maritimeguild.example',
      contactPhone: '+1 (415) 555-0129',
      eventType: 'Centennial Awards Banquet',
      spaceSlug: 'grand-ballroom',
      layoutPreference: 'banquet',
      packageSlug: 'philanthropic-black-tie',
      selectedAddOnIds: ['arch-lighting'],
      eventDate: plusDays(52),
      startTime: '18:00',
      endTime: '23:00',
      guestCount: 300,
      notes: '30 rounds of 10 with custom step-and-repeat backdrop in marble foyer.',
      marketingConsent: true,
      termsAccepted: true,
      status: 'new',
      assignedStaffEmail: '',
      staffNotes: '',
    },
    {
      referenceCode: 'INQ-2026-1071',
      contactName: 'Sora Takahashi',
      contactEmail: 'sora@kurokawa-design.example',
      contactPhone: '+1 (415) 555-0155',
      eventType: 'Architectural Monograph Launch',
      spaceSlug: 'west-loggia',
      layoutPreference: 'cocktail',
      packageSlug: 'signature-celebration',
      selectedAddOnIds: ['sommelier-bar'],
      eventDate: plusDays(46),
      startTime: '18:30',
      endTime: '22:00',
      guestCount: 115,
      notes: 'Book signing tables plus curated wine bar inside the Walnut Salon.',
      marketingConsent: false,
      termsAccepted: true,
      status: 'reviewing',
      assignedStaffEmail: 'manager@eventhall.studio',
      staffNotes: 'Requested gallery lighting dimmer profile test.',
    },
  ];

  await db.insert(inquiries).values(inquirySpecs).onConflictDoNothing();

  const allInqs = await db.select().from(inquiries);
  const inqByRef = new Map(allInqs.map((i) => [i.referenceCode, i]));

  const quoteExpiry = new Date(Date.now() + 72 * 60 * 60 * 1000);
  const pastExpiry = new Date(Date.now() - 12 * 60 * 60 * 1000);

  // Quotes (including v1 superseded -> v2 active for Zainab Gondal!)
  const inqElena = inqByRef.get('INQ-2026-1041');
  if (inqElena) {
    await db
      .insert(quotes)
      .values({
        inquiryId: inqElena.id,
        quoteNumber: 'QT-2026-2041-V1',
        version: 1,
        spaceSlug: 'grand-ballroom',
        eventDate: inqElena.eventDate,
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
        expiresAt: quoteExpiry,
        status: 'sent',
        createdByEmail: 'coordinator@eventhall.studio',
      })
      .onConflictDoNothing();
  }

  const inqZainabGala = inqByRef.get('INQ-2026-1055');
  const inqZainabSalon = inqByRef.get('INQ-2026-1056');
  const inqSophia = inqByRef.get('INQ-2026-1039');

  if (inqZainabSalon) {
    await db
      .insert(quotes)
      .values([
        {
          inquiryId: inqZainabSalon.id,
          quoteNumber: 'QT-2026-1056-V1',
          version: 1,
          spaceSlug: 'terrace-pavilion',
          eventDate: inqZainabSalon.eventDate,
          startTime: '17:30',
          endTime: '21:30',
          guestCount: 85,
          lineItems: [
            { label: 'Signature Celebration — Rooftop Terrace Pavilion (6h)', qty: 1, unitPriceCents: 480000, totalCents: 480000 },
            { label: 'In-House White Floral Tablescape', qty: 1, unitPriceCents: 185000, totalCents: 185000 },
          ],
          subtotalCents: 665000,
          serviceFeeCents: 119700,
          taxCents: 66700,
          discountCents: 0,
          totalCents: 851400,
          depositRequiredCents: 255420,
          currency: 'USD',
          termsSnapshot: '30% deposit required within 48h of acceptance.',
          expiresAt: pastExpiry,
          status: 'superseded',
          createdByEmail: 'coordinator@eventhall.studio',
        },
        {
          inquiryId: inqZainabSalon.id,
          quoteNumber: 'QT-2026-1056-V2',
          version: 2,
          spaceSlug: 'terrace-pavilion',
          eventDate: inqZainabSalon.eventDate,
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
          expiresAt: quoteExpiry,
          status: 'sent',
          createdByEmail: 'manager@eventhall.studio',
        },
      ])
      .onConflictDoNothing();
  }

  if (inqZainabGala) {
    await db
      .insert(quotes)
      .values({
        inquiryId: inqZainabGala.id,
        quoteNumber: 'QT-2026-1055-V1',
        version: 1,
        spaceSlug: 'grand-ballroom',
        eventDate: inqZainabGala.eventDate,
        startTime: '18:00',
        endTime: '23:30',
        guestCount: 260,
        lineItems: [
          { label: 'Philanthropic Black-Tie Gala — Grand Ballroom (9h)', qty: 1, unitPriceCents: 1150000, totalCents: 1150000 },
          { label: 'Bespoke Architectural Pin-Spotting', qty: 1, unitPriceCents: 145000, totalCents: 145000 },
          { label: 'Champagne Tower & Sommelier Hour', qty: 1, unitPriceCents: 180000, totalCents: 180000 },
        ],
        subtotalCents: 1475000,
        serviceFeeCents: 265500,
        taxCents: 147943,
        discountCents: 0,
        totalCents: 1888443,
        depositRequiredCents: 660955,
        currency: 'USD',
        termsSnapshot: '35% deposit collected upon confirmation; remaining balance due 14 days before event.',
        expiresAt: quoteExpiry,
        status: 'accepted',
        acceptedAt: new Date(Date.now() - 3 * 86400000),
        acceptedByEmail: 'gondalzainab34@gmail.com',
        createdByEmail: 'manager@eventhall.studio',
      })
      .onConflictDoNothing();
  }

  // Helper to build reservation timestamps cleanly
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

  // Seed 8 diverse reservations across Confirmed, Held, Awaiting Payment, Completed (Historical), Canceled
  const dZainabGala = plusDays(34);
  const dZainabHold = plusDays(49);
  const dSophia = plusDays(25);
  const dJulianna = plusDays(18);
  const dAureliaSummit = plusDays(9);
  const dPast1 = plusDays(-16);
  const dPast2 = plusDays(-34);
  const dCanceled = plusDays(21);

  const tGala = buildTimes(dZainabGala, '18:00', '23:30', 120, 90);
  const tHold = buildTimes(dZainabHold, '14:00', '19:00', 90, 60);
  const tSophia = buildTimes(dSophia, '18:00', '22:30', 90, 60);
  const tJulianna = buildTimes(dJulianna, '17:30', '21:30', 60, 60);
  const tAurelia = buildTimes(dAureliaSummit, '08:30', '17:30', 90, 60);
  const tPast1 = buildTimes(dPast1, '17:00', '23:00', 120, 90);
  const tPast2 = buildTimes(dPast2, '18:00', '22:30', 90, 60);
  const tCanceled = buildTimes(dCanceled, '17:00', '22:00', 90, 60);

  const reservationSpecs = [
    {
      bookingRef: 'EVH-2026-5012',
      inquiryId: inqZainabGala?.id ?? null,
      customerName: 'Zainab Gondal',
      customerEmail: 'gondalzainab34@gmail.com',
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
      policySnapshot: 'Standard 90-day cancellation / 12-month reschedule credit policy. 35% deposit non-refundable inside 30 days.',
      refundStatus: 'none',
      checklist: [
        { id: 'c1', title: 'Settle 35% Gala Deposit', dueLabel: 'Completed', completed: true },
        { id: 'c2', title: 'Approve 26-Table Banquet Floor Plan & Podium Placement', dueLabel: '21 days prior', completed: true },
        { id: 'c3', title: 'Collect String Ensemble COI Certificate', dueLabel: '14 days prior', completed: false },
        { id: 'c4', title: 'Lock Final Guest Count & Dietary Matrix', dueLabel: '10 days prior', completed: false },
        { id: 'c5', title: 'Settle Remaining Balance ($12,274.88)', dueLabel: '14 days prior', completed: false },
      ],
      documents: [
        { id: 'doc-zg-1', title: 'Deposit Receipt — PAY-2026-9901', docType: 'receipt' as const, updatedAt: new Date().toISOString() },
        { id: 'doc-zg-2', title: 'Signed Gala Venue Agreement (QT-2026-1055-V1)', docType: 'contract' as const, updatedAt: new Date().toISOString() },
        { id: 'doc-zg-3', title: 'Grand Ballroom 260-Guest Banquet CAD Plan', docType: 'floorplan' as const, updatedAt: new Date().toISOString() },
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
      allocSlugs: ['grand-ballroom', 'east-hall', 'west-loggia'],
      allocType: 'confirmed',
      activeAlloc: true,
    },
    {
      bookingRef: 'EVH-2026-5018',
      customerName: 'Zainab Gondal',
      customerEmail: 'gondalzainab34@gmail.com',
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
      holdExpiresAt: new Date(Date.now() + 39 * 3600000),
      totalCents: 718200,
      depositDueCents: 215460,
      depositPaidCents: 0,
      balanceDueCents: 718200,
      balanceDueDate: plusDays(35),
      policySnapshot: '48-hour courtesy hold on Botanical Conservatory; 30% deposit secures final confirmation.',
      refundStatus: 'none',
      checklist: [
        { id: 'h1', title: 'Complete Deposit Checkout Before 48h Hold Expiry', dueLabel: 'Urgent · < 40h', completed: false },
        { id: 'h2', title: 'Confirm Two Parallel Garden Estate Table Setup', dueLabel: '21 days prior', completed: false },
      ],
      documents: [
        { id: 'doc-zh-1', title: 'Courtesy Hold Summary — EVH-2026-5018', docType: 'contract' as const, updatedAt: new Date().toISOString() },
      ],
      runOfShow: DEFAULT_RUN_OF_SHOW.slice(0, 4),
      vendors: DEFAULT_VENDORS.slice(0, 2),
      guestDetails: {
        invitedCount: 120,
        confirmedRsvp: 88,
        declinedRsvp: 6,
        tablesPlanned: 2,
        dietaryCounts: {
          standard: 62,
          vegetarian: 14,
          vegan: 7,
          glutenFree: 5,
          kosherHalal: 0,
          allergyNotes: 'Shellfish-free welcome canapés requested.',
        },
      },
      allocSlugs: ['glass-conservatory'],
      allocType: 'hold',
      activeAlloc: true,
    },
    {
      bookingRef: 'EVH-2026-4091',
      inquiryId: inqSophia?.id ?? null,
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
      policySnapshot: 'Standard 90-day cancellation / 12-month reschedule credit policy.',
      refundStatus: 'none',
      checklist: [
        { id: 'c1', title: 'Approve Conservatory Estate Floor Plan', dueLabel: '21 days prior', completed: true },
        { id: 'c2', title: 'Submit Caterer Certificate of Insurance', dueLabel: '14 days prior', completed: false },
      ],
      documents: [
        { id: 'doc1', title: 'Deposit Receipt — EVH-2026-4091', docType: 'receipt' as const, updatedAt: new Date().toISOString() },
      ],
      runOfShow: DEFAULT_RUN_OF_SHOW,
      vendors: DEFAULT_VENDORS,
      guestDetails: DEFAULT_GUEST_DETAILS,
      allocSlugs: ['glass-conservatory'],
      allocType: 'confirmed',
      activeAlloc: true,
    },
    {
      bookingRef: 'EVH-2026-4095',
      customerName: 'Julianna Mercer',
      customerEmail: 'j.mercer@example.com',
      spaceSlug: 'terrace-pavilion',
      eventType: 'Engagement Cocktail',
      layoutPreference: 'cocktail',
      guestCount: 110,
      eventDate: dJulianna,
      startTime: '17:30',
      endTime: '21:30',
      eventStartUtc: tJulianna.startUtc,
      eventEndUtc: tJulianna.endUtc,
      bufferedStartUtc: tJulianna.bufStart,
      bufferedEndUtc: tJulianna.bufEnd,
      venueTimezone: 'America/Los_Angeles',
      status: 'held',
      holdExpiresAt: new Date(Date.now() + 18 * 3600000),
      totalCents: 618000,
      depositDueCents: 185400,
      depositPaidCents: 0,
      balanceDueCents: 618000,
      balanceDueDate: plusDays(10),
      policySnapshot: '48-hour courtesy hold; deposit required prior to expiry.',
      refundStatus: 'none',
      checklist: [{ id: 'h1', title: 'Complete Deposit Checkout Before Hold Expiry', dueLabel: '< 18h left', completed: false }],
      documents: [],
      runOfShow: DEFAULT_RUN_OF_SHOW.slice(2, 6),
      vendors: [],
      guestDetails: null,
      allocSlugs: ['terrace-pavilion'],
      allocType: 'hold',
      activeAlloc: true,
    },
    {
      bookingRef: 'EVH-2026-4104',
      customerName: 'Marcus Vance · Aurelia Capital',
      customerEmail: 'events@aureliacapital.example',
      spaceSlug: 'west-loggia',
      eventType: 'Annual Partner Forum',
      layoutPreference: 'theater',
      guestCount: 155,
      eventDate: dAureliaSummit,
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
      refundStatus: 'none',
      checklist: [
        { id: 'a1', title: 'Verify 10 Gbps Broadcast VLAN & Stage Lighting', dueLabel: 'Done', completed: true },
        { id: 'a2', title: 'Confirm Valet Arrival List', dueLabel: 'Done', completed: true },
      ],
      documents: [
        { id: 'doc-ac-1', title: 'Paid in Full Receipt — PAY-2026-8840', docType: 'receipt' as const, updatedAt: new Date().toISOString() },
      ],
      runOfShow: DEFAULT_RUN_OF_SHOW,
      vendors: DEFAULT_VENDORS,
      guestDetails: {
        invitedCount: 165,
        confirmedRsvp: 155,
        declinedRsvp: 10,
        tablesPlanned: 14,
        dietaryCounts: {
          standard: 110,
          vegetarian: 25,
          vegan: 10,
          glutenFree: 8,
          kosherHalal: 2,
          allergyNotes: 'Executive panel stage water & espresso bar setup.',
        },
      },
      allocSlugs: ['west-loggia', 'grand-ballroom'],
      allocType: 'confirmed',
      activeAlloc: true,
    },
    {
      bookingRef: 'EVH-2026-3910',
      customerName: 'Camille & Henrik Lindholm',
      customerEmail: 'camille.lindholm@example.com',
      spaceSlug: 'grand-ballroom',
      eventType: 'Autumn Wedding Reception',
      layoutPreference: 'estate',
      guestCount: 240,
      eventDate: dPast1,
      startTime: '17:00',
      endTime: '23:00',
      eventStartUtc: tPast1.startUtc,
      eventEndUtc: tPast1.endUtc,
      bufferedStartUtc: tPast1.bufStart,
      bufferedEndUtc: tPast1.bufEnd,
      venueTimezone: 'America/Los_Angeles',
      status: 'completed',
      holdExpiresAt: null,
      totalCents: 1645000,
      depositDueCents: 575750,
      depositPaidCents: 1645000,
      balanceDueCents: 0,
      balanceDueDate: plusDays(-30),
      policySnapshot: 'Grand Estate Wedding final settlement completed.',
      refundStatus: 'none',
      checklist: [{ id: 'p1', title: 'Post-event inspection & final receipt dispatched', dueLabel: 'Closed', completed: true }],
      documents: [{ id: 'doc-cl-1', title: 'Final Settled Statement — EVH-2026-3910', docType: 'receipt' as const, updatedAt: new Date().toISOString() }],
      runOfShow: DEFAULT_RUN_OF_SHOW,
      vendors: DEFAULT_VENDORS,
      guestDetails: DEFAULT_GUEST_DETAILS,
      allocSlugs: ['grand-ballroom', 'east-hall', 'west-loggia'],
      allocType: 'confirmed',
      activeAlloc: false,
    },
    {
      bookingRef: 'EVH-2026-3844',
      customerName: 'Dr. Olivier Laurent',
      customerEmail: 'o.laurent@institute.example',
      spaceSlug: 'east-hall',
      eventType: 'Chamber Music Soirée',
      layoutPreference: 'theater',
      guestCount: 145,
      eventDate: dPast2,
      startTime: '18:00',
      endTime: '22:30',
      eventStartUtc: tPast2.startUtc,
      eventEndUtc: tPast2.endUtc,
      bufferedStartUtc: tPast2.bufStart,
      bufferedEndUtc: tPast2.bufEnd,
      venueTimezone: 'America/Los_Angeles',
      status: 'completed',
      holdExpiresAt: null,
      totalCents: 682000,
      depositDueCents: 204600,
      depositPaidCents: 682000,
      balanceDueCents: 0,
      balanceDueDate: plusDays(-48),
      policySnapshot: 'Signature Celebration completed.',
      refundStatus: 'none',
      checklist: [{ id: 'p2', title: 'Acoustic stage strike verified', dueLabel: 'Closed', completed: true }],
      documents: [],
      runOfShow: DEFAULT_RUN_OF_SHOW,
      vendors: [],
      guestDetails: null,
      allocSlugs: ['east-hall', 'grand-ballroom'],
      allocType: 'confirmed',
      activeAlloc: false,
    },
    {
      bookingRef: 'EVH-2026-4022',
      customerName: 'Veronica Hale',
      customerEmail: 'v.hale@atelierhale.example',
      spaceSlug: 'east-hall',
      eventType: 'Winter Solstice Dinner',
      layoutPreference: 'banquet',
      guestCount: 130,
      eventDate: dCanceled,
      startTime: '17:00',
      endTime: '22:00',
      eventStartUtc: tCanceled.startUtc,
      eventEndUtc: tCanceled.endUtc,
      bufferedStartUtc: tCanceled.bufStart,
      bufferedEndUtc: tCanceled.bufEnd,
      venueTimezone: 'America/Los_Angeles',
      status: 'canceled',
      holdExpiresAt: null,
      totalCents: 740000,
      depositDueCents: 222000,
      depositPaidCents: 222000,
      balanceDueCents: 0,
      balanceDueDate: plusDays(7),
      policySnapshot: '90-day cancellation qualifies for 50% deposit refund via Manager authorization.',
      cancellationReason: 'Host relocated celebration overseas; requesting 50% partial deposit refund.',
      refundStatus: 'pending',
      checklist: [],
      documents: [],
      runOfShow: [],
      vendors: [],
      guestDetails: null,
      allocSlugs: [],
      allocType: 'confirmed',
      activeAlloc: false,
    },
  ];

  for (const spec of reservationSpecs) {
    const { allocSlugs, allocType, activeAlloc, ...resValues } = spec;
    const [existing] = await db
      .select({ id: reservations.id })
      .from(reservations)
      .where(eq(reservations.bookingRef, spec.bookingRef));

    let resId = existing?.id;
    if (!resId) {
      const [inserted] = await db.insert(reservations).values(resValues).returning();
      resId = inserted?.id;
      if (resId && allocSlugs.length > 0) {
        await db.insert(allocations).values(
          allocSlugs.map((slug) => ({
            resourceSlug: slug,
            reservationId: resId,
            allocationType: allocType,
            eventDate: spec.eventDate,
            bufferedStartUtc: spec.bufferedStartUtc,
            bufferedEndUtc: spec.bufferedEndUtc,
            active: activeAlloc,
            expiresAt: spec.holdExpiresAt,
            createdByEmail: 'system@eventhall.studio',
          })),
        );
      }
    } else {
      // Backfill new planning columns on pre-existing seeded records
      await db
        .update(reservations)
        .set({
          runOfShow: spec.runOfShow,
          vendors: spec.vendors,
          guestDetails: spec.guestDetails,
        })
        .where(eq(reservations.id, resId));
    }
  }

  // Re-fetch reservations for payment & change request linkage
  const allRes = await db.select().from(reservations);
  const resByRef = new Map(allRes.map((r) => [r.bookingRef, r]));

  const paymentSpecs = [
    {
      bookingRef: 'EVH-2026-5012',
      providerRef: 'PAY-2026-9901',
      amountCents: 660955,
      currency: 'USD',
      paymentType: 'deposit',
      status: 'succeeded',
      idempotencyKey: 'seed-pay-5012-dep',
    },
    {
      bookingRef: 'EVH-2026-4091',
      providerRef: 'PAY-2026-8812',
      amountCents: 238136,
      currency: 'USD',
      paymentType: 'deposit',
      status: 'succeeded',
      idempotencyKey: 'seed-pay-4091-dep',
    },
    {
      bookingRef: 'EVH-2026-4104',
      providerRef: 'PAY-2026-8840',
      amountCents: 1142000,
      currency: 'USD',
      paymentType: 'deposit',
      status: 'succeeded',
      idempotencyKey: 'seed-pay-4104-full',
    },
    {
      bookingRef: 'EVH-2026-3910',
      providerRef: 'PAY-2026-7701',
      amountCents: 575750,
      currency: 'USD',
      paymentType: 'deposit',
      status: 'succeeded',
      idempotencyKey: 'seed-pay-3910-dep',
    },
    {
      bookingRef: 'EVH-2026-3910',
      providerRef: 'PAY-2026-7890',
      amountCents: 1069250,
      currency: 'USD',
      paymentType: 'balance',
      status: 'succeeded',
      idempotencyKey: 'seed-pay-3910-bal',
    },
    {
      bookingRef: 'EVH-2026-3844',
      providerRef: 'PAY-2026-7512',
      amountCents: 682000,
      currency: 'USD',
      paymentType: 'deposit',
      status: 'succeeded',
      idempotencyKey: 'seed-pay-3844-full',
    },
    {
      bookingRef: 'EVH-2026-4022',
      providerRef: 'PAY-2026-8410',
      amountCents: 222000,
      currency: 'USD',
      paymentType: 'deposit',
      status: 'succeeded',
      idempotencyKey: 'seed-pay-4022-dep',
    },
    {
      bookingRef: 'EVH-2026-4095',
      providerRef: 'PAY-2026-9014-FAIL',
      amountCents: 185400,
      currency: 'USD',
      paymentType: 'deposit',
      status: 'failed',
      idempotencyKey: 'seed-pay-4095-fail',
    },
  ];

  for (const ps of paymentSpecs) {
    const resRow = resByRef.get(ps.bookingRef);
    if (!resRow) continue;
    await db
      .insert(payments)
      .values({
        reservationId: resRow.id,
        providerRef: ps.providerRef,
        amountCents: ps.amountCents,
        currency: ps.currency,
        paymentType: ps.paymentType,
        status: ps.status,
        idempotencyKey: ps.idempotencyKey,
      })
      .onConflictDoNothing();
  }

  // Pending Change Requests for Admin Review + Customer History
  const sophiaRes = resByRef.get('EVH-2026-4091');
  const zainabRes = resByRef.get('EVH-2026-5012');
  const existingCrs = await db.select({ value: count() }).from(changeRequests);
  if (Number(existingCrs[0]?.value ?? 0) === 0) {
    if (sophiaRes) {
      await db.insert(changeRequests).values({
        reservationId: sophiaRes.id,
        requestedByEmail: 'sophia.chen@example.com',
        proposedSpaceSlug: 'glass-conservatory',
        proposedDate: plusDays(26),
        proposedStartTime: '17:30',
        proposedEndTime: '22:30',
        proposedGuestCount: 112,
        notes: 'Family traveling from Vancouver arrives a day later; requesting +17 guests.',
        status: 'pending',
      });
    }
    if (zainabRes) {
      await db.insert(changeRequests).values({
        reservationId: zainabRes.id,
        requestedByEmail: 'gondalzainab34@gmail.com',
        proposedSpaceSlug: 'grand-ballroom',
        proposedDate: dZainabGala,
        proposedStartTime: '17:30',
        proposedEndTime: '23:30',
        proposedGuestCount: 275,
        notes: 'Adding 15 patron VIP seats; approved earlier load-in by Manager.',
        status: 'approved',
        reviewedByEmail: 'manager@eventhall.studio',
      });
    }
  }

  // Extra Tour Requests
  await db
    .insert(tourRequests)
    .values([
      {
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
      },
      {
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
      },
      {
        referenceCode: 'TOUR-2026-315',
        contactName: 'Isabella Rossi',
        contactEmail: 'isabella@rossifoundation.example',
        contactPhone: '+1 (415) 555-0141',
        spaceSlug: 'terrace-pavilion',
        preferredDate: plusDays(5),
        preferredTime: '16:45',
        eventType: 'Twilight Patron Cocktail',
        notes: 'Evaluating golden-hour sightlines on the colonnade.',
        status: 'pending',
      },
    ])
    .onConflictDoNothing();

  // Extra Audit Events & Transactional Outbox Notices for gondalzainab34@gmail.com and Staff
  const existingAudits = await db.select({ value: count() }).from(auditEvents);
  if (Number(existingAudits[0]?.value ?? 0) < 4) {
    await db.insert(auditEvents).values([
      {
        actorEmail: 'gondalzainab34@gmail.com',
        actorRole: 'customer',
        entityType: 'reservation',
        entityId: 'EVH-2026-5012',
        action: 'reservation_confirmed_via_payment',
        reason: '35% Gala deposit settled cleanly (PAY-2026-9901).',
        beforeJson: { status: 'held' },
        afterJson: { status: 'confirmed', depositPaidCents: 660955 },
      },
      {
        actorEmail: 'manager@eventhall.studio',
        actorRole: 'manager',
        entityType: 'quote',
        entityId: 'QT-2026-1056-V2',
        action: 'quote_issued',
        reason: 'Applied $500 Executive Patron courtesy credit on Terrace Salon quote.',
        beforeJson: { version: 1 },
        afterJson: { version: 2, totalCents: 923028 },
      },
      {
        actorEmail: 'payment-webhook',
        actorRole: 'system',
        entityType: 'payment',
        entityId: 'PAY-2026-9014-FAIL',
        action: 'payment_failed_within_hold',
        reason: 'Card authorization declined; 48h hold EVH-2026-4095 remains intact for retry.',
      },
    ]);

    await db.insert(outboxEvents).values([
      {
        eventType: 'reservation.confirmed',
        recipientEmail: 'gondalzainab34@gmail.com',
        subject: 'Reservation Confirmed (EVH-2026-5012) — Grand Limestone Ballroom',
        payloadJson: { bookingRef: 'EVH-2026-5012', receiptRef: 'PAY-2026-9901' },
        status: 'dispatched',
      },
      {
        eventType: 'quote.issued',
        recipientEmail: 'gondalzainab34@gmail.com',
        subject: 'Updated Quote QT-2026-1056-V2 Ready for Founder Salon & Tasting',
        payloadJson: { quoteNumber: 'QT-2026-1056-V2', totalCents: 923028 },
        status: 'dispatched',
      },
      {
        eventType: 'reservation.held',
        recipientEmail: 'gondalzainab34@gmail.com',
        subject: '48-Hour Courtesy Hold Active (EVH-2026-5018) — Botanical Conservatory',
        payloadJson: { bookingRef: 'EVH-2026-5018', depositDueCents: 215460 },
        status: 'dispatched',
      },
    ]);
  }
}
