import React, { useState } from "react";
import { ArrowUpRight, Check, Copy, Image as ImageIcon, Moon, Mountain, Sun, X } from "lucide-react";
import { SPONSOR_ADS, type SponsorAd } from "../data/curated";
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
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [activeAd, setActiveAd] = useState<SponsorAd | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const featuredAd = SPONSOR_ADS.find((ad) => ad.featured) ?? SPONSOR_ADS[0];
  const secondaryAds = SPONSOR_ADS.filter((ad) => ad.id !== featuredAd.id);

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard failures
    }
  };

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

        {/* Sponsored Ads Section Down Below */}
        <section aria-label="Sponsored advertisements" className="pt-10 pb-12 border-t border-line">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xs font-medium text-ink-subtle tracking-wide">
              Sponsored
            </h2>
            <span className="text-xs text-ink-subtle">
              Ads help keep Goat Search free
            </span>
          </div>

          {/* Primary Horizontal Banner Ad */}
          <button
            type="button"
            onClick={() => {
              setCopiedCode(false);
              setActiveAd(featuredAd);
            }}
            className="w-full group text-left grid grid-cols-1 md:grid-cols-12 items-stretch rounded-3xl overflow-hidden glass-panel glass-panel-hover cursor-pointer mb-5"
          >
            <div className="md:col-span-5 aspect-[16/10] md:aspect-auto md:min-h-[220px] overflow-hidden bg-surface-hover">
              {failedImages[featuredAd.id] ? (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-surface to-accent-soft">
                  <Mountain className="w-8 h-8 text-accent/60" strokeWidth={1.5} />
                </div>
              ) : (
                <img
                  src={featuredAd.imageUrl}
                  alt={featuredAd.imageAlt}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedImages((prev) => ({ ...prev, [featuredAd.id]: true }))
                  }
                  className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                />
              )}
            </div>

            <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs text-ink-subtle mb-2.5">
                  <span className="font-medium text-ink-muted">Ad</span>
                  <span aria-hidden="true">·</span>
                  <span>{featuredAd.sponsor}</span>
                  <span aria-hidden="true">·</span>
                  <span>{featuredAd.category}</span>
                </div>
                <h3 className="font-serif-editorial text-xl sm:text-2xl font-semibold text-ink group-hover:text-accent transition-colors leading-snug">
                  {featuredAd.headline}
                </h3>
                <p className="text-sm text-ink-muted leading-relaxed mt-2.5 max-w-[50ch]">
                  {featuredAd.copy}
                </p>
              </div>

              <div className="mt-6 flex items-center justify-between gap-4">
                <span className="text-xs text-ink-subtle truncate">{featuredAd.domain}</span>
                <span className="inline-flex items-center gap-1.5 text-sm font-medium text-accent whitespace-nowrap shrink-0">
                  <span>{featuredAd.ctaLabel}</span>
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </span>
              </div>
            </div>
          </button>

          {/* Secondary Two-Column Sponsor Ads */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {secondaryAds.map((ad) => (
              <button
                key={ad.id}
                type="button"
                onClick={() => {
                  setCopiedCode(false);
                  setActiveAd(ad);
                }}
                className="group text-left flex items-stretch rounded-3xl overflow-hidden glass-panel glass-panel-hover cursor-pointer"
              >
                <div className="w-28 sm:w-36 shrink-0 bg-surface-hover overflow-hidden">
                  {failedImages[ad.id] ? (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-surface to-accent-soft">
                      <Mountain className="w-6 h-6 text-accent/60" strokeWidth={1.5} />
                    </div>
                  ) : (
                    <img
                      src={ad.imageUrl}
                      alt={ad.imageAlt}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [ad.id]: true }))
                      }
                      className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                    />
                  )}
                </div>

                <div className="flex-1 min-w-0 p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] text-ink-subtle mb-1.5">
                      <span className="font-medium text-ink-muted">Ad</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{ad.sponsor}</span>
                    </div>
                    <h3 className="font-serif-editorial text-[16px] font-semibold text-ink group-hover:text-accent transition-colors leading-snug">
                      {ad.headline}
                    </h3>
                    <p className="text-xs text-ink-muted leading-relaxed mt-1.5 line-clamp-2">
                      {ad.copy}
                    </p>
                  </div>

                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-accent whitespace-nowrap">
                    <span>{ad.ctaLabel}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                </div>
              </button>
            ))}
          </div>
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

      {/* Sponsor Offer Modal */}
      {activeAd && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sponsor-modal-title"
        >
          <div
            className="absolute inset-0 bg-black/35 dark:bg-black/60 backdrop-blur-md"
            onClick={() => setActiveAd(null)}
            aria-hidden="true"
          />
          <div className="relative w-full max-w-md glass-modal rounded-3xl overflow-hidden animate-fade-up">
            <div className="aspect-[16/9] w-full bg-surface overflow-hidden relative">
              {!failedImages[activeAd.id] && (
                <img
                  src={activeAd.imageUrl}
                  alt={activeAd.imageAlt}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              )}
              <button
                type="button"
                onClick={() => setActiveAd(null)}
                aria-label="Close sponsor details"
                className="absolute top-3 right-3 p-2 rounded-full glass-modal text-ink hover:bg-surface-hover transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6">
              <div className="flex items-center gap-2 text-xs text-ink-subtle mb-2">
                <span className="font-medium text-ink-muted">Sponsored</span>
                <span aria-hidden="true">·</span>
                <span>{activeAd.sponsor}</span>
                <span aria-hidden="true">·</span>
                <span>{activeAd.domain}</span>
              </div>
              <h3
                id="sponsor-modal-title"
                className="font-serif-editorial text-xl font-semibold text-ink leading-snug"
              >
                {activeAd.headline}
              </h3>
              <p className="text-sm text-ink-muted leading-relaxed mt-2.5">
                {activeAd.details}
              </p>

              {activeAd.promoCode && (
                <div className="mt-5 flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-surface border border-line">
                  <div>
                    <div className="text-[11px] text-ink-subtle">Promo code</div>
                    <div className="font-mono text-sm font-medium text-ink mt-0.5">
                      {activeAd.promoCode}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(activeAd.promoCode!)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent text-accent-ink hover:bg-accent-hover text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setActiveAd(null)}
                className="mt-5 w-full py-2.5 rounded-xl glass-button text-sm font-medium text-ink cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
