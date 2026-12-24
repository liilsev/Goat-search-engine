import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

const VALID_MODES = new Set(["all", "images", "videos", "news", "books", "goat"]);

type SearchMode = "all" | "images" | "videos" | "news" | "books" | "goat";

interface SourceItem {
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

interface ImageResult {
  id: number;
  title: string;
  url: string;
  thumbUrl: string;
  domain: string;
  width?: number;
  height?: number;
}

interface VideoResult {
  id: number;
  title: string;
  url: string;
  thumbUrl?: string;
  channel: string;
  duration?: string;
  views?: string;
  snippet?: string;
}

interface BookResult {
  id: number;
  title: string;
  authors: string[];
  year?: number;
  coverUrl?: string;
  url: string;
  editionCount?: number;
  hasFullText?: boolean;
}

type DevicePlatform = "android" | "ios" | "windows" | "other";

interface AppStoreResult {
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

interface FollowUpMessage {
  role: "user" | "assistant";
  content: string;
}

function getHostnameAndPath(rawUrl: string): { domain: string; pathLabel: string } {
  try {
    const parsed = new URL(rawUrl);
    const domain = parsed.hostname.replace(/^www\./, "");
    const cleanPath = parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : "";
    const truncatedPath =
      cleanPath.length > 52 ? `${cleanPath.slice(0, 52).replace(/\/$/, "")}…` : cleanPath;
    return {
      domain,
      pathLabel: `${domain}${truncatedPath}`,
    };
  } catch {
    return { domain: rawUrl, pathLabel: rawUrl };
  }
}

function decodeXmlAndHtml(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, "&")
    .replace(/&#0?39;|&apos;|&rsquo;|&lsquo;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&copy;/gi, "©")
    .replace(/&mdash;|&ndash;/gi, "—")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) && n > 0 && n < 65535 ? String.fromCharCode(n) : " ";
    })
    .replace(/&#(\d+);/gi, (_m, dec) => {
      const n = Number(dec);
      return Number.isFinite(n) && n > 0 && n < 65535 ? String.fromCharCode(n) : " ";
    })
    .replace(/\s+/g, " ")
    .trim();
}

function extractXmlTag(block: string, tag: string): string {
  const regex = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = block.match(regex);
  return match ? match[1] : "";
}

async function fetchWithTimeout(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 5500
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { headers, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWebResults(
  query: string,
  pageOffset = 1
): Promise<Array<Omit<SourceItem, "id">>> {
  try {
    const firstParam = pageOffset > 1 ? `&first=${pageOffset}` : "";
    const url = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(query)}${firstParam}`;
    const res = await fetchWithTimeout(url, {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept: "application/rss+xml, application/xml, text/xml;q=0.9",
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
    const results: Array<Omit<SourceItem, "id">> = [];

    for (const item of items) {
      const link = decodeXmlAndHtml(extractXmlTag(item, "link"));
      const title = decodeXmlAndHtml(extractXmlTag(item, "title"));
      const description = decodeXmlAndHtml(extractXmlTag(item, "description"));
      if (!link || (!link.startsWith("http://") && !link.startsWith("https://"))) continue;
      if (!title || link.includes("duckduckgo.com")) continue;
      const { domain, pathLabel } = getHostnameAndPath(link);
      results.push({
        url: link,
        title,
        domain,
        pathLabel,
        snippet: description || undefined,
        sourceType: "web",
      });
    }

    return results;
  } catch {
    return [];
  }
}

async function fetchGoogleNewsResults(
  query: string,
  page = 1,
  perPage = 16
): Promise<{ items: Array<Omit<SourceItem, "id">>; hasNextPage: boolean }> {
  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
      query
    )}&hl=en-US&gl=US&ceid=US:en`;
    const res = await fetchWithTimeout(url, {
      "User-Agent": "Mozilla/5.0",
      Accept: "application/rss+xml, application/xml, text/xml;q=0.9",
    });
    if (!res.ok) return { items: [], hasNextPage: false };
    const xml = await res.text();
    const rawItems = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
    const start = (page - 1) * perPage;
    const sliced = rawItems.slice(start, start + perPage);
    const hasNextPage = rawItems.length > start + perPage;

    const results: Array<Omit<SourceItem, "id">> = [];
    for (const item of sliced) {
      const link = decodeXmlAndHtml(extractXmlTag(item, "link"));
      const rawTitle = decodeXmlAndHtml(extractXmlTag(item, "title"));
      const pubDateRaw = decodeXmlAndHtml(extractXmlTag(item, "pubDate"));
      const publisher = decodeXmlAndHtml(extractXmlTag(item, "source"));
      if (!link || (!link.startsWith("http://") && !link.startsWith("https://"))) continue;
      if (!rawTitle) continue;

      let title = rawTitle;
      if (publisher && title.endsWith(` - ${publisher}`)) {
        title = title.slice(0, -(` - ${publisher}`.length)).trim();
      }

      let formattedDate: string | undefined;
      if (pubDateRaw) {
        const parsed = Date.parse(pubDateRaw);
        if (!Number.isNaN(parsed)) {
          formattedDate = new Date(parsed).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
          });
        }
      }

      const { domain } = getHostnameAndPath(link);
      results.push({
        url: link,
        title,
        domain: publisher || domain,
        pathLabel: publisher || domain,
        snippet: formattedDate
          ? `Reported ${formattedDate}${publisher ? ` by ${publisher}` : ""}.`
          : undefined,
        sourceType: "news",
        publishedAt: formattedDate,
        publisher: publisher || undefined,
      });
    }

    return { items: results, hasNextPage };
  } catch {
    return { items: [], hasNextPage: false };
  }
}

function isPublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
      return false;
    }
    if (host.includes("duckduckgo.com")) return false;
    if (host.startsWith("[") || host.includes(":")) return false;
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const a = Number(ipv4[1]);
      const b = Number(ipv4[2]);
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        a >= 224
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function extractMetaImage(html: string, baseUrl: string): string | undefined {
  const headEnd = html.search(/<\/head>/i);
  const head = headEnd > -1 ? html.slice(0, headEnd) : html;
  const metaTags = head.match(/<meta\s+[^>]*>/gi) ?? [];

  let fallback: string | undefined;
  for (const tag of metaTags) {
    const propMatch = tag.match(/(?:property|name)\s*=\s*["']([^"']+)["']/i);
    if (!propMatch) continue;
    const key = propMatch[1].toLowerCase();
    if (
      key !== "og:image" &&
      key !== "og:image:secure_url" &&
      key !== "twitter:image" &&
      key !== "twitter:image:src"
    ) {
      continue;
    }
    const contentMatch = tag.match(/content\s*=\s*["']([^"']+)["']/i);
    if (!contentMatch) continue;
    const raw = decodeXmlAndHtml(contentMatch[1]).trim();
    if (!raw || raw.startsWith("data:")) continue;
    try {
      const resolved = new URL(raw, baseUrl).toString();
      if (!isPublicHttpUrl(resolved)) continue;
      if (/\.svg(\?|$)/i.test(resolved)) continue;
      if (key === "og:image" || key === "og:image:secure_url") {
        return resolved;
      }
      if (!fallback) fallback = resolved;
    } catch {
      continue;
    }
  }
  return fallback;
}

async function fetchPageThumbnail(rawUrl: string): Promise<string | undefined> {
  if (!isPublicHttpUrl(rawUrl)) return undefined;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1800);
  try {
    const res = await fetch(rawUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
      },
      redirect: "follow",
      signal: controller.signal,
    });
    if (!res.ok) return undefined;
    if (!isPublicHttpUrl(res.url || rawUrl)) return undefined;
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (!contentType.includes("text/html")) return undefined;

    const reader = res.body?.getReader();
    if (!reader) return undefined;
    const decoder = new TextDecoder("utf-8", { fatal: false });
    let html = "";
    let bytesRead = 0;
    const maxBytes = 65536;

    while (bytesRead < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        bytesRead += value.byteLength;
        html += decoder.decode(value, { stream: true });
        if (/<\/head>/i.test(html)) break;
      }
    }
    reader.cancel().catch(() => {});
    return extractMetaImage(html, res.url || rawUrl);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

