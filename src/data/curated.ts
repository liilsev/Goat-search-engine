import type { DiscoveryCard, SearchMode } from "../types";

export const GOAT_EMBLEM_URL = "/src/assets/images/goat_fullbody_transparent.png";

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

// Kept for backward compatibility if needed elsewhere
export const DISCOVERY_CARDS: DiscoveryCard[] = [];
