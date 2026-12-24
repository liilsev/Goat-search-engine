import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HomeView } from "./components/HomeView";
import { ResultsView } from "./components/ResultsView";
import { SavedDrawer, type DrawerTab } from "./components/SavedDrawer";
import {
  DEFAULT_WALLPAPER_SETTINGS,
  WallpaperModal,
  type WallpaperSettings,
} from "./components/WallpaperModal";
import type {
  BookmarkItem,
  DevicePlatform,
  FollowUpEntry,
  HistoryItem,
  SearchMode,
  SearchResultPayload,
  SearchSource,
} from "./types";

const STORAGE_BOOKMARKS = "goat_bookmarks_v1";
const STORAGE_HISTORY = "goat_history_v1";
const STORAGE_THEME = "goat_theme";
const STORAGE_WALLPAPER = "goat_wallpaper_v1";

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getInitialMode(): SearchMode {
  const params = new URLSearchParams(window.location.search);
  const m = params.get("mode");
  if (
    m === "images" ||
    m === "videos" ||
    m === "news" ||
    m === "books" ||
    m === "goat" ||
    m === "all"
  ) {
    return m;
  }
  return "all";
}

function detectClientDevice(): DevicePlatform {
  const ua = (navigator.userAgent || "").toLowerCase();
  if (ua.includes("android")) return "android";
  if (ua.includes("iphone") || ua.includes("ipad") || ua.includes("ipod")) return "ios";
  if (ua.includes("windows")) return "windows";
  return "other";
}

// Try the API Worker first, then the older address. A missing Worker or a
// static site answers with an error or non-JSON, so move on to the next one.
const SEARCH_ENDPOINTS = [
  "/api/search",
  "https://goat-search-api.liilsev.workers.dev/api/search",
  "https://goat-search-engine.liilsev.workers.dev/api/search",
];

async function fetchSearch(init: RequestInit): Promise<Response> {
  let lastError: unknown = new Error("Search service is unavailable.");
  for (const endpoint of SEARCH_ENDPOINTS) {
    try {
      const response = await fetch(endpoint, init);
      const type = response.headers.get("content-type") || "";
      if (response.ok && type.includes("application/json")) return response;
      lastError = new Error(`Search service is unavailable (HTTP ${response.status}).`);
    } catch (err) {
      if (init.signal?.aborted) throw err;
      lastError = err;
    }
  }
  throw lastError;
}