async function enrichWebThumbnails(sources: SourceItem[], maxItems = 6): Promise<void> {
  const candidates = sources
    .filter((s) => (s.sourceType ?? "web") === "web" && !s.thumbnailUrl)
    .slice(0, maxItems);
  if (candidates.length === 0) return;

  const results = await Promise.allSettled(
    candidates.map((s) => fetchPageThumbnail(s.url))
  );
  results.forEach((res, idx) => {
    if (res.status === "fulfilled" && res.value) {
      candidates[idx].thumbnailUrl = res.value;
    }
  });
}

async function fetchReferenceResults(
  query: string,
  limit = 6,
  offset = 0
): Promise<Array<Omit<SourceItem, "id">>> {
  try {
    const apiUrl =
      `https://en.wikipedia.org/w/api.php?action=query&generator=search` +
      `&gsrsearch=${encodeURIComponent(query)}&gsrlimit=${limit}&gsroffset=${offset}` +
      `&prop=extracts|pageimages&exintro=1&explaintext=1&exchars=200&exlimit=max` +
      `&piprop=thumbnail&pithumbsize=240&pilimit=${limit}&format=json`;
    const res = await fetchWithTimeout(apiUrl, {
      "User-Agent": "GoatSearchApp/1.0 (https://goatsearch.example; contact@goatsearch.example)",
      Accept: "application/json",
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            index?: number;
            extract?: string;
            thumbnail?: { source?: string };
          }
        >;
      };
    };
    const pages = Object.values(data?.query?.pages ?? {}).sort(
      (a, b) => (a.index ?? 999) - (b.index ?? 999)
    );
    return pages
      .filter((item) => typeof item.title === "string" && item.title.trim().length > 0)
      .map((item) => {
        const title = item.title!.trim();
        const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
        const { domain, pathLabel } = getHostnameAndPath(url);
        const thumb = item.thumbnail?.source;
        return {
          url,
          title,
          domain,
          pathLabel,
          snippet: item.extract ? decodeXmlAndHtml(item.extract) : undefined,
          sourceType: "reference" as const,
          thumbnailUrl: thumb && thumb.startsWith("http") ? thumb : undefined,
        };
      });
  } catch {
    return [];
  }
}

async function fetchOpenverseImages(
  query: string,
  page = 1,
  perPage = 20
): Promise<{ images: ImageResult[]; hasNextPage: boolean }> {
  try {
    const apiUrl =
      `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}` +
      `&page_size=${perPage}&page=${page}&mature=false`;
    const res = await fetchWithTimeout(
      apiUrl,
      {
        "User-Agent": "GoatSearchApp/1.0",
        Accept: "application/json",
      },
      4500
    );
    if (!res.ok) return { images: [], hasNextPage: false };
    const data = (await res.json()) as {
      page_count?: number;
      results?: Array<{
        title?: string;
        url?: string;
        thumbnail?: string;
        foreign_landing_url?: string;
        width?: number;
        height?: number;
      }>;
    };
    const offset = (page - 1) * perPage;
    const images: ImageResult[] = [];
    for (const item of data?.results ?? []) {
      const thumbUrl = item.thumbnail || item.url;
      const fullUrl = item.foreign_landing_url || item.url;
      if (!thumbUrl || !fullUrl || !thumbUrl.startsWith("http") || !fullUrl.startsWith("http")) {
        continue;
      }
      const { domain } = getHostnameAndPath(fullUrl);
      images.push({
        id: offset + images.length + 1,
        title: (item.title || "Image").trim(),
        url: fullUrl,
        thumbUrl,
        domain,
        width: item.width,
        height: item.height,
      });
    }
    return {
      images,
      hasNextPage: typeof data?.page_count === "number" ? page < data.page_count : images.length >= perPage,
    };
  } catch {
    return { images: [], hasNextPage: false };
  }
}

async function fetchWikimediaImages(
  query: string,
  page = 1,
  perPage = 20
): Promise<{ images: ImageResult[]; hasNextPage: boolean }> {
  try {
    const offset = (page - 1) * perPage;
    const apiUrl =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
      `&gsrnamespace=6&gsrsearch=${encodeURIComponent(query)}` +
      `&gsrlimit=${perPage}&gsroffset=${offset}` +
      `&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=560&format=json`;
    const res = await fetchWithTimeout(apiUrl, {
      "User-Agent": "GoatSearchApp/1.0 (https://goatsearch.example; contact@goatsearch.example)",
      Accept: "application/json",
    });
    if (!res.ok) return { images: [], hasNextPage: false };
    const data = (await res.json()) as {
      error?: { code?: string };
      continue?: { gsroffset?: number };
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            index?: number;
            imageinfo?: Array<{
              url?: string;
              thumburl?: string;
              descriptionurl?: string;
              width?: number;
              height?: number;
              mime?: string;
            }>;
          }
        >;
      };
    };
    if (data?.error) return { images: [], hasNextPage: false };

    const pagesObj = data?.query?.pages ?? {};
    const sorted = Object.values(pagesObj).sort((a, b) => (a.index ?? 999) - (b.index ?? 999));

    const images: ImageResult[] = [];
    for (const p of sorted) {
      const info = p.imageinfo?.[0];
      if (!info) continue;
      if (info.mime && !info.mime.startsWith("image/")) continue;
      if (info.mime === "image/svg+xml" && (!info.thumburl || info.thumburl.endsWith(".svg"))) {
        continue;
      }
      const thumbUrl = info.thumburl || info.url;
      const fullUrl = info.descriptionurl || info.url;
      if (!thumbUrl || !fullUrl) continue;

      const cleanTitle = (p.title || "Image")
        .replace(/^File:/i, "")
        .replace(/\.[a-z0-9]{2,5}$/i, "")
        .replace(/[_-]+/g, " ")
        .trim();

      const { domain } = getHostnameAndPath(fullUrl);
      images.push({
        id: images.length + 1 + offset,
        title: cleanTitle || "Image",
        url: fullUrl,
        thumbUrl,
        domain,
        width: info.width,
        height: info.height,
      });
    }

    return {
      images,
      hasNextPage: Boolean(data.continue?.gsroffset) || images.length >= perPage,
    };
  } catch {
    return { images: [], hasNextPage: false };
  }
}

