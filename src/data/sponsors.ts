// Your paid results. Add one block per advertiser, then push: the site rebuilds with it.
//
// {
//   title: "Pizza Roma Sousse",
//   link: "https://example.com",
//   text: "Fresh pizza delivered in 30 minutes.",
//   keywords: ["pizza", "restaurant", "بيتزا"],
//   until: "2027-01-31", // optional: the last day it is shown
// },
export interface Sponsor {
  title: string;
  link: string;
  text: string;
  keywords: string[];
  until?: string;
}

export const SPONSORS: Sponsor[] = [];

/** Lower-case words separated by single spaces, in any alphabet. */
const words = (value: string) =>
  ` ${value.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join(" ")} `;

/** The first running sponsor with a keyword that appears in the search as whole words. */
export function findSponsor(query: string): Sponsor | undefined {
  const searched = words(query);
  const today = new Date().toLocaleDateString("en-CA");
  return SPONSORS.find(
    (sponsor) =>
      (!sponsor.until || today <= sponsor.until) &&
      sponsor.keywords.some((keyword) => keyword.trim() !== "" && searched.includes(words(keyword)))
  );
}
