import type { DiscoveryCard, SearchMode } from "../types";

export const GOAT_EMBLEM_URL = "/src/assets/images/goat_fullbody_transparent.png";

export const ADSENSE_CONFIG = {
  client: "ca-pub-3574808366120506",
  // Add a numeric Display Ad Unit ID from AdSense -> Ads -> By ad unit to render manual inline units
  slotId: "",
} as const;

export const ADMOB_CONFIG = {
  appId: "ca-app-pub-3574808366120506~8335480428",
  bannerUnitId: "ca-app-pub-3574808366120506/8063951446",
  firstAfterIndex: 4, // after the 5th result
  interval: 6, // then every 6 results
  maxSlots: 3,
} as const;

export const SEARCH_MODES: Array<{
  id: SearchMode;
  label: string;
  shortHint: string;
}> = [
  { id: "all", label: "All", shortHint: "Web results and collapsible overview" },
  { id: "images", label: "Images", shortHint: "Photos and illustrations from the web" },
  { id: "videos", label: "Videos", shortHint: "Playable video results" },
  { id: "news", label: "News", shortHint: "Latest headlines and reporting" },
  { id: "books", label: "Books", shortHint: "Published books and editions" },
  { id: "goat", label: "Goat Facts", shortHint: "Goats & all-time legends" },
];

export interface SponsorAd {
  id: string;
  sponsor: string;
  domain: string;
  headline: string;
  copy: string;
  ctaLabel: string;
  category: string;
  details: string;
  promoCode?: string;
  imageUrl: string;
  imageAlt: string;
  featured?: boolean;
}

export const SPONSOR_ADS: SponsorAd[] = [
  {
    id: "ridge-merino",
    sponsor: "Ridge Trail Gear",
    domain: "ridgetrail.example",
    headline: "Built for high ridges and quiet mornings",
    copy: "Lightweight alpine shells, weatherproof packs, and merino layers engineered to move with you above the treeline.",
    ctaLabel: "Explore collection",
    category: "Outdoors",
    details:
      "Save 15% on your first alpine shell or trail pack. Free shipping and lifetime seam repair included on every Ridge Trail garment.",
    promoCode: "GOAT15",
    imageUrl: "/src/assets/images/topic_alpine_goats_1797838757503.jpg",
    imageAlt: "White mountain goat standing on a rugged granite alpine ridge above misty peaks",
    featured: true,
  },
  {
    id: "vallee-fromagerie",
    sponsor: "Vallée Fromagerie",
    domain: "valleefromage.example",
    headline: "Small-batch aged chèvre, shipped chilled",
    copy: "Monthly tasting boxes of ash-ripened goat cheeses sourced directly from family creameries.",
    ctaLabel: "View box",
    category: "Food & Drink",
    details:
      "Receive three seasonal wedges each month with tasting cards and pairing notes. Pause or cancel anytime with no commitment.",
    promoCode: "CHEVRE10",
    imageUrl: "/src/assets/images/topic_dairy_craft_1797838757000.jpg",
    imageAlt: "Wheel of aged artisan goat cheese sliced on a slate board with thyme",
  },
  {
    id: "tempo-athletics",
    sponsor: "Tempo Track Club",
    domain: "tempotrack.example",
    headline: "Track every split with calm precision",
    copy: "Minimal running logs, race planning calendars, and training blocks designed without noisy social feeds.",
    ctaLabel: "Learn more",
    category: "Fitness",
    details:
      "Try Tempo Pro free for 30 days. Sync GPS watches automatically and keep a clean, ad-free archive of every season.",
    promoCode: "PEAK30",
    imageUrl: "/src/assets/images/topic_sports_legends_1797838755213.jpg",
    imageAlt: "Empty athletic running track curving around green turf in early morning fog",
  },
];

// Kept for backward compatibility if needed elsewhere
export const DISCOVERY_CARDS: DiscoveryCard[] = [];