async function fetchBingImages(
  query: string,
  page = 1,
  perPage = 32
): Promise<{ images: ImageResult[]; hasNextPage: boolean }> {
  try {
    const first = (page - 1) * Math.max(20, perPage) + 1;
    const url = `https://www.bing.com/images/search?q=${encodeURIComponent(
      query
    )}&first=${first}&count=${Math.min(35, perPage)}&adlt=moderate`;
    const res = await fetchWithTimeout(
      url,
      {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
      4500
    );
    if (!res.ok) return { images: [], hasNextPage: false };
    const html = await res.text();
    const rawMatches = [...html.matchAll(/m="(\{[^"]*?murl[^"]*?\})"/g)];
    const offset = (page - 1) * perPage;
    const images: ImageResult[] = [];
    for (const match of rawMatches) {
      try {
        const obj = JSON.parse(
          match[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&")
        ) as {
          t?: string;
          murl?: string;
          turl?: string;
          purl?: string;
        };
        const thumbUrl = obj.turl || obj.murl;
        const fullUrl = obj.purl || obj.murl;
        if (!thumbUrl || !fullUrl || !thumbUrl.startsWith("http") || !fullUrl.startsWith("http")) {
          continue;
        }
        if (fullUrl.includes("duckduckgo.com")) continue;
        const { domain } = getHostnameAndPath(fullUrl);
        images.push({
          id: offset + images.length + 1,
          title: decodeXmlAndHtml(obj.t || domain || "Image"),
          url: fullUrl,
          thumbUrl,
          domain,
        });
      } catch {
        continue;
      }
      if (images.length >= perPage) break;
    }
    return {
      images,
      hasNextPage: images.length >= 12,
    };
  } catch {
    return { images: [], hasNextPage: false };
  }
}

async function fetchImages(
  query: string,
  page = 1,
  perPage = 32
): Promise<{ images: ImageResult[]; hasNextPage: boolean }> {
  // Search ALL web image sources in parallel so nothing is missed
  const [bingRes, openverseRes, wikiRes] = await Promise.all([
    fetchBingImages(query, page, perPage),
    fetchOpenverseImages(query, page, Math.min(20, perPage)),
    fetchWikimediaImages(query, page, Math.min(12, perPage)),
  ]);

  const seen = new Set<string>();
  const combined: ImageResult[] = [];
  const pushUnique = (item: ImageResult) => {
    const key = item.url.replace(/[?#].*$/, "").replace(/\/$/, "").toLowerCase();
    const thumbKey = item.thumbUrl.replace(/[?#].*$/, "").toLowerCase();
    if (seen.has(key) || seen.has(thumbKey)) return;
    if (key.includes("duckduckgo.com")) return;
    seen.add(key);
    seen.add(thumbKey);
    combined.push({ ...item, id: (page - 1) * perPage + combined.length + 1 });
  };

  // Prioritize broad all-web Bing Images, then interleave Openverse & Wikimedia Commons
  for (const img of bingRes.images) {
    pushUnique(img);
    if (combined.length >= perPage) break;
  }
  const extraCount = Math.max(openverseRes.images.length, wikiRes.images.length);
  for (let i = 0; i < extraCount && combined.length < perPage + 8; i++) {
    if (openverseRes.images[i]) pushUnique(openverseRes.images[i]);
    if (wikiRes.images[i]) pushUnique(wikiRes.images[i]);
  }

  return {
    images: combined.slice(0, Math.max(perPage, 24)),
    hasNextPage:
      bingRes.hasNextPage ||
      openverseRes.hasNextPage ||
      wikiRes.hasNextPage ||
      combined.length >= perPage,
  };
}

function collectVideoRenderers(node: unknown, out: Array<Record<string, unknown>>): void {
  if (!node || typeof node !== "object" || out.length >= 45) return;
  if (Array.isArray(node)) {
    for (const item of node) collectVideoRenderers(item, out);
    return;
  }
  const obj = node as Record<string, unknown>;
  if (obj.videoRenderer && typeof obj.videoRenderer === "object") {
    out.push(obj.videoRenderer as Record<string, unknown>);
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === "object") collectVideoRenderers(val, out);
  }
}

function readYtText(field: unknown): string {
  if (!field || typeof field !== "object") return "";
  const f = field as { simpleText?: string; runs?: Array<{ text?: string }> };
  if (typeof f.simpleText === "string") return f.simpleText;
  if (Array.isArray(f.runs)) return f.runs.map((r) => r.text || "").join("");
  return "";
}

function formatDurationSec(seconds: number): string | undefined {
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatViewsCount(views: number): string | undefined {
  if (!Number.isFinite(views) || views <= 0) return undefined;
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1).replace(/\.0$/, "")}M views`;
  if (views >= 1_000) return `${(views / 1_000).toFixed(1).replace(/\.0$/, "")}K views`;
  return `${views} views`;
}

function canonicalVideoKey(url: string): string {
  const ytMatch =
    url.match(/[?&]v=([a-zA-Z0-9_-]{11})/)?.[1] ||
    url.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/)?.[1];
  if (ytMatch) return `yt:${ytMatch}`;
  return url.replace(/[?#].*$/, "").replace(/\/$/, "").toLowerCase();
}

async function fetchYouTubeVideos(
  query: string,
  page = 1,
  limit = 16
): Promise<{ videos: VideoResult[]; hasNextPage: boolean }> {
  try {
    const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en`;
    const res = await fetchWithTimeout(ytUrl, {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9",
    });
    if (!res.ok) return { videos: [], hasNextPage: false };
    const html = await res.text();
    const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!match) return { videos: [], hasNextPage: false };
    const parsed = JSON.parse(match[1]) as unknown;
    const renderers: Array<Record<string, unknown>> = [];
    collectVideoRenderers(parsed, renderers);

    const seen = new Set<string>();
    const allVideos: VideoResult[] = [];
    for (const v of renderers) {
      const videoId = typeof v.videoId === "string" ? v.videoId : "";
      if (!videoId || seen.has(videoId)) continue;
      seen.add(videoId);
      const title = readYtText(v.title);
      if (!title) continue;
      const channel = readYtText(v.ownerText) || readYtText(v.longBylineText) || "YouTube";
      const duration = readYtText(v.lengthText) || undefined;
      const views = readYtText(v.shortViewCountText) || readYtText(v.viewCountText) || undefined;
      const snippet = readYtText(v.descriptionSnippet) || undefined;
      allVideos.push({
        id: allVideos.length + 1,
        title,
        url: `https://www.youtube.com/watch?v=${videoId}`,
        thumbUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        channel,
        duration,
        views,
        snippet,
      });
    }
    const start = (page - 1) * limit;
    return {
      videos: allVideos.slice(start, start + limit),
      hasNextPage: allVideos.length > start + limit,
    };
  } catch {
    return { videos: [], hasNextPage: false };
  }
}

async function fetchBingWebVideos(
  query: string,
  page = 1,
  limit = 16
): Promise<{ videos: VideoResult[]; hasNextPage: boolean }> {
  try {
    const first = (page - 1) * limit + 1;
    const url = `https://www.bing.com/videos/search?q=${encodeURIComponent(
      query
    )}&first=${first}&adlt=moderate`;
    const res = await fetchWithTimeout(
      url,
      {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
      4500
    );
    if (!res.ok) return { videos: [], hasNextPage: false };
    const html = await res.text();
    const matches = [...html.matchAll(/vrhm="(\{[^"]*?\})"/g)];
    const videos: VideoResult[] = [];
    for (const m of matches) {
      try {
        const obj = JSON.parse(
          m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&")
        ) as {
          vt?: string;
          murl?: string;
          pgurl?: string;
          du?: string;
          thid?: string;
        };
        const videoUrl = obj.murl || obj.pgurl;
        if (!videoUrl || !videoUrl.startsWith("http")) continue;
        if (videoUrl.includes("duckduckgo.com")) continue;
        const title = decodeXmlAndHtml(obj.vt || "");
        if (!title) continue;
        const { domain } = getHostnameAndPath(videoUrl);
        const ytId =
          videoUrl.match(/[?&]v=([a-zA-Z0-9_-]{11})/)?.[1] ||
          videoUrl.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/)?.[1];
        const thumbUrl = ytId
          ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`
          : obj.thid
            ? `https://ts1.mm.bing.net/th?id=${encodeURIComponent(obj.thid)}&w=480&h=270&c=7&rs=1&p=0`
            : undefined;
        videos.push({
          id: videos.length + 1,
          title,
          url: videoUrl,
          thumbUrl,
          channel: domain,
          duration: obj.du || undefined,
        });
      } catch {
        continue;
      }
      if (videos.length >= limit) break;
    }
    return { videos, hasNextPage: videos.length >= 10 };
  } catch {
    return { videos: [], hasNextPage: false };
  }
}

async function fetchDailymotionVideos(
  query: string,
  page = 1,
  limit = 6
): Promise<{ videos: VideoResult[]; hasNextPage: boolean }> {
  try {
    const dmUrl =
      `https://api.dailymotion.com/videos?search=${encodeURIComponent(query)}` +
      `&page=${page}&limit=${limit}&fields=id,title,url,thumbnail_480_url,duration,owner.screenname,views_total`;
    const res = await fetchWithTimeout(
      dmUrl,
      { "User-Agent": "GoatSearchApp/1.0", Accept: "application/json" },
      3500
    );
    if (!res.ok) return { videos: [], hasNextPage: false };
    const data = (await res.json()) as {
      has_more?: boolean;
      list?: Array<{
        title?: string;
        url?: string;
        thumbnail_480_url?: string;
        duration?: number;
        "owner.screenname"?: string;
        views_total?: number;
      }>;
    };
    const videos: VideoResult[] = [];
    for (const item of data?.list ?? []) {
      if (!item.title || !item.url) continue;
      videos.push({
        id: videos.length + 1,
        title: item.title,
        url: item.url,
        thumbUrl: item.thumbnail_480_url,
        channel: item["owner.screenname"] || "dailymotion.com",
        duration: typeof item.duration === "number" ? formatDurationSec(item.duration) : undefined,
        views: typeof item.views_total === "number" ? formatViewsCount(item.views_total) : undefined,
      });
    }
    return { videos, hasNextPage: Boolean(data?.has_more) };
  } catch {
    return { videos: [], hasNextPage: false };
  }
}

async function fetchArchiveVideos(
  query: string,
  page = 1,
  perPage = 8
): Promise<{ videos: VideoResult[]; hasNextPage: boolean }> {
  try {
    const start = (page - 1) * perPage;
    const archUrl =
      `https://archive.org/advancedsearch.php?q=${encodeURIComponent(query)}+AND+mediatype:movies` +
      `&fl[]=identifier&fl[]=title&fl[]=description&fl[]=creator&rows=${perPage}&start=${start}&output=json`;
    const res = await fetchWithTimeout(archUrl, { "User-Agent": "GoatSearchApp/1.0" }, 3500);
    if (!res.ok) return { videos: [], hasNextPage: false };
    const data = (await res.json()) as {
      response?: {
        numFound?: number;
        docs?: Array<{
          identifier?: string;
          title?: string;
          description?: string | string[];
          creator?: string | string[];
        }>;
      };
    };
    const docs = data?.response?.docs ?? [];
    const videos: VideoResult[] = docs
      .filter((d) => typeof d.identifier === "string" && typeof d.title === "string")
      .map((d, idx) => ({
        id: start + idx + 1,
        title: d.title!,
        url: `https://archive.org/details/${encodeURIComponent(d.identifier!)}`,
        thumbUrl: `https://archive.org/services/img/${encodeURIComponent(d.identifier!)}`,
        channel: Array.isArray(d.creator) ? d.creator[0] : d.creator || "archive.org",
        snippet: Array.isArray(d.description)
          ? decodeXmlAndHtml(d.description[0] || "").slice(0, 180)
          : typeof d.description === "string"
            ? decodeXmlAndHtml(d.description).slice(0, 180)
            : undefined,
      }));
    return {
      videos,
      hasNextPage: (data?.response?.numFound ?? 0) > start + perPage,
    };
  } catch {
    return { videos: [], hasNextPage: false };
  }
}

async function fetchVideos(
  query: string,
  page = 1,
  perPage = 20
): Promise<{ videos: VideoResult[]; hasNextPage: boolean }> {
  // Search YouTube first + Bing Videos (TikTok, Vimeo, news, any website) + Dailymotion in parallel
  const [ytRes, bingRes, dmRes] = await Promise.all([
    fetchYouTubeVideos(query, page, Math.min(16, perPage)),
    fetchBingWebVideos(query, page, Math.min(16, perPage)),
    fetchDailymotionVideos(query, page, 6),
  ]);

  const seen = new Set<string>();
  const combined: VideoResult[] = [];
  const pushUnique = (v: VideoResult) => {
    const key = canonicalVideoKey(v.url);
    if (seen.has(key)) return;
    seen.add(key);
    combined.push({ ...v, id: (page - 1) * perPage + combined.length + 1 });
  };

  // Prioritize YouTube results, then mix videos from any other websites (Bing/Dailymotion)
  for (const v of ytRes.videos.slice(0, Math.max(4, Math.ceil(perPage * 0.55)))) {
    pushUnique(v);
  }
  const nonYtBing = bingRes.videos.filter((v) => !v.url.includes("youtube.com"));
  for (let i = 0; i < Math.max(nonYtBing.length, dmRes.videos.length); i++) {
    if (nonYtBing[i]) pushUnique(nonYtBing[i]);
    if (dmRes.videos[i]) pushUnique(dmRes.videos[i]);
    if (combined.length >= perPage) break;
  }
  // Fill remaining slots with additional YouTube & Bing YouTube videos
  for (const v of [...ytRes.videos, ...bingRes.videos]) {
    if (combined.length >= perPage) break;
    pushUnique(v);
  }

  // Fallback to Internet Archive only if combined list is sparse
  let archHasMore = false;
  if (combined.length < 4) {
    const archRes = await fetchArchiveVideos(query, page, 8);
    archHasMore = archRes.hasNextPage;
    for (const v of archRes.videos) pushUnique(v);
  }

  return {
    videos: combined.slice(0, perPage),
    hasNextPage: ytRes.hasNextPage || bingRes.hasNextPage || dmRes.hasNextPage || archHasMore,
  };
}

async function fetchBooks(
  query: string,
  page = 1,
  perPage = 12
): Promise<{ books: BookResult[]; hasNextPage: boolean }> {
  try {
    const offset = (page - 1) * perPage;
    const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(
      query
    )}&limit=${perPage}&offset=${offset}`;
    const res = await fetchWithTimeout(url, {
      "User-Agent": "GoatSearch/1.0",
      Accept: "application/json",
    });
    if (!res.ok) return { books: [], hasNextPage: false };
    const data = (await res.json()) as {
      numFound?: number;
      docs?: Array<{
        key?: string;
        title?: string;
        author_name?: string[];
        first_publish_year?: number;
        cover_i?: number;
        edition_count?: number;
        has_fulltext?: boolean;
      }>;
    };

    const docs = data?.docs ?? [];
    const books: BookResult[] = docs
      .filter((d) => typeof d.title === "string" && typeof d.key === "string")
      .map((d, idx) => ({
        id: offset + idx + 1,
        title: d.title!,
        authors: Array.isArray(d.author_name) ? d.author_name.slice(0, 3) : [],
        year: typeof d.first_publish_year === "number" ? d.first_publish_year : undefined,
        coverUrl:
          typeof d.cover_i === "number"
            ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`
            : undefined,
        url: `https://openlibrary.org${d.key}`,
        editionCount: typeof d.edition_count === "number" ? d.edition_count : undefined,
        hasFullText: Boolean(d.has_fulltext),
      }));

    return {
      books,
      hasNextPage: (data?.numFound ?? 0) > offset + perPage,
    };
  } catch {
    return { books: [], hasNextPage: false };
  }
}

