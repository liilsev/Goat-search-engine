import React from "react";
import { Image as ImageIcon, Moon, Sun } from "lucide-react";
import { GoatLogo } from "./GoatLogo";
import type { DrawerTab } from "./SavedDrawer";

interface HomeViewProps {
  bookmarkCount: number;
  onOpenLibrary: (tab: DrawerTab) => void;
  onOpenWallpaper: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  bookmarkCount,
  onOpenLibrary,
  onOpenWallpaper,
  isDark,
  onToggleTheme,
}) => {
  return (
    <div className="glass-canvas flex flex-col text-ink">
      <main className="relative flex-1 w-full max-w-5xl mx-auto px-6">
        {/* Quiet utility actions tucked top-right */}
        <div className="flex items-center justify-end gap-2 pt-4">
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

        {/* Goat Logo & Engine Name anchored at the top — Follows Browser Theme Color */}
        <section
          aria-label="Goat Search"
          className="flex flex-col items-center text-center pt-3 pb-10 sm:pb-12"
        >
          <div className="mb-3">
            <GoatLogo
              className="w-32 h-32 sm:w-36 sm:h-36 mx-auto"
              fallbackIconClassName="w-14 h-14"
              label="Goat Search logo"
            />
          </div>

          <h1
            className="font-serif-editorial font-semibold tracking-tight text-accent leading-[1.05] transition-colors duration-200"
            style={{ fontSize: "clamp(2.5rem, 5vw, 3.75rem)", textWrap: "balance" }}
          >
            Goat Search
          </h1>
        </section>
      </main>

      {/* Quiet Minimal Clear Glass Footer */}
      <footer className="border-t border-line bg-surface/50 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-6 py-5 flex items-center justify-between gap-4 text-xs text-ink-subtle">
          <div className="flex items-center gap-2">
            <span className="font-serif-editorial font-semibold text-accent text-sm">Goat</span>
            <span aria-hidden="true">·</span>
            <span>Use your browser bar with</span>
            <code className="font-mono text-[11px] text-ink-muted">/?q=query</code>
          </div>
          <button
            type="button"
            onClick={() => onOpenLibrary("history")}
            className="hover:text-ink transition-colors whitespace-nowrap cursor-pointer"
          >
            History
          </button>
        </div>
      </footer>
    </div>
  );
};
