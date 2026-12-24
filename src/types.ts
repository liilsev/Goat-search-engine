export type SearchMode = "all" | "images" | "videos" | "news" | "books" | "goat";

export interface SearchSource {
  id: number;
  url: string;
  title: string;
  domain: string;
  pathLabel: string;
  snippet?: string;
  sourceType?: "web" | "news" | "reference";
  publishedAt?: string;
  publisher?: string;
  thumbnailUrl?: string;
}

export interface ImageResult {
  id: number;
  title: string;
  url: string;
  thumbUrl: string;
  domain: string;
  width?: number;
  height?: number;
}

export interface VideoResult {
  id: number;
  title: string;
  url: string;
  thumbUrl?: string;
  channel: string;
  duration?: string;
  views?: string;
  snippet?: string;
}

export interface BookResult {
  id: number;
  title: string;
  authors: string[];
  year?: number;
  coverUrl?: string;
  url: string;
  editionCount?: number;
  hasFullText?: boolean;
}

export type DevicePlatform = "android" | "ios" | "windows" | "other";

export interface AppStoreResult {
  id: string;
  name: string;
  developer?: string;
  store: string;
  url: string;
  iconUrl?: string;
  rating?: number;
  price?: string;
  packageId?: string;
}

export interface SearchResultPayload {
  query: string;
  mode: SearchMode;
  page: number;
  hasNextPage: boolean;
  answer: string;
  sources: SearchSource[];
  images: ImageResult[];
  videos: VideoResult[];
  books: BookResult[];
  apps: AppStoreResult[];
  searchQueries: string[];
  relatedQueries: string[];
}

export interface FollowUpEntry {
  id: string;
  query: string;
  mode: SearchMode;
  page: number;
  hasNextPage: boolean;
  answer: string;
  sources: SearchSource[];
  images: ImageResult[];
  videos: VideoResult[];
  books: BookResult[];
  apps: AppStoreResult[];
  relatedQueries: string[];
  searchQueries: string[];
  elapsedMs: number;
  timestamp: number;
}

export interface BookmarkItem {
  id: string;
  title: string;
  url: string;
  domain: string;
  query?: string;
  savedAt: number;
}

export interface HistoryItem {
  id: string;
  query: string;
  mode: SearchMode;
  timestamp: number;
}

export interface DiscoveryCard {
  id: string;
  category: string;
  meta: string;
  title: string;
  description: string;
  query: string;
  mode: SearchMode;
  imageUrl: string;
  imageAlt: string;
}
