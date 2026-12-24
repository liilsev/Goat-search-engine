import React, { useEffect, useRef, useState } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { ADMOB_CONFIG, ADSENSE_CONFIG, SPONSOR_ADS } from "../data/curated";

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

interface InlineAdSlotProps {
  slotIndex: number;
  query: string;
  onViewSponsor?: () => void;
}

/**
 * Non-intrusive inline ad slot placed between search results.
 *
 * - Web (AdSense): When `ADSENSE_CONFIG.slotId` is configured, renders a live
 *   responsive `<ins class="adsbygoogle">` unit safely pushed once per mount.
 * - Native wrapper (AdMob): Carries `data-admob-app-id` / `data-admob-unit-id`
 *   and dispatches `goat:ad-slot-mounted` so an Android/WebView app can attach
 *   native AdMob ads directly without interrupting scrolling.
 * - Fallback: Displays a compact, dismissible sponsor row until a manual
 *   AdSense slot ID or native AdMob bridge is active.
 */
export const InlineAdSlot: React.FC<InlineAdSlotProps> = ({
  slotIndex,
  query,
  onViewSponsor,
}) => {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const pushedRef = useRef(false);
  const [dismissed, setDismissed] = useState(false);

  const hasAdSenseSlot = Boolean(ADSENSE_CONFIG.client && ADSENSE_CONFIG.slotId);

  useEffect(() => {
    setDismissed(false);
    pushedRef.current = false;
  }, [query]);

  useEffect(() => {
    const el = slotRef.current;
    if (!el || dismissed) return;

    window.dispatchEvent(
      new CustomEvent("goat:ad-slot-mounted", {
        detail: {
          provider: "admob",
          appId: ADMOB_CONFIG.appId,
          unitId: ADMOB_CONFIG.bannerUnitId,
          adsenseClient: ADSENSE_CONFIG.client,
          slotIndex,
          query,
          element: el,
        },
      })
    );

    if (hasAdSenseSlot && !pushedRef.current) {
      pushedRef.current = true;
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        // Ignore ad-blocker or duplicate push errors gracefully
      }
    }
  }, [dismissed, hasAdSenseSlot, query, slotIndex]);

  if (dismissed) return null;

  if (hasAdSenseSlot) {
    return (
      <aside
        ref={slotRef}
        aria-label="Advertisement"
        data-ad-provider="adsense"
        data-ad-client={ADSENSE_CONFIG.client}
        data-admob-app-id={ADMOB_CONFIG.appId}
        data-admob-unit-id={ADMOB_CONFIG.bannerUnitId}
        data-ad-slot-index={slotIndex}
        data-ad-query={query}
        className="py-4 overflow-hidden"
      >
        <div className="rounded-2xl bg-surface/60 border border-line px-3 py-2.5">
          <div className="text-[11px] text-ink-subtle mb-1.5 px-1">Ad</div>
          <ins
            className="adsbygoogle block"
            data-ad-client={ADSENSE_CONFIG.client}
            data-ad-slot={ADSENSE_CONFIG.slotId}
            data-ad-format="fluid"
            data-ad-layout="in-article"
            data-full-width-responsive="true"
          />
        </div>
      </aside>
    );
  }

  const fallbackAd = SPONSOR_ADS[slotIndex % SPONSOR_ADS.length];

  return (
    <aside
      ref={slotRef}
      aria-label="Sponsored advertisement"
      data-ad-provider="admob"
      data-ad-client={ADSENSE_CONFIG.client}
      data-admob-app-id={ADMOB_CONFIG.appId}
      data-admob-unit-id={ADMOB_CONFIG.bannerUnitId}
      data-ad-slot-index={slotIndex}
      data-ad-query={query}
      className="py-4"
    >
      <div className="flex items-start justify-between gap-3 rounded-2xl bg-surface/65 border border-line px-4 py-3.5 transition-colors hover:bg-surface-hover">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-ink-subtle mb-1">
            <span className="font-semibold text-ink-muted">Ad</span>
            <span aria-hidden="true">·</span>
            <span>{fallbackAd.sponsor}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{fallbackAd.domain}</span>
          </div>
          <p className="text-[15px] font-medium text-ink leading-snug">
            {fallbackAd.headline}
          </p>
          <p className="text-xs text-ink-muted mt-1 leading-relaxed line-clamp-2">
            {fallbackAd.copy}
          </p>
          <button
            type="button"
            onClick={onViewSponsor}
            className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#1a56db] dark:text-[#8ab4f8] hover:underline underline-offset-2 cursor-pointer"
          >
            <span>{fallbackAd.ctaLabel}</span>
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Hide this ad"
          title="Hide this ad"
          className="p-1.5 rounded-full text-ink-subtle hover:text-ink hover:bg-surface-hover transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
};