function parseAppQuery(rawQuery: string): { coreQuery: string; wantsApps: boolean } {
  const intentPattern =
    /\b(download|install|app|apps|apk|play\s*store|google\s*play|app\s*store|ios|iphone|ipad|android|mobile|free\s+app)\b/gi;
  const wantsApps = intentPattern.test(rawQuery);
  const stripped = rawQuery
    .replace(intentPattern, " ")
    .replace(/\b(for|from|on|the|get|free|official|latest|version)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return {
    coreQuery: stripped.length >= 2 ? stripped : rawQuery.trim(),
    wantsApps,
  };
}

function normalizeAppText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isRelevantAppName(appName: string, coreQuery: string, wantsApps: boolean): boolean {
  const normApp = normalizeAppText(appName);
  const normCore = normalizeAppText(coreQuery);
  if (!normApp || !normCore) return false;
  if (normApp === normCore) return true;
  if (normApp.startsWith(`${normCore} `)) return true;
  if (wantsApps) {
    const tokens = normCore.split(" ").filter((t) => t.length >= 2);
    if (tokens.length > 0 && tokens.every((t) => normApp.includes(t))) return true;
  }
  return false;
}

async function fetchPlayStoreDetail(pkgId: string): Promise<AppStoreResult | null> {
  if (!/^[a-zA-Z0-9._-]+$/.test(pkgId)) return null;
  const url = `https://play.google.com/store/apps/details?id=${encodeURIComponent(pkgId)}&hl=en&gl=US`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2200);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml;q=0.9",
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const html = await res.text();
    const rawTitle =
      html.match(/property=["']og:title["']\s+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/content=["']([^"']+)["']\s+property=["']og:title["']/i)?.[1];
    if (!rawTitle) return null;
    const name = decodeXmlAndHtml(rawTitle)
      .replace(/\s*[-–|]\s*Apps on Google Play$/i, "")
      .trim();
    const iconUrl = extractMetaImage(html, url);
    if (!name) return null;
    return {
      id: `play-${pkgId}`,
      name,
      store: "Google Play",
      url,
      iconUrl,
      packageId: pkgId,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPlayStoreApps(
  coreQuery: string,
  wantsApps: boolean
): Promise<{ exact: AppStoreResult[]; related: AppStoreResult[] }> {
  try {
    const searchUrl = `https://play.google.com/store/search?q=${encodeURIComponent(
      coreQuery
    )}&c=apps&hl=en&gl=US`;
    const res = await fetchWithTimeout(
      searchUrl,
      {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml;q=0.9",
      },
      3200
    );
    if (!res.ok) return { exact: [], related: [] };
    const html = await res.text();
    const pkgIds = [
      ...new Set(
        [...html.matchAll(/\/store\/apps\/details\?id=([a-zA-Z0-9._]+)/g)].map((m) => m[1])
      ),
    ].slice(0, 8);
    if (pkgIds.length === 0) return { exact: [], related: [] };

    const details = (await Promise.all(pkgIds.map((id) => fetchPlayStoreDetail(id)))).filter(
      (item): item is AppStoreResult => item !== null
    );
    const exact = details.filter((item) => isRelevantAppName(item.name, coreQuery, wantsApps));
    const related = details.filter((item) => !isRelevantAppName(item.name, coreQuery, wantsApps));
    return { exact, related };
  } catch {
    return { exact: [], related: [] };
  }
}

async function fetchAppleStoreApps(
  coreQuery: string,
  wantsApps: boolean
): Promise<{ exact: AppStoreResult[]; related: AppStoreResult[] }> {
  try {
    const apiUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
      coreQuery
    )}&entity=software&limit=8`;
    const res = await fetchWithTimeout(
      apiUrl,
      { "User-Agent": "GoatSearchApp/1.0", Accept: "application/json" },
      3000
    );
    if (!res.ok) return { exact: [], related: [] };
    const data = (await res.json()) as {
      results?: Array<{
        trackId?: number;
        artistId?: number;
        trackName?: string;
        artistName?: string;
        trackViewUrl?: string;
        artworkUrl100?: string;
        averageUserRating?: number;
        formattedPrice?: string;
        wrapperType?: string;
      }>;
    };
    const exact: AppStoreResult[] = [];
    const related: AppStoreResult[] = [];
    let primaryArtistId: number | undefined;

    for (const item of data?.results ?? []) {
      if (!item.trackName || !item.trackViewUrl) continue;
      const mapped: AppStoreResult = {
        id: `ios-${item.trackId || item.trackName}`,
        name: item.trackName,
        developer: item.artistName,
        store: "App Store",
        url: item.trackViewUrl,
        iconUrl: item.artworkUrl100,
        rating:
          typeof item.averageUserRating === "number"
            ? Math.round(item.averageUserRating * 10) / 10
            : undefined,
        price: item.formattedPrice,
      };
      if (isRelevantAppName(item.trackName, coreQuery, wantsApps)) {
        if (!primaryArtistId && typeof item.artistId === "number") {
          primaryArtistId = item.artistId;
        }
        exact.push(mapped);
      } else {
        related.push(mapped);
      }
    }

    // Fetch all related ecosystem apps from the same developer (e.g., Meta -> Messenger, Meta Business Suite, Meta AI)
    if (primaryArtistId) {
      try {
        const lookupRes = await fetchWithTimeout(
          `https://itunes.apple.com/lookup?id=${primaryArtistId}&entity=software&limit=10`,
          { "User-Agent": "GoatSearchApp/1.0", Accept: "application/json" },
          2600
        );
        if (lookupRes.ok) {
          const lookupData = (await lookupRes.json()) as {
            results?: Array<{
              wrapperType?: string;
              trackId?: number;
              trackName?: string;
              artistName?: string;
              trackViewUrl?: string;
              artworkUrl100?: string;
              averageUserRating?: number;
              formattedPrice?: string;
            }>;
          };
          const devApps: AppStoreResult[] = [];
          for (const item of lookupData?.results ?? []) {
            if (item.wrapperType !== "software" || !item.trackName || !item.trackViewUrl) continue;
            devApps.push({
              id: `ios-${item.trackId || item.trackName}`,
              name: item.trackName,
              developer: item.artistName,
              store: "App Store",
              url: item.trackViewUrl,
              iconUrl: item.artworkUrl100,
              rating:
                typeof item.averageUserRating === "number"
                  ? Math.round(item.averageUserRating * 10) / 10
                  : undefined,
              price: item.formattedPrice,
            });
          }
          // Place developer's own related apps ahead of generic search matches
          related.unshift(...devApps);
        }
      } catch {
        // ignore optional lookup error
      }
    }

    return { exact, related };
  } catch {
    return { exact: [], related: [] };
  }
}

