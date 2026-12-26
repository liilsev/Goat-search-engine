import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Moon,
  Play,
  RotateCw,
  Search,
  Send,
  Smartphone,
  Sun,
  X,
} from "lucide-react";
import { ADMOB_CONFIG, SEARCH_MODES, SPONSOR_ADS } from "../data/curated";
import { GoatLogo } from "./GoatLogo";
import { InlineAdSlot } from "./InlineAdSlot";
import { SponsoredResult } from "./SponsoredResult";
import type {
  DevicePlatform,
  FollowUpEntry,
  ImageResult,
  SearchMode,
  SearchSource,
  VideoResult,
} from "../types";
import type { DrawerTab } from "./SavedDrawer";
import { RichAnswer } from "./RichAnswer";

const LINK_BLUE = "text-[#1a56db] dark:text-[#8ab4f8] hover:underline underline-offset-2";

const getProxiedImageUrl = (rawUrl?: string): string => {
  if (!rawUrl) return "";
  if (/^https?:\/\//i.test(rawUrl)) {
    return `/api/img?url=${encodeURIComponent(rawUrl)}`;
  }
  return rawUrl;
};

const getVideoEmbedUrl = (rawUrl: string): string | null => {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\.|^m\./, "").toLowerCase();

    if (host === "youtube.com" || host === "youtube-nocookie.com") {
      if (parsed.pathname === "/watch") {
        const id = parsed.searchParams.get("v");
        return id ? `https://www.youtube.com/embed/${id}?autoplay=1&rel=0&modestbranding=1` : null;
      }
      const shortsMatch = parsed.pathname.match(/^\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{6,})/);
      if (shortsMatch) {
        return `https://www.youtube.com/embed/${shortsMatch[1]}?autoplay=1&rel=0&modestbranding=1`;
      }
    }
    if (host === "youtu.be") {
      const id = parsed.pathname.replace(/^\//, "").split("/")[0];
      return id ? `https://www.youtube.com/embed/${id}?autoplay=1&rel=0&modestbranding=1` : null;
    }
    if (host === "dailymotion.com") {
      const dmMatch = parsed.pathname.match(/\/video\/([A-Za-z0-9]+)/);
      if (dmMatch) return `https://www.dailymotion.com/embed/video/${dmMatch[1]}?autoplay=1`;
    }
    if (host === "dai.ly") {
      const id = parsed.pathname.replace(/^\//, "").split("/")[0];
      return id ? `https://www.dailymotion.com/embed/video/${id}?autoplay=1` : null;
    }
    if (host === "vimeo.com") {
      const vimeoMatch = parsed.pathname.match(/^\/(\d+)/);
      if (vimeoMatch) return `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1`;
    }
    if (host === "archive.org") {
      const archMatch = parsed.pathname.match(/^\/details\/([^/]+)/);
      if (archMatch) return `https://archive.org/embed/${encodeURIComponent(archMatch[1])}`;
    }
    if (host === "tiktok.com") {
      const ttMatch = parsed.pathname.match(/\/video\/(\d+)/);
      if (ttMatch) return `https://www.tiktok.com/embed/v2/${ttMatch[1]}`;
    }
    return null;
  } catch {
    return null;
  }
};

const getDeviceLabel = (device: DevicePlatform): string => {
  if (device === "android") return "Android";
  if (device === "ios") return "iPhone / iPad";
  if (device === "windows") return "Windows";
  return "All devices";
};