export default function App() {
  const device = useMemo<DevicePlatform>(() => detectClientDevice(), []);
  const [view, setView] = useState<"home" | "results">("home");
  const [activeQuery, setActiveQuery] = useState("");
  const [mode, setMode] = useState<SearchMode>(() => getInitialMode());

  const [entries, setEntries] = useState<FollowUpEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isFollowUpLoading, setIsFollowUpLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() =>
    loadJson<BookmarkItem[]>(STORAGE_BOOKMARKS, [])
  );
  const [history, setHistory] = useState<HistoryItem[]>(() =>
    loadJson<HistoryItem[]>(STORAGE_HISTORY, [])
  );

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("bookmarks");
  const [wallpaperOpen, setWallpaperOpen] = useState(false);
  const [wallpaper, setWallpaper] = useState<WallpaperSettings>(() =>
    loadJson<WallpaperSettings>(STORAGE_WALLPAPER, DEFAULT_WALLPAPER_SETTINGS)
  );

  const [isDark, setIsDark] = useState<boolean>(() =>
    document.documentElement.classList.contains("dark")
  );
  const [toast, setToast] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const loadMoreAbortRef = useRef<AbortController | null>(null);
  const loadingMoreRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_BOOKMARKS, JSON.stringify(bookmarks));
    } catch {
      // ignore storage quota errors
    }
  }, [bookmarks]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_HISTORY, JSON.stringify(history));
    } catch {
      // ignore storage quota errors
    }
  }, [history]);

  useEffect(() => {
    document.documentElement.classList.toggle("has-wallpaper", Boolean(wallpaper.url));
    try {
      if (wallpaper.url) {
        localStorage.setItem(STORAGE_WALLPAPER, JSON.stringify(wallpaper));
      } else {
        localStorage.removeItem(STORAGE_WALLPAPER);
      }
    } catch {
      // ignore storage quota errors
    }
  }, [wallpaper]);

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;

    const handleSchemeChange = (e: MediaQueryListEvent) => {
      try {
        if (localStorage.getItem(STORAGE_THEME)) return;
      } catch {
        // ignore storage errors
      }
      document.documentElement.classList.toggle("dark", e.matches);
      setIsDark(e.matches);
    };

    mq.addEventListener?.("change", handleSchemeChange);
    return () => mq.removeEventListener?.("change", handleSchemeChange);
  }, []);

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      try {
        localStorage.setItem(STORAGE_THEME, next ? "dark" : "light");
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const recordHistory = useCallback((q: string, searchMode: SearchMode) => {
    setHistory((prev) => {
      const filtered = prev.filter(
        (item) => item.query.toLowerCase() !== q.toLowerCase()
      );
      const nextItem: HistoryItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        query: q,
        mode: searchMode,
        timestamp: Date.now(),
      };
      return [nextItem, ...filtered].slice(0, 40);
    });
  }, []);

  const syncUrl = useCallback((q: string, searchMode: SearchMode) => {
    const url = new URL(window.location.href);
    if (q) {
      url.searchParams.set("q", q);
      url.searchParams.set("mode", searchMode);
      url.searchParams.delete("page");
    } else {
      url.searchParams.delete("q");
      url.searchParams.delete("mode");
      url.searchParams.delete("page");
    }
    window.history.replaceState({}, "", `${url.pathname}${url.search}`);
  }, []);

  const executeSearch = useCallback(
    async (rawQuery: string, requestedMode?: SearchMode) => {
      const q = rawQuery.trim();
      if (!q) return;

      const targetMode = requestedMode ?? mode;

      abortRef.current?.abort();
      loadMoreAbortRef.current?.abort();
      loadingMoreRef.current = false;
      const controller = new AbortController();
      abortRef.current = controller;

      setView("results");
      setActiveQuery(q);
      setMode(targetMode);
      setError(null);
      setEntries([]);
      setIsLoading(true);
      setIsLoadingMore(false);
      syncUrl(q, targetMode);
      recordHistory(q, targetMode);
      window.scrollTo({ top: 0, behavior: "auto" });

      const started = performance.now();
      const timeoutId = window.setTimeout(() => controller.abort(), 16000);

      try {
        const response = await fetchSearch({
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: q, mode: targetMode, page: 1, device }),
          signal: controller.signal,
        });

        window.clearTimeout(timeoutId);
        const data = (await response.json()) as SearchResultPayload & { error?: string };

        if (!response.ok) {
          throw new Error(data.error || "Unable to complete search.");
        }

        const elapsedMs = Math.max(100, Math.round(performance.now() - started));

        const entry: FollowUpEntry = {
          id: `${Date.now()}`,
          query: q,
          mode: targetMode,
          page: data.page || 1,
          hasNextPage: Boolean(data.hasNextPage),
          answer: data.answer || "",
          sources: Array.isArray(data.sources) ? data.sources : [],
          images: Array.isArray(data.images) ? data.images : [],
          videos: Array.isArray(data.videos) ? data.videos : [],
          books: Array.isArray(data.books) ? data.books : [],
          apps: Array.isArray(data.apps) ? data.apps : [],
          relatedQueries: Array.isArray(data.relatedQueries) ? data.relatedQueries : [],
          searchQueries: Array.isArray(data.searchQueries) ? data.searchQueries : [],
          elapsedMs,
          timestamp: Date.now(),
        };

        setEntries([entry]);
      } catch (err) {
        window.clearTimeout(timeoutId);
        if ((err as { name?: string })?.name === "AbortError") {
          if (abortRef.current === controller) {
            setError("Search timed out. Please try again.");
          }
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : "Something went wrong while running your search."
        );
      } finally {
        window.clearTimeout(timeoutId);
        if (abortRef.current === controller) {
          setIsLoading(false);
        }
      }
    },
    [device, mode, recordHistory, syncUrl]
  );

  const handleLoadMore = useCallback(async () => {
    const primary = entries[0];
    if (!primary || !primary.hasNextPage || loadingMoreRef.current || isLoading) return;
    if (primary.page >= 15) return;

    const nextPage = primary.page + 1;
    const targetQuery = primary.query;
    const targetMode = primary.mode;

    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    loadMoreAbortRef.current?.abort();
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;

    try {
      const response = await fetchSearch({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: targetQuery,
          mode: targetMode,
          page: nextPage,
          device,
        }),
        signal: controller.signal,
      });
      if (!response.ok) return;
      const data = (await response.json()) as SearchResultPayload;

      setEntries((prev) => {
        if (prev.length === 0) return prev;
        const head = prev[0];
        if (head.query !== targetQuery || head.mode !== targetMode) return prev;

        const seenSources = new Set(head.sources.map((s) => s.url.replace(/\/$/, "")));
        const newSources = (Array.isArray(data.sources) ? data.sources : []).filter((s) => {
          const k = s.url.replace(/\/$/, "");
          if (seenSources.has(k)) return false;
          seenSources.add(k);
          return true;
        });

        const seenImages = new Set(head.images.map((i) => i.url.replace(/\/$/, "")));
        const newImages = (Array.isArray(data.images) ? data.images : []).filter((i) => {
          const k = i.url.replace(/\/$/, "");
          if (seenImages.has(k)) return false;
          seenImages.add(k);
          return true;
        });

        const seenVideos = new Set(head.videos.map((v) => v.url.replace(/\/$/, "")));
        const newVideos = (Array.isArray(data.videos) ? data.videos : []).filter((v) => {
          const k = v.url.replace(/\/$/, "");
          if (seenVideos.has(k)) return false;
          seenVideos.add(k);
          return true;
        });

        const seenBooks = new Set(head.books.map((b) => b.url.replace(/\/$/, "")));
        const newBooks = (Array.isArray(data.books) ? data.books : []).filter((b) => {
          const k = b.url.replace(/\/$/, "");
          if (seenBooks.has(k)) return false;
          seenBooks.add(k);
          return true;
        });

        const addedAny =
          newSources.length > 0 ||
          newImages.length > 0 ||
          newVideos.length > 0 ||
          newBooks.length > 0;

        const updatedHead: FollowUpEntry = {
          ...head,
          page: data.page || nextPage,
          hasNextPage: addedAny ? Boolean(data.hasNextPage) : false,
          sources: [...head.sources, ...newSources],
          images: [...head.images, ...newImages],
          videos: [...head.videos, ...newVideos],
          books: [...head.books, ...newBooks],
        };

        return [updatedHead, ...prev.slice(1)];
      });
    } catch {
      // ignore transient or aborted load-more requests
    } finally {
      if (loadMoreAbortRef.current === controller) {
        loadingMoreRef.current = false;
        setIsLoadingMore(false);
      }
    }
  }, [device, entries, isLoading]);

  const executeFollowUp = useCallback(
    async (question: string) => {
      const cleaned = question.trim();
      if (!cleaned || entries.length === 0) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsFollowUpLoading(true);
      setError(null);

      const historyPayload = entries.flatMap((entry) => [
        { role: "user" as const, content: entry.query },
        { role: "assistant" as const, content: entry.answer },
      ]);

      const started = performance.now();

      try {
        const response = await fetchSearch({
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: cleaned,
            mode,
            page: 1,
            history: historyPayload,
          }),
          signal: controller.signal,
        });

        const data = (await response.json()) as SearchResultPayload & { error?: string };

        if (!response.ok) {
          throw new Error(data.error || "Unable to answer follow-up question.");
        }

        const elapsedMs = Math.max(100, Math.round(performance.now() - started));

        const nextEntry: FollowUpEntry = {
          id: `${Date.now()}`,
          query: cleaned,
          mode,
          page: 1,
          hasNextPage: Boolean(data.hasNextPage),
          answer: data.answer || "",
          sources: Array.isArray(data.sources) ? data.sources : [],
          images: [],
          videos: [],
          books: [],
          apps: [],
          relatedQueries: Array.isArray(data.relatedQueries) ? data.relatedQueries : [],
          searchQueries: Array.isArray(data.searchQueries) ? data.searchQueries : [],
          elapsedMs,
          timestamp: Date.now(),
        };

        setEntries((prev) => [...prev, nextEntry]);
        recordHistory(cleaned, mode);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") {
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : "Something went wrong answering your follow-up."
        );
      } finally {
        if (abortRef.current === controller) {
          setIsFollowUpLoading(false);
        }
      }
    },
    [entries, mode, recordHistory]
  );

  // Run search if URL includes ?q=
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialQ = params.get("q")?.trim();
    const initialMode = getInitialMode();
    if (initialQ) {
      executeSearch(initialQ, initialMode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (wallpaperOpen) setWallpaperOpen(false);
        else if (drawerOpen) setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, wallpaperOpen]);

  const bookmarkedUrls = useMemo(
    () => new Set(bookmarks.map((b) => b.url)),
    [bookmarks]
  );

  const handleToggleBookmark = useCallback(
    (source: SearchSource, queryContext: string) => {
      setBookmarks((prev) => {
        const exists = prev.some((item) => item.url === source.url);
        if (exists) {
          showToast("Removed from saved links");
          return prev.filter((item) => item.url !== source.url);
        }
        showToast("Saved to library");
        const next: BookmarkItem = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: source.title,
          url: source.url,
          domain: source.domain,
          query: queryContext,
          savedAt: Date.now(),
        };
        return [next, ...prev];
      });
    },
    [showToast]
  );

  const handleRemoveBookmark = useCallback(
    (url: string) => {
      setBookmarks((prev) => prev.filter((item) => item.url !== url));
      showToast("Removed from saved links");
    },
    [showToast]
  );

  const handleClearHistory = useCallback(() => {
    setHistory([]);
    showToast("Search history cleared");
  }, [showToast]);

  const handleRemoveHistoryItem = useCallback((id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleCopyAnswer = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        showToast("Answer copied");
      } catch {
        showToast("Could not copy text");
      }
    },
    [showToast]
  );

  const handleGoHome = useCallback(() => {
    abortRef.current?.abort();
    loadMoreAbortRef.current?.abort();
    loadingMoreRef.current = false;
    setView("home");
    setError(null);
    setEntries([]);
    setActiveQuery("");
    setIsLoading(false);
    setIsLoadingMore(false);
    setIsFollowUpLoading(false);
    syncUrl("", mode);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [mode, syncUrl]);

  const handleOpenLibrary = useCallback((tab: DrawerTab) => {
    setDrawerTab(tab);
    setDrawerOpen(true);
  }, []);

  return (
    <>
      {wallpaper.url && (
        <div className="fixed inset-0 -z-10 overflow-hidden pointer-events-none" aria-hidden="true">
          <img
            src={wallpaper.url}
            alt=""
            className="w-full h-full object-cover"
            style={{
              filter: wallpaper.blur > 0 ? `blur(${wallpaper.blur}px)` : undefined,
              transform: wallpaper.blur > 0 ? "scale(1.06)" : undefined,
            }}
          />
          <div
            className="absolute inset-0 transition-colors duration-200"
            style={{
              backgroundColor: isDark
                ? `rgba(8, 13, 22, ${wallpaper.dim / 100})`
                : `rgba(244, 248, 255, ${wallpaper.dim / 100})`,
            }}
          />
        </div>
      )}

      {view === "home" ? (
        <HomeView
          bookmarkCount={bookmarks.length}
          onOpenLibrary={handleOpenLibrary}
          onOpenWallpaper={() => setWallpaperOpen(true)}
          isDark={isDark}
          onToggleTheme={toggleTheme}
        />
      ) : (
        <ResultsView
          activeQuery={activeQuery}
          mode={mode}
          device={device}
          onSearch={executeSearch}
          onModeChange={setMode}
          onLoadMore={handleLoadMore}
          isLoadingMore={isLoadingMore}
          onFollowUp={executeFollowUp}
          onGoHome={handleGoHome}
          entries={entries}
          isLoading={isLoading}
          isFollowUpLoading={isFollowUpLoading}
          error={error}
          onRetry={() => executeSearch(activeQuery, mode)}
          bookmarkedUrls={bookmarkedUrls}
          onToggleBookmark={handleToggleBookmark}
          bookmarkCount={bookmarks.length}
          onOpenLibrary={handleOpenLibrary}
          onOpenWallpaper={() => setWallpaperOpen(true)}
          onCopyAnswer={handleCopyAnswer}
          isDark={isDark}
          onToggleTheme={toggleTheme}
        />
      )}

      <SavedDrawer
        open={drawerOpen}
        initialTab={drawerTab}
        onClose={() => setDrawerOpen(false)}
        bookmarks={bookmarks}
        history={history}
        onRemoveBookmark={handleRemoveBookmark}
        onClearHistory={handleClearHistory}
        onRemoveHistoryItem={handleRemoveHistoryItem}
        onSelectQuery={(q, m) => executeSearch(q, m)}
      />

      <WallpaperModal
        open={wallpaperOpen}
        settings={wallpaper}
        onChange={setWallpaper}
        onClose={() => setWallpaperOpen(false)}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full glass-modal text-ink text-xs font-medium animate-fade-up"
        >
          {toast}
        </div>
      )}
    </>
  );
}
