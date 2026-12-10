import type {
  GuestRsvpSummary,
  PackageAddOn,
  RunOfShowItem,
  SpaceLayoutOption,
  VendorRecord,
} from '../db/schema.ts';

export interface SeedSpaceSpec {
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

export interface SeedGallerySpec {
  title: string;
  category: string;
  spaceSlug: string;
  spaceName: string;
  imageUrl: string;
  altText: string;
  caption: string;
  photoCredit: string;
  sortOrder: number;
  published: boolean;
}

export interface SeedPackageSpec {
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

export interface SeedFaqSpec {
  category: string;
  question: string;
  answer: string;
  sortOrder: number;
  published: boolean;
}

export interface SeedTestimonialSpec {
  quote: string;
  authorName: string;
  authorRole: string;
  eventType: string;
  outcomeNote: string;
  published: boolean;
}

export const DEFAULT_RUN_OF_SHOW: RunOfShowItem[] = [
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

export const DEFAULT_VENDORS: VendorRecord[] = [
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

export const DEFAULT_GUEST_DETAILS: GuestRsvpSummary = {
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

export const INITIAL_SPACES: SeedSpaceSpec[] = [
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
];

export const INITIAL_GALLERY_ITEMS: SeedGallerySpec[] = [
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
];

export const INITIAL_PACKAGES: SeedPackageSpec[] = [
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
];

export const PHILANTHROPIC_PACKAGE: SeedPackageSpec = {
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
};

export const ALL_PACKAGES: SeedPackageSpec[] = [...INITIAL_PACKAGES, PHILANTHROPIC_PACKAGE];

export const INITIAL_FAQS: SeedFaqSpec[] = [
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
];

export const INITIAL_TESTIMONIALS: SeedTestimonialSpec[] = [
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
];