interface ResultsViewProps {
  activeQuery: string;
  mode: SearchMode;
  device: DevicePlatform;
  onSearch: (query: string, mode?: SearchMode) => void;
  onModeChange: (mode: SearchMode) => void;
  onLoadMore: () => void;
  onFollowUp: (question: string) => void;
  onGoHome: () => void;
  entries: FollowUpEntry[];
  isLoading: boolean;
  isLoadingMore: boolean;
  isFollowUpLoading: boolean;
  error: string | null;
  onRetry: () => void;
  bookmarkedUrls: Set<string>;
  onToggleBookmark: (source: SearchSource, queryContext: string) => void;
  bookmarkCount: number;
  onOpenLibrary: (tab: DrawerTab) => void;
  onOpenWallpaper: () => void;
  onCopyAnswer: (text: string) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export const ResultsView: React.FC<ResultsViewProps> = ({
  activeQuery,
  mode,
  device,
  onSearch,
  onModeChange,
  onLoadMore,
  onFollowUp,
  onGoHome,
  entries,
  isLoading,
  isLoadingMore,
  isFollowUpLoading,
  error,
  onRetry,
  bookmarkedUrls,
  onToggleBookmark,
  bookmarkCount,
  onOpenLibrary,
  onOpenWallpaper,
  onCopyAnswer,
  isDark,
  onToggleTheme,
}) => {
  const [highlightedSourceId, setHighlightedSourceId] = useState<number>(0);
  const [searchDraft, setSearchDraft] = useState(activeQuery);
  const [followUpText, setFollowUpText] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [aiExpanded, setAiExpanded] = useState(false);
  const [appsExpanded, setAppsExpanded] = useState(false);
  const [imagesInlineOpen, setImagesInlineOpen] = useState(true);
  const [videosInlineOpen, setVideosInlineOpen] = useState(true);
  const [webResultsOpen, setWebResultsOpen] = useState(true);
  const [resultFilter, setResultFilter] = useState<"all" | "web" | "news" | "reference">("all");
  const [activeImage, setActiveImage] = useState<ImageResult | null>(null);
  const [activeVideo, setActiveVideo] = useState<VideoResult | null>(null);
  const [failedMedia, setFailedMedia] = useState<Record<string, boolean>>({});
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const videoCardRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSearchDraft(activeQuery);
  }, [activeQuery]);

  useEffect(() => {
    setAiExpanded(false);
    setAppsExpanded(false);
    setImagesInlineOpen(true);
    setVideosInlineOpen(true);
    setWebResultsOpen(true);
    setResultFilter("all");
    setActiveImage(null);
    setActiveVideo(null);
    setFailedMedia({});
  }, [activeQuery, mode]);

  const getVideoDomain = (rawUrl: string): string => {
    try {
      return new URL(rawUrl).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (activeVideo) setActiveVideo(null);
        else if (activeImage) setActiveImage(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeImage, activeVideo]);

  const primaryEntry = entries[0] ?? null;
  const latestEntry = entries[entries.length - 1] ?? null;
  const railAd = SPONSOR_ADS[0];

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || !primaryEntry?.hasNextPage || isLoading || isLoadingMore) return;

    const observer = new IntersectionObserver(
      (observerEntries) => {
        if (observerEntries.some((item) => item.isIntersecting)) {
          onLoadMore();
        }
      },
      { rootMargin: "420px" }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [primaryEntry?.hasNextPage, isLoading, isLoadingMore, onLoadMore, entries.length]);

  const handleCopy = (entry: FollowUpEntry) => {
    onCopyAnswer(entry.answer);
    setCopiedId(entry.id);
    window.setTimeout(() => setCopiedId((prev) => (prev === entry.id ? null : prev)), 1800);
  };

  const handleFollowUpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = followUpText.trim();
    if (!cleaned || isFollowUpLoading || isLoading) return;
    setFollowUpText("");
    setAiExpanded(true);
    onFollowUp(cleaned);
  };

  const handleHeaderSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = searchDraft.trim();
    if (!cleaned) {
      searchInputRef.current?.focus();
      return;
    }
    searchInputRef.current?.blur();
    onSearch(cleaned, mode);
  };

  const getAiPreviewLine = (markdown: string): string => {
    const plain = markdown
      .replace(/[#>*_`[\]()]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return plain.length > 150 ? `${plain.slice(0, 150).trim()}…` : plain;
  };

  const isVisualVertical = mode === "images" || mode === "books";
  const resultCount =
    mode === "images"
      ? primaryEntry?.images.length ?? 0
      : mode === "videos"
        ? primaryEntry?.videos.length ?? 0
        : mode === "books"
          ? primaryEntry?.books.length ?? 0
          : primaryEntry?.sources.length ?? 0;

  return (
    <div className="glass-canvas flex flex-col text-ink">
      {/* Compact Frosted Blur-Glass Header — Logo, Search Bar, Theme & Saved */}
      <header className="sticky top-0 z-40 glass-bar">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2.5 sm:py-0 sm:h-16 flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-4 gap-y-2.5">
          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex items-center gap-2.5 shrink-0 cursor-pointer group order-1"
            aria-label="Back to Goat Search home"
          >
            <GoatLogo className="w-9 h-9" fallbackIconClassName="w-6 h-6" />
            <span className="font-serif-editorial text-xl font-bold tracking-tight text-accent group-hover:text-accent-hover transition-colors whitespace-nowrap">
              Goat Search
            </span>
          </button>

          <form
            onSubmit={handleHeaderSearchSubmit}
            role="search"
            aria-label="Search the web"
            className="order-3 sm:order-2 w-full sm:flex-1 sm:max-w-xl"
          >
            <div className="flex items-center gap-2 glass-input rounded-full pl-4 pr-1.5 py-1">
              <Search className="w-4 h-4 text-ink-subtle shrink-0" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="search"
                enterKeyHint="search"
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                placeholder="Search Goat Search…"
                aria-label="Search query"
                className="flex-1 min-w-0 bg-transparent text-[16px] sm:text-sm text-ink placeholder:text-ink-subtle focus:outline-none py-1 [&::-webkit-search-cancel-button]:hidden"
              />
              {searchDraft && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchDraft("");
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="p-1.5 rounded-full text-ink-subtle hover:text-ink hover:bg-surface-hover transition-colors shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="submit"
                aria-label="Submit search"
                className="px-3.5 py-1.5 rounded-full bg-accent text-accent-ink hover:bg-accent-hover text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Search
              </button>
            </div>
          </form>

          <div className="flex items-center gap-2 shrink-0 order-2 sm:order-3">
            <button
              type="button"
              onClick={onOpenWallpaper}
              aria-label="Set wallpaper"
              title="Set wallpaper"
              className="p-2 rounded-full text-ink-muted hover:text-ink glass-button cursor-pointer"
            >
              <ImageIcon className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              className="p-2 rounded-full text-ink-muted hover:text-ink glass-button cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => onOpenLibrary("bookmarks")}
              className="px-4 py-2 text-xs font-medium text-ink glass-button rounded-full whitespace-nowrap shrink-0 cursor-pointer"
            >
              {bookmarkCount > 0 ? `Saved (${bookmarkCount})` : "Saved"}
            </button>
          </div>
        </div>
      </header>

      {/* Google-Style Vertical Tabs — Clear Glass Strip */}
      <div className="relative z-0 border-b border-line bg-surface/45 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
          <div
            className="flex items-center gap-1 overflow-x-auto py-2 -mx-1 px-1"
            role="tablist"
            aria-label="Search categories"
          >
            {SEARCH_MODES.map((m) => {
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    if (mode !== m.id) {
                      onModeChange(m.id);
                      if (activeQuery) {
                        onSearch(activeQuery, m.id);
                      }
                    }
                  }}
                  className={`px-3.5 py-1.5 text-xs sm:text-[13px] font-medium rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? "bg-accent-soft text-accent border border-accent/20"
                      : "text-ink-muted hover:text-ink hover:bg-surface/70 border border-transparent"
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {primaryEntry && !isLoading && (
            <div className="hidden sm:flex items-center gap-2 text-xs text-ink-subtle tabular-nums shrink-0">
              <span>
                {resultCount} {resultCount === 1 ? "result" : "results"}
              </span>
              <span aria-hidden="true">·</span>
              <span>{(primaryEntry.elapsedMs / 1000).toFixed(2)}s</span>
            </div>
          )}
        </div>
      </div>

      <main className="relative z-0 flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {isLoading ? (
          <div className="space-y-5 max-w-3xl" aria-busy="true" aria-label="Loading search results">
            <div className="h-14 w-full glass-panel rounded-2xl animate-calm-pulse" />
            {[0, 1, 2, 3, 4].map((k) => (
              <div key={k} className="space-y-2 p-4 glass-panel rounded-2xl">
                <div className="h-3 w-48 bg-ink/10 rounded animate-calm-pulse" />
                <div className="h-5 w-3/4 bg-ink/10 rounded animate-calm-pulse" />
                <div className="h-3.5 w-full bg-ink/10 rounded animate-calm-pulse" />
              </div>
            ))}
            <p className="text-xs text-ink-subtle">
              Collecting {mode === "all" ? "web" : mode} results for &ldquo;{activeQuery}&rdquo;…
            </p>
          </div>
        ) : error && entries.length === 0 ? (
          <div className="max-w-xl py-10">
            <div className="rounded-3xl glass-panel p-7">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-accent shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h1 className="font-serif-editorial text-xl font-semibold text-ink">
                    Could not finish search
                  </h1>
                  <p className="text-sm text-ink-muted mt-2 leading-relaxed">{error}</p>
                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={onRetry}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-accent text-accent-ink hover:bg-accent-hover rounded-lg transition-colors cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Try again</span>
                    </button>
                    <button
                      type="button"
                      onClick={onGoHome}
                      className="px-3 py-2 text-xs font-medium text-ink-muted hover:text-ink transition-colors cursor-pointer"
                    >
                      Back to home
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : primaryEntry ? (
          <div
            className={
              isVisualVertical
                ? "space-y-8"
                : "grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start"
            }
          >
            <div className={isVisualVertical ? "min-w-0 space-y-6" : "lg:col-span-8 min-w-0 space-y-6"}>
              {/* Mobile query caption + stats */}
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h1 className="text-sm text-ink-muted">
                  Results for <span className="font-semibold text-ink">{activeQuery}</span>
                </h1>
                <span className="sm:hidden text-xs text-ink-subtle tabular-nums">
                  {resultCount} {resultCount === 1 ? "result" : "results"}
                </span>
              </div>

              {(mode === "all" || mode === "goat") && <SponsoredResult query={activeQuery} />}

              {/* IMAGES TAB */}
              {mode === "images" && (
                primaryEntry.images.length === 0 ? (
                  <p className="text-sm text-ink-muted py-12">
                    No images found for &ldquo;{activeQuery}&rdquo;. Try a different keyword.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                    {primaryEntry.images.map((img) => {
                      const failed = failedMedia[`img-${img.id}`];
                      return (
                        <div key={`${img.id}-${img.url}`} className="group flex flex-col">
                          <button
                            type="button"
                            onClick={() => setActiveImage(img)}
                            className="w-full aspect-[4/3] rounded-2xl overflow-hidden glass-panel glass-panel-hover cursor-pointer"
                          >
                            {failed ? (
                              <div className="w-full h-full flex items-center justify-center">
                                <ImageIcon className="w-6 h-6 text-ink-subtle" />
                              </div>
                            ) : (
                              <img
                                src={getProxiedImageUrl(img.thumbUrl)}
                                alt={img.title}
                                loading="lazy"
                                onError={() =>
                                  setFailedMedia((prev) => ({ ...prev, [`img-${img.id}`]: true }))
                                }
                                className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                              />
                            )}
                          </button>
                          <a
                            href={img.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`mt-1.5 text-xs font-medium line-clamp-1 ${LINK_BLUE}`}
                          >
                            {img.title}
                          </a>
                          <span className="text-[11px] text-ink-subtle truncate">
                            {img.domain}
                            {img.width && img.height ? ` · ${img.width}×${img.height}` : ""}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )
              )}

              {/* VIDEOS TAB */}
              {mode === "videos" && (
                primaryEntry.videos.length === 0 ? (
                  <p className="text-sm text-ink-muted py-12">
                    No videos found for &ldquo;{activeQuery}&rdquo;.
                  </p>
                ) : (
                  <ul className="rounded-3xl glass-panel px-5 sm:px-6 divide-y divide-line">
                    {primaryEntry.videos.map((vid, vidIdx) => {
                      const failed = failedMedia[`vid-${vid.id}`];
                      const saved = bookmarkedUrls.has(vid.url);
                      const adOffset = vidIdx - ADMOB_CONFIG.firstAfterIndex;
                      const showAdAfter =
                        adOffset >= 0 &&
                        adOffset % ADMOB_CONFIG.interval === 0 &&
                        Math.floor(adOffset / ADMOB_CONFIG.interval) < ADMOB_CONFIG.maxSlots &&
                        vidIdx < primaryEntry.videos.length - 1;
                      const slotIndex = Math.floor(adOffset / ADMOB_CONFIG.interval);
                      return (
                        <React.Fragment key={vid.url}>
                        <li className="py-4">
                          <div className="flex flex-col sm:flex-row gap-4 items-start">
                            <button
                              type="button"
                              onClick={() => setActiveVideo(vid)}
                              aria-label={`Play video: ${vid.title}`}
                              className="relative w-full sm:w-56 aspect-video rounded-xl overflow-hidden bg-surface border border-line shrink-0 group cursor-pointer text-left"
                            >
                              {vid.thumbUrl && !failed ? (
                                <img
                                  src={getProxiedImageUrl(vid.thumbUrl)}
                                  alt={vid.title}
                                  loading="lazy"
                                  onError={() =>
                                    setFailedMedia((prev) => ({ ...prev, [`vid-${vid.id}`]: true }))
                                  }
                                  className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center">
                                  <Play className="w-7 h-7 text-ink-subtle" />
                                </div>
                              )}
                              <span
                                aria-hidden="true"
                                className="absolute inset-0 flex items-center justify-center bg-black/15 group-hover:bg-black/30 transition-colors"
                              >
                                <span className="w-10 h-10 rounded-full bg-black/70 text-white flex items-center justify-center shadow-md group-hover:scale-105 transition-transform">
                                  <Play className="w-4 h-4 ml-0.5 fill-current" />
                                </span>
                              </span>
                              {vid.duration && (
                                <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-white text-[11px] font-mono tabular-nums">
                                  {vid.duration}
                                </span>
                              )}
                            </button>

                            <div className="flex-1 min-w-0">
                              <button
                                type="button"
                                onClick={() => setActiveVideo(vid)}
                                className={`text-[17px] font-medium leading-snug text-left block cursor-pointer ${LINK_BLUE}`}
                              >
                                {vid.title}
                              </button>
                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-subtle mt-1">
                                <span className="font-medium text-ink-muted">{vid.channel}</span>
                                {(() => {
                                  const dom = getVideoDomain(vid.url);
                                  if (!dom || dom.toLowerCase() === vid.channel.toLowerCase()) {
                                    return null;
                                  }
                                  return (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>{dom}</span>
                                    </>
                                  );
                                })()}
                                {vid.views && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="tabular-nums">{vid.views}</span>
                                  </>
                                )}
                              </div>
                              {vid.snippet && (
                                <p className="text-sm text-ink-muted mt-1.5 line-clamp-2 leading-relaxed">
                                  {vid.snippet}
                                </p>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                onToggleBookmark(
                                  {
                                    id: vid.id,
                                    url: vid.url,
                                    title: vid.title,
                                    domain: vid.channel,
                                    pathLabel: vid.channel,
                                  },
                                  activeQuery
                                )
                              }
                              aria-label={saved ? "Remove bookmark" : "Bookmark video"}
                              className={`shrink-0 p-2 rounded-lg transition-colors cursor-pointer ${
                                saved
                                  ? "text-accent bg-accent-soft"
                                  : "text-ink-subtle hover:text-ink hover:bg-surface"
                              }`}
                            >
                              {saved ? (
                                <BookmarkCheck className="w-4 h-4" />
                              ) : (
                                <Bookmark className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </li>
                        {showAdAfter && (
                          <li key={`vid-ad-${slotIndex}`} className="list-none">
                            <InlineAdSlot
                              slotIndex={slotIndex}
                              query={activeQuery}
                              onViewSponsor={onGoHome}
                            />
                          </li>
                        )}
                        </React.Fragment>
                      );
                    })}
                  </ul>
                )
              )}

              {/* BOOKS TAB */}
              {mode === "books" && (
                primaryEntry.books.length === 0 ? (
                  <p className="text-sm text-ink-muted py-12">
                    No books found for &ldquo;{activeQuery}&rdquo;.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-6">
                    {primaryEntry.books.map((book) => {
                      const failed = failedMedia[`book-${book.id}`];
                      return (
                        <div key={`${book.id}-${book.url}`} className="flex flex-col">
                          <a
                            href={book.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full aspect-[2/3] rounded-2xl overflow-hidden glass-panel glass-panel-hover flex items-center justify-center mb-2.5"
                          >
                            {book.coverUrl && !failed ? (
                              <img
                                src={getProxiedImageUrl(book.coverUrl)}
                                alt={book.title}
                                loading="lazy"
                                onError={() =>
                                  setFailedMedia((prev) => ({ ...prev, [`book-${book.id}`]: true }))
                                }
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="p-4 text-center flex flex-col items-center gap-2">
                                <BookOpen className="w-7 h-7 text-ink-subtle" strokeWidth={1.5} />
                                <span className="text-xs font-serif-editorial text-ink-muted line-clamp-3">
                                  {book.title}
                                </span>
                              </div>
                            )}
                          </a>
                          <a
                            href={book.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`text-sm font-medium leading-snug line-clamp-2 ${LINK_BLUE}`}
                          >
                            {book.title}
                          </a>
                          {book.authors.length > 0 && (
                            <p className="text-xs text-ink-muted mt-1 line-clamp-1">
                              {book.authors.join(", ")}
                            </p>
                          )}
                          <div className="flex items-center gap-1.5 text-[11px] text-ink-subtle mt-0.5 tabular-nums">
                            {book.year && <span>{book.year}</span>}
                            {book.year && book.editionCount && <span aria-hidden="true">·</span>}
                            {book.editionCount && <span>{book.editionCount} ed.</span>}
                            {book.hasFullText && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Full text</span>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              )}

              {/* COLLAPSIBLE AI OVERVIEW (All / News / Goat Facts) */}
              {!isVisualVertical && primaryEntry.answer && (
                <section className="rounded-3xl glass-panel overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={aiExpanded}
                    onClick={() => setAiExpanded((prev) => !prev)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-surface-hover transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-accent">AI Overview</span>
                        {!aiExpanded && (
                          <span className="text-xs text-ink-subtle truncate">
                            {getAiPreviewLine(primaryEntry.answer)}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-accent whitespace-nowrap shrink-0">
                      <span>{aiExpanded ? "Hide" : "Show more"}</span>
                      {aiExpanded ? (
                        <ChevronUp className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4" aria-hidden="true" />
                      )}
                    </span>
                  </button>

                  {aiExpanded && (
                    <div className="px-5 pb-5 pt-4 border-t border-line bg-surface/30 animate-fade-up space-y-6">
                      {entries.map((entry, idx) => (
                        <div
                          key={entry.id}
                          className={idx > 0 ? "pt-5 border-t border-line" : ""}
                        >
                          {idx > 0 && (
                            <p className="text-xs font-semibold text-ink mb-2">{entry.query}</p>
                          )}
                          <RichAnswer
                            markdown={entry.answer}
                            sources={entry.sources}
                            onHighlightSource={setHighlightedSourceId}
                          />
                          <div className="mt-3 flex items-center gap-3 text-xs text-ink-subtle">
                            <button
                              type="button"
                              onClick={() => handleCopy(entry)}
                              className="inline-flex items-center gap-1.5 hover:text-ink transition-colors cursor-pointer"
                            >
                              {copiedId === entry.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-accent" />
                                  <span className="text-accent font-medium">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copy answer</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      ))}

                      {isFollowUpLoading && (
                        <div className="pt-4 border-t border-line space-y-2" aria-busy="true">
                          <div className="h-3.5 w-full bg-surface rounded animate-calm-pulse" />
                          <div className="h-3.5 w-4/5 bg-surface rounded animate-calm-pulse" />
                        </div>
                      )}

                      <form onSubmit={handleFollowUpSubmit} className="pt-2">
                        <div className="flex items-center gap-2 glass-input rounded-2xl pl-3.5 pr-1.5 py-1.5">
                          <input
                            type="text"
                            value={followUpText}
                            onChange={(e) => setFollowUpText(e.target.value)}
                            placeholder="Ask a follow-up…"
                            aria-label="Ask a follow-up question"
                            className="flex-1 min-w-0 bg-transparent text-sm text-ink placeholder:text-ink-subtle focus:outline-none py-1"
                          />
                          <button
                            type="submit"
                            disabled={!followUpText.trim() || isFollowUpLoading}
                            className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-accent text-accent-ink hover:bg-accent-hover text-xs font-medium transition-colors cursor-pointer disabled:opacity-40"
                          >
                            <span>Ask</span>
                            <Send className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>
                      </form>
                    </div>
                  )}
                </section>
              )}

              {/* APPS & DOWNLOADS (All / Goat Facts, default collapsed to first 2, device-aware) */}
              {!isVisualVertical &&
                mode !== "news" &&
                primaryEntry.apps.length > 0 && (() => {
                  const visibleApps = appsExpanded
                    ? primaryEntry.apps
                    : primaryEntry.apps.slice(0, 2);
                  const hiddenCount = primaryEntry.apps.length - visibleApps.length;
                  const storeNames = [...new Set(primaryEntry.apps.map((a) => a.store))];
                  return (
                    <section className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <h2 className="font-serif-editorial text-lg font-semibold text-ink">
                            Apps
                          </h2>
                          <span className="text-xs text-ink-subtle tabular-nums">
                            {getDeviceLabel(device)} · {storeNames.join(" · ")} ·{" "}
                            {primaryEntry.apps.length}
                          </span>
                        </div>
                        {primaryEntry.apps.length > 2 && (
                          <button
                            type="button"
                            aria-expanded={appsExpanded}
                            onClick={() => setAppsExpanded((prev) => !prev)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#1a56db] dark:text-[#8ab4f8] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <span>{appsExpanded ? "Show fewer" : `Show more (${hiddenCount})`}</span>
                            {appsExpanded ? (
                              <ChevronUp className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {visibleApps.map((app) => {
                          const iconKey = `app-${app.id}`;
                          const iconFailed = failedMedia[iconKey];
                          return (
                            <a
                              key={app.url}
                              href={app.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-3 p-3.5 rounded-2xl glass-panel glass-panel-hover group"
                            >
                              <div className="w-12 h-12 rounded-xl overflow-hidden bg-canvas border border-line shrink-0 flex items-center justify-center">
                                {app.iconUrl && !iconFailed ? (
                                  <img
                                    src={getProxiedImageUrl(app.iconUrl)}
                                    alt=""
                                    loading="lazy"
                                    onError={() =>
                                      setFailedMedia((prev) => ({ ...prev, [iconKey]: true }))
                                    }
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Smartphone
                                    className="w-5 h-5 text-ink-subtle"
                                    aria-hidden="true"
                                  />
                                )}
                              </div>

                              <div className="min-w-0 flex-1">
                                <p className={`text-sm font-semibold truncate ${LINK_BLUE}`}>
                                  {app.name}
                                </p>
                                <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-ink-subtle mt-0.5">
                                  <span className="font-medium text-ink-muted">{app.store}</span>
                                  {app.developer && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="truncate max-w-[140px]">
                                        {app.developer}
                                      </span>
                                    </>
                                  )}
                                  {typeof app.rating === "number" && app.rating > 0 && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="tabular-nums">
                                        {app.rating.toFixed(1)} ★
                                      </span>
                                    </>
                                  )}
                                  {app.price && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>{app.price}</span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1a56db] dark:text-[#8ab4f8] whitespace-nowrap shrink-0">
                                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Get</span>
                              </span>
                            </a>
                          );
                        })}
                      </div>

                      {primaryEntry.apps.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setAppsExpanded((prev) => !prev)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#1a56db] dark:text-[#8ab4f8] hover:underline cursor-pointer"
                        >
                          {appsExpanded ? (
                            <>
                              <span>Show fewer apps</span>
                              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                            </>
                          ) : (
                            <>
                              <span>
                                Show {hiddenCount} more related{" "}
                                {hiddenCount === 1 ? "app" : "apps"}
                              </span>
                              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                            </>
                          )}
                        </button>
                      )}
                    </section>
                  );
                })()}

              {/* WEB / NEWS / GOAT FACTS RESULTS LIST */}
              {!isVisualVertical && primaryEntry.sources.length > 0 && (() => {
                const counts = {
                  all: primaryEntry.sources.length,
                  web: primaryEntry.sources.filter((s) => (s.sourceType ?? "web") === "web").length,
                  news: primaryEntry.sources.filter((s) => s.sourceType === "news").length,
                  reference: primaryEntry.sources.filter((s) => s.sourceType === "reference").length,
                };
                const filteredSources =
                  resultFilter === "all"
                    ? primaryEntry.sources
                    : primaryEntry.sources.filter((s) => (s.sourceType ?? "web") === resultFilter);

                return (
                  <section className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      {mode !== "news" && (counts.news > 0 || counts.reference > 0) ? (
                        <div className="inline-flex items-center gap-1 p-1 glass-input rounded-xl">
                          {(["all", "web", "news", "reference"] as const).map((type) => {
                            if (type !== "all" && counts[type] === 0) return null;
                            const label =
                              type === "all"
                                ? `All (${counts.all})`
                                : type === "web"
                                  ? `Web (${counts.web})`
                                  : type === "news"
                                    ? `News (${counts.news})`
                                    : `Reference (${counts.reference})`;
                            const active = resultFilter === type;
                            return (
                              <button
                                key={type}
                                type="button"
                                onClick={() => setResultFilter(type)}
                                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                                  active
                                    ? "bg-accent-soft text-accent"
                                    : "text-ink-muted hover:text-ink"
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-xs font-medium text-ink-subtle tabular-nums">
                          {filteredSources.length} results
                        </span>
                      )}

                      <button
                        type="button"
                        aria-expanded={webResultsOpen}
                        onClick={() => setWebResultsOpen((prev) => !prev)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1a56db] dark:text-[#8ab4f8] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>{webResultsOpen ? "Collapse results" : "Expand results"}</span>
                        {webResultsOpen ? (
                          <ChevronUp className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>

                    {webResultsOpen && (() => {
                      const showInlineMedia =
                        (mode === "all" || mode === "goat") &&
                        resultFilter === "all" &&
                        (primaryEntry.images.length > 0 || primaryEntry.videos.length > 0);

                    const renderSourceRow = (src: SearchSource) => {
                      const saved = bookmarkedUrls.has(src.url);
                      const isHighlighted = highlightedSourceId === src.id;
                      const thumbKey = `src-${src.url}`;
                      const showThumb = Boolean(src.thumbnailUrl && !failedMedia[thumbKey]);
                      const typeLabel =
                        src.sourceType === "news"
                          ? "News"
                          : src.sourceType === "reference"
                            ? "Reference"
                            : "Web";
                      return (
                        <li
                          key={src.url}
                          className={`py-4 first:pt-1 transition-colors rounded-lg ${
                            isHighlighted ? "bg-accent-soft/60 px-3 -mx-3" : ""
                          }`}
                        >
                          <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-subtle mb-1">
                                <span className="truncate">{src.pathLabel}</span>
                                <span aria-hidden="true">·</span>
                                <span>{typeLabel}</span>
                                {src.publishedAt && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="tabular-nums">{src.publishedAt}</span>
                                  </>
                                )}
                              </div>
                              <a
                                href={src.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`text-[18px] font-medium leading-snug block ${LINK_BLUE}`}
                              >
                                {src.title}
                              </a>
                              {src.snippet && (
                                <p className="text-sm text-ink-muted mt-1 leading-relaxed line-clamp-2">
                                  {src.snippet}
                                </p>
                              )}
                            </div>

                            <div className="flex items-start gap-2 shrink-0">
                              {showThumb && (
                                <a
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  tabIndex={-1}
                                  aria-hidden="true"
                                  className="w-20 h-20 sm:w-24 sm:h-[72px] rounded-lg overflow-hidden bg-surface border border-line shrink-0 block mt-0.5"
                                >
                                  <img
                                    src={getProxiedImageUrl(src.thumbnailUrl)}
                                    alt=""
                                    loading="lazy"
                                    onError={() =>
                                      setFailedMedia((prev) => ({ ...prev, [thumbKey]: true }))
                                    }
                                    className="w-full h-full object-cover"
                                  />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => onToggleBookmark(src, primaryEntry.query)}
                                aria-label={
                                  saved ? `Remove bookmark for ${src.title}` : `Bookmark ${src.title}`
                                }
                                className={`shrink-0 p-2 rounded-lg transition-colors cursor-pointer ${
                                  saved
                                    ? "text-accent bg-accent-soft"
                                    : "text-ink-subtle hover:text-ink hover:bg-surface"
                                }`}
                              >
                                {saved ? (
                                  <BookmarkCheck className="w-4 h-4" />
                                ) : (
                                  <Bookmark className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    };

                    const renderInlineImages = () => {
                      const items = primaryEntry.images
                        .filter((img) => !failedMedia[`inline-img-${img.id}`])
                        .slice(0, 6);
                      if (items.length === 0) return null;
                      return (
                        <div className="py-5 border-t border-b border-line my-2">
                          <div className="flex items-center justify-between gap-3 mb-3">
                            <div className="flex items-center gap-3">
                              <h2 className="font-serif-editorial text-lg font-semibold text-ink">
                                Images
                              </h2>
                              <button
                                type="button"
                                onClick={() => {
                                  onModeChange("images");
                                  onSearch(activeQuery, "images");
                                }}
                                className={`inline-flex items-center gap-1 text-xs font-medium cursor-pointer whitespace-nowrap ${LINK_BLUE}`}
                              >
                                <span>See all</span>
                                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                            <button
                              type="button"
                              aria-expanded={imagesInlineOpen}
                              onClick={() => setImagesInlineOpen((prev) => !prev)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#1a56db] dark:text-[#8ab4f8] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <span>{imagesInlineOpen ? "Hide" : "Show"}</span>
                              {imagesInlineOpen ? (
                                <ChevronUp className="w-4 h-4" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="w-4 h-4" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                          {imagesInlineOpen && (
                            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                              {items.map((img) => (
                                <button
                                  key={img.url}
                                  type="button"
                                  onClick={() => setActiveImage(img)}
                                  title={img.title}
                                  className="group block text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-lg cursor-pointer"
                                >
                                  <div className="aspect-[4/3] w-full overflow-hidden rounded-lg bg-surface border border-line">
                                    <img
                                      src={getProxiedImageUrl(img.thumbUrl)}
                                      alt={img.title}
                                      loading="lazy"
                                      onError={() =>
                                        setFailedMedia((prev) => ({
                                          ...prev,
                                          [`inline-img-${img.id}`]: true,
                                        }))
                                      }
                                      className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
                                    />
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    };

                    const renderInlineVideos = () => {
                      const items = primaryEntry.videos.slice(0, 6);
                      if (items.length === 0) return null;
                      return (
                        <div className="py-5 border-b border-line mb-2">
                          <div className="flex items-center justify-between gap-3 mb-3">
                            <div className="flex items-center gap-3">
                              <h2 className="font-serif-editorial text-lg font-semibold text-ink">
                                Videos
                              </h2>
                              <button
                                type="button"
                                onClick={() => {
                                  onModeChange("videos");
                                  onSearch(activeQuery, "videos");
                                }}
                                className={`inline-flex items-center gap-1 text-xs font-medium cursor-pointer whitespace-nowrap ${LINK_BLUE}`}
                              >
                                <span>See all</span>
                                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                            <button
                              type="button"
                              aria-expanded={videosInlineOpen}
                              onClick={() => setVideosInlineOpen((prev) => !prev)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#1a56db] dark:text-[#8ab4f8] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <span>{videosInlineOpen ? "Hide" : "Show"}</span>
                              {videosInlineOpen ? (
                                <ChevronUp className="w-4 h-4" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="w-4 h-4" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                          {videosInlineOpen && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {items.map((vid) => {
                              const vidFailed = failedMedia[`inline-vid-${vid.id}`];
                              return (
                                <button
                                  key={vid.url}
                                  type="button"
                                  onClick={() => setActiveVideo(vid)}
                                  className="group flex gap-3 items-start rounded-xl p-1.5 -m-1.5 hover:bg-surface/70 transition-colors text-left cursor-pointer w-full"
                                >
                                  <div className="relative w-32 sm:w-36 aspect-video rounded-lg overflow-hidden bg-surface border border-line shrink-0">
                                    {vid.thumbUrl && !vidFailed ? (
                                      <img
                                        src={getProxiedImageUrl(vid.thumbUrl)}
                                        alt={vid.title}
                                        loading="lazy"
                                        onError={() =>
                                          setFailedMedia((prev) => ({
                                            ...prev,
                                            [`inline-vid-${vid.id}`]: true,
                                          }))
                                        }
                                        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
                                      />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center">
                                        <Play className="w-5 h-5 text-ink-subtle" />
                                      </div>
                                    )}
                                    <span
                                      aria-hidden="true"
                                      className="absolute inset-0 flex items-center justify-center bg-black/15 group-hover:bg-black/30 transition-colors"
                                    >
                                      <span className="w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center">
                                        <Play className="w-3 h-3 ml-0.5 fill-current" />
                                      </span>
                                    </span>
                                    {vid.duration && (
                                      <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-white text-[10px] font-mono tabular-nums leading-none">
                                        {vid.duration}
                                      </span>
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <p
                                      className={`text-sm font-medium leading-snug line-clamp-2 ${LINK_BLUE}`}
                                    >
                                      {vid.title}
                                    </p>
                                    <div className="text-[11px] text-ink-subtle mt-1 truncate">
                                      <span>{vid.channel}</span>
                                      {vid.views && (
                                        <>
                                          <span aria-hidden="true"> · </span>
                                          <span className="tabular-nums">{vid.views}</span>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                          )}
                        </div>
                      );
                    };

                    const renderSourceItemsWithAds = (items: SearchSource[], baseIndex: number) =>
                      items.map((src, idx) => {
                        const globalIdx = baseIndex + idx;
                        const adOffset = globalIdx - ADMOB_CONFIG.firstAfterIndex;
                        const showAdAfter =
                          adOffset >= 0 &&
                          adOffset % ADMOB_CONFIG.interval === 0 &&
                          Math.floor(adOffset / ADMOB_CONFIG.interval) < ADMOB_CONFIG.maxSlots &&
                          idx < items.length - 1;
                        const slotIndex = Math.floor(adOffset / ADMOB_CONFIG.interval);
                        return (
                          <React.Fragment key={src.url}>
                            {renderSourceRow(src)}
                            {showAdAfter && (
                              <li key={`src-ad-${slotIndex}`} className="list-none">
                                <InlineAdSlot
                                  slotIndex={slotIndex}
                                  query={activeQuery}
                                  onViewSponsor={onGoHome}
                                />
                              </li>
                            )}
                          </React.Fragment>
                        );
                      });

                    if (!showInlineMedia) {
                      return (
                        <ul className="rounded-3xl glass-panel px-5 sm:px-6 divide-y divide-line">
                          {renderSourceItemsWithAds(filteredSources, 0)}
                        </ul>
                      );
                    }

                    const topSources = filteredSources.slice(0, 3);
                    const restSources = filteredSources.slice(3);

                    return (
                      <div className="rounded-3xl glass-panel px-5 sm:px-6 py-2">
                        <ul className="divide-y divide-line">
                          {topSources.map(renderSourceRow)}
                        </ul>
                        {renderInlineImages()}
                        {renderInlineVideos()}
                        {restSources.length > 0 && (
                          <ul className="divide-y divide-line">
                            {renderSourceItemsWithAds(restSources, 3)}
                          </ul>
                        )}
                      </div>
                    );
                  })()}
                </section>
                );
              })()}

              {/* Related Searches */}
              {!isVisualVertical && latestEntry && latestEntry.relatedQueries.length > 0 && (
                <section className="pt-2">
                  <h2 className="font-serif-editorial text-lg font-semibold text-ink mb-3">
                    Related searches
                  </h2>
                  <div className="rounded-3xl glass-panel px-5 divide-y divide-line">
                    {latestEntry.relatedQueries.map((rel) => (
                      <button
                        key={rel}
                        type="button"
                        onClick={() => onSearch(rel, mode)}
                        className="w-full py-3.5 flex items-center justify-between gap-4 text-left text-sm font-medium text-[#1a56db] dark:text-[#8ab4f8] hover:underline transition-colors group cursor-pointer"
                      >
                        <span>{rel}</span>
                        <ArrowRight
                          className="w-4 h-4 text-ink-subtle group-hover:translate-x-0.5 transition-transform shrink-0"
                          aria-hidden="true"
                        />
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Auto-Load Sentinel (Infinite Scroll) */}
              <div
                ref={loadMoreRef}
                className="pt-6 pb-2 flex items-center justify-center min-h-[48px]"
                aria-live="polite"
              >
                {isLoadingMore ? (
                  <span className="inline-flex items-center gap-2 text-xs text-ink-subtle">
                    <Loader2 className="w-4 h-4 animate-spin text-accent" aria-hidden="true" />
                    <span>Loading more results…</span>
                  </span>
                ) : !primaryEntry.hasNextPage ? (
                  <span className="text-xs text-ink-subtle">You&rsquo;ve reached the end of results</span>
                ) : null}
              </div>
            </div>

            {/* Right Rail (Non-Visual Verticals Only) */}
            {!isVisualVertical && (
              <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-24">
                {railAd && (
                  <section className="rounded-3xl glass-panel p-5">
                    <div className="flex items-center gap-1.5 text-[11px] text-ink-subtle mb-2">
                      <span className="font-medium text-ink-muted">Ad</span>
                      <span aria-hidden="true">·</span>
                      <span>{railAd.sponsor}</span>
                    </div>
                    <p className="font-serif-editorial text-sm font-semibold text-ink leading-snug">
                      {railAd.headline}
                    </p>
                    <p className="text-xs text-ink-muted mt-1.5 leading-relaxed">
                      {railAd.copy}
                    </p>
                    <button
                      type="button"
                      onClick={onGoHome}
                      className={`mt-3 inline-flex items-center gap-1 text-xs font-medium cursor-pointer ${LINK_BLUE}`}
                    >
                      <span>See sponsor details</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </section>
                )}
              </aside>
            )}
          </div>
        ) : null}
      </main>

      {/* Image Preview Lightbox */}
      {activeImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={activeImage.title}
        >
          <div
            className="absolute inset-0 bg-black/55 backdrop-blur-xl"
            onClick={() => setActiveImage(null)}
            aria-hidden="true"
          />
          <div className="relative max-w-4xl w-full glass-modal rounded-3xl overflow-hidden animate-fade-up">
            <div className="flex items-center justify-between gap-4 px-5 py-3 border-b border-line">
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink truncate">{activeImage.title}</p>
                <p className="text-xs text-ink-subtle tabular-nums">
                  {activeImage.domain}
                  {activeImage.width && activeImage.height
                    ? ` · ${activeImage.width}×${activeImage.height}`
                    : ""}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={activeImage.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent text-accent-ink hover:bg-accent-hover text-xs font-medium whitespace-nowrap"
                >
                  <span>Visit page</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => setActiveImage(null)}
                  aria-label="Close image preview"
                  className="p-2 rounded-lg text-ink-subtle hover:text-ink hover:bg-surface transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="bg-black/10 dark:bg-black/30 flex items-center justify-center p-4 max-h-[75vh] overflow-hidden">
              <img
                src={getProxiedImageUrl(activeImage.thumbUrl)}
                alt={activeImage.title}
                className="max-h-[70vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* Video Popup Player (blurred background, click outside to collapse) */}
      {activeVideo && (() => {
        const embedUrl = getVideoEmbedUrl(activeVideo.url);
        const videoDomain = getVideoDomain(activeVideo.url) || activeVideo.channel || "source";
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={activeVideo.title}
          >
            <div
              className="absolute inset-0 bg-black/55 backdrop-blur-xl"
              onClick={() => setActiveVideo(null)}
              aria-hidden="true"
            />
            <div
              ref={videoCardRef}
              className="relative max-w-4xl w-full glass-modal rounded-3xl overflow-hidden animate-fade-up"
            >
              <div className="flex items-start justify-between gap-4 px-5 py-3.5 border-b border-line">
                <div className="min-w-0 flex-1">
                  <p className="text-sm sm:text-base font-semibold text-ink line-clamp-1">
                    {activeVideo.title}
                  </p>
                  <p className="text-xs text-ink-subtle truncate mt-0.5 tabular-nums">
                    {activeVideo.channel}
                    {videoDomain && videoDomain.toLowerCase() !== activeVideo.channel.toLowerCase()
                      ? ` · ${videoDomain}`
                      : ""}
                    {activeVideo.duration ? ` · ${activeVideo.duration}` : ""}
                    {activeVideo.views ? ` · ${activeVideo.views}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveVideo(null)}
                  aria-label="Close video player"
                  className="p-2 rounded-lg text-ink-subtle hover:text-ink hover:bg-surface transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="w-full aspect-video bg-black relative">
                {embedUrl ? (
                  <iframe
                    src={embedUrl}
                    title={activeVideo.title}
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                ) : (
                  <div className="w-full h-full relative flex flex-col items-center justify-center p-6 text-center">
                    {activeVideo.thumbUrl && !failedMedia[`modal-vid-${activeVideo.id}`] && (
                      <img
                        src={getProxiedImageUrl(activeVideo.thumbUrl)}
                        alt={activeVideo.title}
                        onError={() =>
                          setFailedMedia((prev) => ({
                            ...prev,
                            [`modal-vid-${activeVideo.id}`]: true,
                          }))
                        }
                        className="absolute inset-0 w-full h-full object-cover opacity-35"
                      />
                    )}
                    <div className="relative z-10 max-w-md space-y-3">
                      <Play className="w-10 h-10 text-white mx-auto opacity-90" />
                      <p className="text-sm text-white/90 leading-relaxed">
                        This source doesn&rsquo;t allow embedded playback. Open it directly on{" "}
                        <span className="font-semibold">{videoDomain}</span> to watch.
                      </p>
                      <a
                        href={activeVideo.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent text-accent-ink hover:bg-accent-hover text-xs font-medium whitespace-nowrap"
                      >
                        <span>Open in {videoDomain}</span>
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-line bg-surface/60">
                <span className="text-xs text-ink-subtle">
                  Click the blurred background to close
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {embedUrl && (
                    <button
                      type="button"
                      onClick={() => videoCardRef.current?.focus()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full glass-button text-xs font-medium text-ink whitespace-nowrap cursor-pointer"
                    >
                      <Play className="w-3 h-3" aria-hidden="true" />
                      <span>Keep watching here</span>
                    </button>
                  )}
                  <a
                    href={activeVideo.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent text-accent-ink hover:bg-accent-hover text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <span>Open in {videoDomain}</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
