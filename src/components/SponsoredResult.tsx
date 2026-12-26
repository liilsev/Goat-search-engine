import React from "react";
import { findSponsor } from "../data/sponsors";

/** A paid result above the web results, always marked as such. */
export const SponsoredResult: React.FC<{ query: string }> = ({ query }) => {
  const sponsor = findSponsor(query);
  if (!sponsor) return null;
  return (
    <aside aria-label="Sponsored result" className="mb-4 rounded-3xl glass-panel px-5 sm:px-6 py-4">
      <div className="text-[11px] mb-1">
        <span className="font-semibold text-ink-muted">Sponsored</span>
        <span className="text-ink-subtle"> · {sponsor.link.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]}</span>
      </div>
      <a
        href={sponsor.link}
        target="_blank"
        rel="sponsored nofollow noopener noreferrer"
        className="text-[17px] font-medium text-[#1a56db] dark:text-[#8ab4f8] hover:underline underline-offset-2"
      >
        {sponsor.title}
      </a>
      <p dir="auto" className="text-sm text-ink-muted mt-1 leading-relaxed">{sponsor.text}</p>
    </aside>
  );
};
