import React, { useState } from "react";
import { Mountain } from "lucide-react";
import { GOAT_EMBLEM_URL } from "../data/curated";

interface GoatLogoProps {
  className?: string;
  label?: string;
  fallbackIconClassName?: string;
}

/**
 * Renders the full-body Goat Search emblem tinted dynamically to the
 * browser/system theme color (--brand-accent) via CSS alpha masking.
 */
export const GoatLogo: React.FC<GoatLogoProps> = ({
  className = "w-9 h-9",
  label = "",
  fallbackIconClassName = "w-6 h-6",
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 ${className}`}
        aria-label={label || undefined}
      >
        <Mountain className={`${fallbackIconClassName} text-accent`} strokeWidth={1.6} aria-hidden="true" />
      </span>
    );
  }

  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      className={`inline-block shrink-0 bg-accent transition-colors duration-200 ${className}`}
      style={{
        WebkitMaskImage: `url(${GOAT_EMBLEM_URL})`,
        WebkitMaskSize: "contain",
        WebkitMaskRepeat: "no-repeat",
        WebkitMaskPosition: "center",
        maskImage: `url(${GOAT_EMBLEM_URL})`,
        maskSize: "contain",
        maskRepeat: "no-repeat",
        maskPosition: "center",
      }}
    >
      {/* Preload and trigger fallback only if the image asset fails to load */}
      <img
        src={GOAT_EMBLEM_URL}
        alt=""
        onError={() => setFailed(true)}
        className="w-0 h-0 opacity-0 pointer-events-none"
      />
    </span>
  );
};