async function fetchMicrosoftStoreApps(
  coreQuery: string,
  wantsApps: boolean
): Promise<{ exact: AppStoreResult[]; related: AppStoreResult[] }> {
  try {
    const apiUrl = `https://apps.microsoft.com/api/products/search?query=${encodeURIComponent(
      coreQuery
    )}&gl=US&hl=en-us&mediaType=all`;
    const res = await fetchWithTimeout(
      apiUrl,
      {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "application/json",
      },
      3000
    );
    if (!res.ok) return { exact: [], related: [] };
    const data = (await res.json()) as {
      productsList?: Array<{
        productId?: string;
        title?: string;
        publisherName?: string;
        iconUrl?: string;
        averageRating?: number;
        displayPrice?: string;
      }>;
    };
    const exact: AppStoreResult[] = [];
    const related: AppStoreResult[] = [];
    for (const item of (data?.productsList ?? []).slice(0, 6)) {
      if (!item.productId || !item.title) continue;
      const mapped: AppStoreResult = {
        id: `ms-${item.productId}`,
        name: item.title,
        developer: item.publisherName,
        store: "Microsoft Store",
        url: `https://apps.microsoft.com/detail/${encodeURIComponent(item.productId)}?hl=en-US&gl=US`,
        iconUrl: item.iconUrl && item.iconUrl.startsWith("http") ? item.iconUrl : undefined,
        rating:
          typeof item.averageRating === "number" && item.averageRating > 0
            ? Math.round(item.averageRating * 10) / 10
            : undefined,
        price: item.displayPrice || undefined,
      };
      if (isRelevantAppName(item.title, coreQuery, wantsApps)) {
        exact.push(mapped);
      } else {
        related.push(mapped);
      }
    }
    return { exact, related };
  } catch {
    return { exact: [], related: [] };
  }
}

