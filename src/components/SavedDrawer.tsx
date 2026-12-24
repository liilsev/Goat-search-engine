import React, { useEffect, useState } from "react";
import { Bookmark, Clock, ExternalLink, Search, Trash2, X } from "lucide-react";
import type { BookmarkItem, HistoryItem, SearchMode } from "../types";

export type DrawerTab = "bookmarks" | "history";

interface SavedDrawerProps {
  open: boolean;
  initialTab?: DrawerTab;
  onClose: () => void;
  bookmarks: BookmarkItem[];
  history: HistoryItem[];
  onRemoveBookmark: (url: string) => void;
  onClearHistory: () => void;
  onRemoveHistoryItem: (id: string) => void;
  onSelectQuery: (query: string, mode: SearchMode) => void;
}

function formatRelativeDate(timestamp: number): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export const SavedDrawer: React.FC<SavedDrawerProps> = ({
  open,
  initialTab = "bookmarks",
  onClose,
  bookmarks,
  history,
  onRemoveBookmark,
  onClearHistory,
  onRemoveHistoryItem,
  onSelectQuery,
}) => {
  const [activeTab, setActiveTab] = useState<DrawerTab>(initialTab);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Saved items and search history"
    >
      <div
        className="absolute inset-0 bg-black/25 dark:bg-black/55 backdrop-blur-md transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative w-full max-w-md glass-modal border-r-0 border-y-0 h-full flex flex-col animate-fade-up">
        <div className="flex items-center justify-between px-6 py-5 border-b border-line">
          <h2 className="font-serif-editorial text-xl font-semibold text-ink">Library</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close library"
            className="p-2 rounded-lg text-ink-subtle hover:text-ink hover:bg-surface transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 pt-4 pb-3 border-b border-line">
          <div className="inline-flex items-center gap-1 p-1 glass-input rounded-xl w-full">
            <button
              type="button"
              onClick={() => setActiveTab("bookmarks")}
              className={`flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === "bookmarks"
                  ? "bg-accent-soft text-accent"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Saved</span>
              <span className="font-mono text-xs tabular-nums opacity-75">
                {bookmarks.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("history")}
              className={`flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === "history"
                  ? "bg-accent-soft text-accent"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>History</span>
              <span className="font-mono text-xs tabular-nums opacity-75">
                {history.length}
              </span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {activeTab === "bookmarks" ? (
            bookmarks.length === 0 ? (
              <div className="py-16 text-center">
                <Bookmark className="w-7 h-7 text-ink-subtle mx-auto mb-3" strokeWidth={1.5} />
                <p className="text-sm font-medium text-ink">No saved links yet</p>
                <p className="text-xs text-ink-subtle mt-1.5 max-w-[26ch] mx-auto leading-relaxed">
                  Bookmark any source from your search results to keep it handy here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {bookmarks.map((item) => (
                  <li key={item.id} className="py-4">
                    <div className="flex items-start gap-3">
                      <div className="flex-1 min-w-0">
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm font-medium text-ink hover:text-accent transition-colors leading-snug inline-flex items-start gap-1.5"
                        >
                          <span className="line-clamp-2">{item.title}</span>
                          <ExternalLink
                            className="w-3.5 h-3.5 shrink-0 mt-0.5 text-ink-subtle"
                            aria-hidden="true"
                          />
                        </a>
                        <div className="flex items-center gap-1.5 text-xs text-ink-subtle mt-1">
                          <span className="truncate">{item.domain}</span>
                          <span aria-hidden="true">·</span>
                          <span className="shrink-0 tabular-nums">
                            {formatRelativeDate(item.savedAt)}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveBookmark(item.url)}
                        aria-label={`Remove ${item.title}`}
                        className="p-1.5 rounded-lg text-ink-subtle hover:text-ink hover:bg-surface transition-colors shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )
          ) : history.length === 0 ? (
            <div className="py-16 text-center">
              <Clock className="w-7 h-7 text-ink-subtle mx-auto mb-3" strokeWidth={1.5} />
              <p className="text-sm font-medium text-ink">No search history</p>
              <p className="text-xs text-ink-subtle mt-1.5 max-w-[26ch] mx-auto leading-relaxed">
                Your recent searches are saved privately on this device.
              </p>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between pb-2 mb-1 border-b border-line">
                <span className="text-xs text-ink-subtle">Recent activity</span>
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="text-xs font-medium text-ink-muted hover:text-ink transition-colors cursor-pointer"
                >
                  Clear all
                </button>
              </div>
              <ul className="divide-y divide-line">
                {history.map((item) => (
                  <li key={item.id} className="py-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectQuery(item.query, item.mode);
                        onClose();
                      }}
                      className="flex-1 min-w-0 flex items-start gap-2.5 text-left group cursor-pointer"
                    >
                      <Search
                        className="w-3.5 h-3.5 text-ink-subtle shrink-0 mt-1"
                        aria-hidden="true"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-ink group-hover:text-accent transition-colors truncate">
                          {item.query}
                        </p>
                        <p className="text-xs text-ink-subtle mt-0.5 flex items-center gap-1.5">
                          <span className="capitalize">{item.mode}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatRelativeDate(item.timestamp)}
                          </span>
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveHistoryItem(item.id)}
                      aria-label={`Remove ${item.query} from history`}
                      className="p-1.5 rounded-lg text-ink-subtle hover:text-ink hover:bg-surface transition-colors shrink-0 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