async function fetchFDroidApps(
  coreQuery: string,
  wantsApps: boolean
): Promise<{ exact: AppStoreResult[]; related: AppStoreResult[] }> {
  try {
    const apiUrl = `https://search.f-droid.org/api/search_apps?q=${encodeURIComponent(coreQuery)}`;
    const res = await fetchWithTimeout(
      apiUrl,
      { "User-Agent": "GoatSearchApp/1.0", Accept: "application/json" },
      2800
    );
    if (!res.ok) return { exact: [], related: [] };
    const data = (await res.json()) as {
      apps?: Array<{
        name?: string;
        url?: string;
        icon?: string;
      }>;
    };
    const exact: AppStoreResult[] = [];
    const related: AppStoreResult[] = [];
    for (const item of (data?.apps ?? []).slice(0, 5)) {
      if (!item.name || !item.url) continue;
      const mapped: AppStoreResult = {
        id: `fdroid-${item.url}`,
        name: item.name,
        developer: "Open Source",
        store: "F-Droid",
        url: item.url,
        iconUrl: item.icon && item.icon.startsWith("http") ? item.icon : undefined,
        price: "Free",
      };
      if (isRelevantAppName(item.name, coreQuery, wantsApps)) {
        exact.push(mapped);
      } else {
        related.push(mapped);
      }
    }
    return { exact, related };
  } catch {
    return { exact: [], related: [] };
  }
}

async function fetchAptoideApps(
  coreQuery: string,
  wantsApps: boolean
): Promise<{ exact: AppStoreResult[]; related: AppStoreResult[] }> {
  try {
    const apiUrl = `https://ws75.aptoide.com/api/7/apps/search/query=${encodeURIComponent(
      coreQuery
    )}/limit=8`;
    const res = await fetchWithTimeout(
      apiUrl,
      { "User-Agent": "GoatSearchApp/1.0", Accept: "application/json" },
      3000
    );
    if (!res.ok) return { exact: [], related: [] };
    const data = (await res.json()) as {
      datalist?: {
        list?: Array<{
          name?: string;
          uname?: string;
          package?: string;
          icon?: string;
          developer?: { name?: string };
          stats?: { rating?: { avg?: number } };
          file?: { vername?: string };
        }>;
      };
    };
    const exact: AppStoreResult[] = [];
    const related: AppStoreResult[] = [];
    for (const item of data?.datalist?.list ?? []) {
      if (!item.name || !item.uname) continue;
      const url = `https://${encodeURIComponent(item.uname)}.en.aptoide.com/app`;
      const ratingRaw = item.stats?.rating?.avg;
      const mapped: AppStoreResult = {
        id: `aptoide-${item.package || item.uname}`,
        name: item.name,
        developer: item.developer?.name,
        store: "Aptoide",
        url,
        iconUrl: item.icon && item.icon.startsWith("http") ? item.icon : undefined,
        rating:
          typeof ratingRaw === "number" && ratingRaw > 0
            ? Math.round(ratingRaw * 10) / 10
            : undefined,
        price: "Free",
        packageId: item.package,
      };
      if (isRelevantAppName(item.name, coreQuery, wantsApps)) {
        exact.push(mapped);
      } else {
        related.push(mapped);
      }
    }
    return { exact, related };
  } catch {
    return { exact: [], related: [] };
  }
}

function detectDevicePlatform(rawDevice: unknown, userAgent: string): DevicePlatform {
  if (
    rawDevice === "android" ||
    rawDevice === "ios" ||
    rawDevice === "windows" ||
    rawDevice === "other"
  ) {
    return rawDevice;
  }
  const ua = userAgent.toLowerCase();
  if (ua.includes("android")) return "android";
  if (ua.includes("iphone") || ua.includes("ipad") || ua.includes("ipod")) return "ios";
  if (ua.includes("windows")) return "windows";
  return "other";
}

function isStoreAllowedForDevice(store: string, device: DevicePlatform): boolean {
  if (device === "other") return true;
  if (device === "android") {
    return store !== "App Store" && store !== "Microsoft Store";
  }
  if (device === "ios") {
    return store === "App Store";
  }
  if (device === "windows") {
    return store === "Microsoft Store";
  }
  return true;
}

function canonicalAppKey(url: string): string {
  const playPkg = url.match(
    /play\.google\.com\/store\/apps\/details\?[^#]*\bid=([a-zA-Z0-9._-]+)/i
  )?.[1];
  if (playPkg) return `play:${playPkg.toLowerCase()}`;
  const appleId = url.match(/apps\.apple\.com\/[^/]+\/app\/[^?#]*\bid(\d+)/i)?.[1];
  if (appleId) return `apple:${appleId}`;
  const msId = url.match(/apps\.microsoft\.com\/detail\/([a-zA-Z0-9]+)/i)?.[1];
  if (msId) return `ms:${msId.toLowerCase()}`;
  const aptoideSlug = url.match(/https?:\/\/([^./]+)\.en\.aptoide\.com/i)?.[1];
  if (aptoideSlug) return `aptoide:${aptoideSlug.toLowerCase()}`;
  return url.replace(/[?#].*$/, "").replace(/\/$/, "").toLowerCase();
}

function buildAndroidMirrorLinks(primaryApp: AppStoreResult): AppStoreResult[] {
  const pkg = primaryApp.packageId || primaryApp.name;
  const base = {
    developer: primaryApp.developer,
    iconUrl: primaryApp.iconUrl,
    price: "Free",
    packageId: primaryApp.packageId,
  };
  return [
    {
      ...base,
      id: `uptodown-${pkg}`,
      name: primaryApp.name,
      store: "Uptodown",
      url: `https://en.uptodown.com/android/search/${encodeURIComponent(primaryApp.name)}`,
    },
    {
      ...base,
      id: `apkpure-${pkg}`,
      name: primaryApp.name,
      store: "APKPure",
      url: `https://apkpure.com/search?q=${encodeURIComponent(pkg)}`,
    },
    {
      ...base,
      id: `apkmirror-${pkg}`,
      name: primaryApp.name,
      store: "APKMirror",
      url: `https://www.apkmirror.com/?post_type=app_release&searchtype=apk&s=${encodeURIComponent(pkg)}`,
    },
  ];
}

async function fetchAppStoreLinks(
  rawQuery: string,
  device: DevicePlatform = "other"
): Promise<AppStoreResult[]> {
  const { coreQuery, wantsApps } = parseAppQuery(rawQuery);
  if (coreQuery.length < 2) return [];
  const wordCount = coreQuery.split(/\s+/).length;
  if (!wantsApps && wordCount > 3) return [];

  const wantAndroid = device === "android" || device === "other";
  const wantIos = device === "ios" || device === "other";
  const wantWindows = device === "windows" || device === "other";

  const empty = { exact: [] as AppStoreResult[], related: [] as AppStoreResult[] };
  const [playRes, aptoideRes, appleRes, msRes, fdroidRes] = await Promise.all([
    wantAndroid ? fetchPlayStoreApps(coreQuery, wantsApps) : Promise.resolve(empty),
    wantAndroid ? fetchAptoideApps(coreQuery, wantsApps) : Promise.resolve(empty),
    wantIos ? fetchAppleStoreApps(coreQuery, wantsApps) : Promise.resolve(empty),
    wantWindows ? fetchMicrosoftStoreApps(coreQuery, wantsApps) : Promise.resolve(empty),
    wantAndroid ? fetchFDroidApps(coreQuery, wantsApps) : Promise.resolve(empty),
  ]);

  const hasExactMatch =
    playRes.exact.length > 0 ||
    aptoideRes.exact.length > 0 ||
    appleRes.exact.length > 0 ||
    msRes.exact.length > 0 ||
    fdroidRes.exact.length > 0;

  if (!hasExactMatch && !wantsApps) return [];

  // Build extra Android mirror store links (Uptodown, APKPure, APKMirror) for the primary matched app
  const primaryAndroidApp = playRes.exact[0] || aptoideRes.exact[0];
  const mirrorLinks =
    wantAndroid && primaryAndroidApp ? buildAndroidMirrorLinks(primaryAndroidApp) : [];

  const ordered: AppStoreResult[] = [
    // Exact primary matches across the device's stores first
    ...playRes.exact.slice(0, 2),
    ...aptoideRes.exact.slice(0, 2),
    ...mirrorLinks,
    ...appleRes.exact.slice(0, 2),
    ...msRes.exact.slice(0, 2),
    ...fdroidRes.exact.slice(0, 2),
    // Then related ecosystem apps (e.g. Messenger, Instagram, Meta Business Suite, Facebook Lite, etc.)
    ...playRes.related.slice(0, 6),
    ...aptoideRes.related.slice(0, 4),
    ...appleRes.related.slice(0, 8),
    ...msRes.related.slice(0, 3),
    ...fdroidRes.related.slice(0, 2),
  ];

  const seen = new Set<string>();
  const unique: AppStoreResult[] = [];
  for (const app of ordered) {
    if (!isStoreAllowedForDevice(app.store, device)) continue;
    const key = app.store === "Uptodown" || app.store === "APKPure" || app.store === "APKMirror"
      ? `${app.store}:${app.name.toLowerCase()}`
      : canonicalAppKey(app.url);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(app);
    if (unique.length >= 18) break;
  }
  return unique;
}

function mergeSourceStoreLinks(
  storeApps: AppStoreResult[],
  sources: SourceItem[],
  device: DevicePlatform = "other"
): AppStoreResult[] {
  const seen = new Set(storeApps.map((a) => canonicalAppKey(a.url)));
  const merged = [...storeApps];

  for (const src of sources) {
    if (merged.length >= 20) break;
    const key = canonicalAppKey(src.url);
    if (seen.has(key)) continue;
    let store: string | null = null;
    if (/play\.google\.com\/store\/apps\/details/i.test(src.url)) store = "Google Play";
    else if (/apps\.apple\.com\/.*\/app\//i.test(src.url)) store = "App Store";
    else if (/apps\.microsoft\.com\/detail\//i.test(src.url)) store = "Microsoft Store";
    else if (/f-droid\.org\/.*\/packages\//i.test(src.url)) store = "F-Droid";
    else if (/\.aptoide\.com\//i.test(src.url)) store = "Aptoide";
    else if (/galaxystore\.samsung\.com\//i.test(src.url)) store = "Galaxy Store";
    else if (/amazon\.com\/.*\/dp\//i.test(src.url) && /app|store|android/i.test(src.title)) {
      store = "Amazon Appstore";
    } else if (/apkpure\.com\//i.test(src.url)) store = "APKPure";
    else if (/apkmirror\.com\/apk\//i.test(src.url)) store = "APKMirror";
    else if (/uptodown\.com\/android/i.test(src.url)) store = "Uptodown";
    else if (/appgallery\.huawei\.com\//i.test(src.url)) store = "AppGallery";

    if (!store || !isStoreAllowedForDevice(store, device)) continue;
    seen.add(key);
    merged.push({
      id: `src-app-${src.id}`,
      name: src.title
        .replace(/^\u200e+/, "")
        .replace(
          /\s*[-–|]\s*(Apps on Google Play|on the App Store|App Store|Microsoft Store|(?:Free\s+)?download and install on Windows|APK.*|Android).*$/i,
          ""
        )
        .replace(/\s+App$/i, "")
        .trim(),
      store,
      url: src.url,
      iconUrl: src.thumbnailUrl,
    });
  }

  return merged;
}

async function collectAllWebResults(
  query: string,
  mode: SearchMode,
  page = 1
): Promise<{ sources: SourceItem[]; hasNextPage: boolean }> {
  if (mode === "news") {
    const news = await fetchGoogleNewsResults(query, page, 16);
    const sources = news.items.map((item, idx) => ({
      id: (page - 1) * 16 + idx + 1,
      ...item,
    }));
    return { sources, hasNextPage: news.hasNextPage };
  }

  const seenUrls = new Set<string>();
  const collected: SourceItem[] = [];
  const idBase = (page - 1) * 20;

  if (page === 1) {
    const [webItems, refItems, newsResult] = await Promise.all([
      fetchWebResults(query, 1),
      fetchReferenceResults(query, 5, 0),
      fetchGoogleNewsResults(query, 1, 6),
    ]);

    const ordered = [...webItems, ...refItems, ...newsResult.items];
    for (const item of ordered) {
      const normalized = item.url.replace(/\/$/, "");
      if (seenUrls.has(normalized)) continue;
      if (normalized.includes("duckduckgo.com")) continue;
      seenUrls.add(normalized);
      collected.push({
        id: idBase + collected.length + 1,
        ...item,
      });
      if (collected.length >= 25) break;
    }

    return {
      sources: collected,
      hasNextPage: newsResult.hasNextPage || refItems.length >= 5,
    };
  }

  // Page 2+: fetch genuinely fresh offset-paginated reference and news results
  // (avoiding Bing RSS which ignores the `first` offset and repeats Page 1 URLs).
  const refOffset = 5 + (page - 2) * 10;
  const newsStart = 6 + (page - 2) * 10;
  const [refItems, allNews] = await Promise.all([
    fetchReferenceResults(query, 10, refOffset),
    fetchGoogleNewsResults(query, 1, 100),
  ]);

  const newsSlice = allNews.items.slice(newsStart, newsStart + 10);
  const ordered = [...refItems, ...newsSlice];
  for (const item of ordered) {
    const normalized = item.url.replace(/\/$/, "");
    if (seenUrls.has(normalized)) continue;
    if (normalized.includes("duckduckgo.com")) continue;
    seenUrls.add(normalized);
    collected.push({
      id: idBase + collected.length + 1,
      ...item,
    });
    if (collected.length >= 20) break;
  }

  const hasMoreRef = refItems.length >= 10;
  const hasMoreNews = allNews.items.length > newsStart + 10;

  return {
    sources: collected,
    hasNextPage: hasMoreRef || hasMoreNews,
  };
}

function buildSystemInstruction(mode: SearchMode): string {
  const shared = [
    "You are Goat Search, a crisp, accurate web search engine.",
    "You will be given the user's query and real live web results numbered [1], [2], etc.",
    "Write clearly in clean Markdown with short paragraphs, concise bullets, and zero fluff.",
    "Cite matching web results inline using [1], [2] where relevant. Do NOT invent URLs or mention DuckDuckGo.",
    "At the very end of your response, add a separate final block using this exact marker line:",
    "---RELATED---",
    "followed by 3 to 4 concise follow-up search queries (one per line, no bullets or numbers, each under 8 words).",
  ];

  if (mode === "news") {
    shared.push(
      "Summarize the latest news stories and dates cleanly using the retrieved news items.",
      "Lead with a 2-sentence headline overview, then list the key updates."
    );
  } else if (mode === "goat") {
    shared.push(
      "You are in Goat Facts mode. Highlight fascinating facts, standout records, or 'Greatest Of All Time' angles."
    );
  } else {
    shared.push(
      "Lead immediately with a direct, scannable 2–3 sentence answer.",
      "Then provide 3–4 concise bullet points covering the most useful facts."
    );
  }

  return shared.join("\n");
}

function parseAnswerAndRelated(rawText: string): {
  answer: string;
  relatedQueries: string[];
} {
  const marker = "---RELATED---";
  const idx = rawText.lastIndexOf(marker);
  if (idx === -1) {
    return { answer: rawText.trim(), relatedQueries: [] };
  }

  const answer = rawText.slice(0, idx).trim();
  const tail = rawText.slice(idx + marker.length).trim();
  const relatedQueries = tail
    .split("\n")
    .map((line) => line.replace(/^[-*\d.)\s]+/, "").trim())
    .filter((line) => line.length >= 3 && line.length <= 90)
    .slice(0, 4);

  return { answer, relatedQueries };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  const ai = process.env.GEMINI_API_KEY
    ? new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } },
      })
    : null;

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // SSRF-safe image proxy so search pictures and thumbnails load reliably across all browsers
  app.get("/api/img", async (req, res) => {
    const rawUrl = typeof req.query?.url === "string" ? req.query.url.trim() : "";
    if (!rawUrl || !isPublicHttpUrl(rawUrl)) {
      res.status(400).end();
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const upstream = await fetch(rawUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        },
        redirect: "follow",
        signal: controller.signal,
      });
      if (!upstream.ok || !isPublicHttpUrl(upstream.url || rawUrl)) {
        res.status(404).end();
        return;
      }
      const contentType = (upstream.headers.get("content-type") || "").toLowerCase();
      if (!contentType.startsWith("image/")) {
        res.status(415).end();
        return;
      }
      const arrayBuf = await upstream.arrayBuffer();
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 6 * 1024 * 1024) {
        res.status(413).end();
        return;
      }
      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.send(Buffer.from(arrayBuf));
    } catch {
      res.status(502).end();
    } finally {
      clearTimeout(timer);
    }
  });

  app.post("/api/search", async (req, res) => {
    try {
      const rawQuery = typeof req.body?.query === "string" ? req.body.query.trim() : "";
      if (!rawQuery) {
        res.status(400).json({ error: "Please enter a search query." });
        return;
      }
      if (rawQuery.length > 400) {
        res.status(400).json({ error: "Search query must be 400 characters or fewer." });
        return;
      }

      const rawMode = typeof req.body?.mode === "string" ? req.body.mode : "all";
      const mode: SearchMode = VALID_MODES.has(rawMode) ? (rawMode as SearchMode) : "all";
      const requestedPage = Number(req.body?.page);
      const page =
        Number.isFinite(requestedPage) && requestedPage >= 1
          ? Math.min(20, Math.round(requestedPage))
          : 1;

      const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
      const history: FollowUpMessage[] = rawHistory
        .filter(
          (entry: unknown): entry is FollowUpMessage =>
            Boolean(entry) &&
            typeof entry === "object" &&
            ((entry as FollowUpMessage).role === "user" ||
              (entry as FollowUpMessage).role === "assistant") &&
            typeof (entry as FollowUpMessage).content === "string" &&
            (entry as FollowUpMessage).content.trim().length > 0
        )
        .slice(-6);

      // Dedicated vertical tabs: Images, Videos, Books
      if (mode === "images") {
        const result = await fetchImages(rawQuery, page, 32);
        res.json({
          query: rawQuery,
          mode,
          page,
          hasNextPage: result.hasNextPage,
          answer: "",
          sources: [],
          images: result.images,
          videos: [],
          books: [],
          apps: [],
          searchQueries: [],
          relatedQueries: [],
        });
        return;
      }

      if (mode === "videos") {
        const result = await fetchVideos(rawQuery, page, 20);
        res.json({
          query: rawQuery,
          mode,
          page,
          hasNextPage: result.hasNextPage,
          answer: "",
          sources: [],
          images: [],
          videos: result.videos,
          books: [],
          apps: [],
          searchQueries: [],
          relatedQueries: [],
        });
        return;
      }

      if (mode === "books") {
        const result = await fetchBooks(rawQuery, page, 12);
        res.json({
          query: rawQuery,
          mode,
          page,
          hasNextPage: result.hasNextPage,
          answer: "",
          sources: [],
          images: [],
          videos: [],
          books: result.books,
          apps: [],
          searchQueries: [],
          relatedQueries: [],
        });
        return;
      }

      const device = detectDevicePlatform(
        req.body?.device,
        String(req.headers["user-agent"] || "")
      );
      const includeInlineMedia = page === 1 && (mode === "all" || mode === "goat");
      const [webPack, inlineImagesRes, inlineVideosRes, storeApps] = await Promise.all([
        collectAllWebResults(rawQuery, mode, page),
        includeInlineMedia
          ? fetchImages(rawQuery, 1, 10).catch(() => ({ images: [] as ImageResult[], hasNextPage: false }))
          : Promise.resolve({ images: [] as ImageResult[], hasNextPage: false }),
        includeInlineMedia
          ? fetchVideos(rawQuery, 1, 6).catch(() => ({ videos: [] as VideoResult[], hasNextPage: false }))
          : Promise.resolve({ videos: [] as VideoResult[], hasNextPage: false }),
        includeInlineMedia
          ? fetchAppStoreLinks(rawQuery, device).catch(() => [] as AppStoreResult[])
          : Promise.resolve([] as AppStoreResult[]),
      ]);
      const { sources, hasNextPage } = webPack;
      const apps = includeInlineMedia ? mergeSourceStoreLinks(storeApps, sources, device) : [];

      let answer = "";
      let relatedQueries: string[] = [];

      // Synthesize collapsible AI overview on page 1 (or follow-up turns)
      // while enriching top web results with og:image thumbnails in parallel.
      const shouldSynthesize = page === 1 || history.length > 0;
      const thumbTask =
        page === 1 && mode !== "news" ? enrichWebThumbnails(sources, 6) : Promise.resolve();

      const synthTask = (async () => {
        if (!shouldSynthesize || !ai) return;
        const sourceContext = sources
          .slice(0, 10)
          .map(
            (s) =>
              `[${s.id}] ${s.title} (${s.domain}${s.publishedAt ? `, ${s.publishedAt}` : ""})${
                s.snippet ? `: ${s.snippet}` : ""
              }`
          )
          .join("\n");

        const historyBlock =
          history.length > 0
            ? history
                .map((m) =>
                  m.role === "user"
                    ? `Previous query: ${m.content.slice(0, 260)}`
                    : `Previous answer: ${m.content.slice(0, 750)}`
                )
                .join("\n\n") + "\n\n"
            : "";

        try {
          const interaction = await ai.interactions.create(
            {
              model: "gemini-3.5-flash-lite",
              input: `${historyBlock}Search query: ${rawQuery}\n\nCollected web results:\n${
                sourceContext || "No direct web snippets matched; answer accurately without inventing URLs."
              }`,
              system_instruction: buildSystemInstruction(mode),
              generation_config: {
                thinking_level: "minimal",
              },
              store: false,
            },
            { timeout: 10000, maxRetries: 0 } as never
          );
          const rawText = (interaction.output_text || "").trim();
          if (rawText) {
            const parsed = parseAnswerAndRelated(rawText);
            answer = parsed.answer;
            relatedQueries = parsed.relatedQueries;
          }
        } catch (err) {
          console.warn(
            "[/api/search] synthesis fallback:",
            (err as { status?: number; message?: string })?.status || err
          );
        }
      })();

      await Promise.all([thumbTask, synthTask]);

      res.json({
        query: rawQuery,
        mode,
        page,
        hasNextPage,
        answer,
        sources,
        images: inlineImagesRes.images,
        videos: inlineVideosRes.videos,
        books: [],
        apps,
        searchQueries: [],
        relatedQueries,
      });
    } catch (error) {
      console.error("[/api/search] error:", error);
      res.status(500).json({ error: "Search failed. Please try again." });
    }
  });

  app.get("/ads.txt", (_req, res) => {
    const adsPath = path.resolve(__dirname, "public", "ads.txt");
    if (fs.existsSync(adsPath)) {
      res.type("text/plain").sendFile(adsPath);
      return;
    }
    res.type("text/plain").send("google.com, pub-3574808366120506, DIRECT, f08c47fec0942fa0\n");
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build output missing. Run npm run build first.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Goat Search listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
