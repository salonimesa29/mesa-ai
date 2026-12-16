// The 14 client families and their share of the $100,000 pilot pool (illustrative split for the
// pilot; each family's point of contact sees only their own slice).
export type Family = { slug: string; name: string; contact: string; sharePct: number };

export const FAMILIES: Family[] = [
  { slug: "ramaswamy", name: "Ramaswamy family", contact: "S. Ramaswamy", sharePct: 12 },
  { slug: "natarajan", name: "Natarajan family", contact: "Priya Natarajan", sharePct: 10 },
  { slug: "krishnan", name: "Krishnan family", contact: "Arun Krishnan", sharePct: 9 },
  { slug: "palaniappan", name: "Palaniappan family", contact: "M. Palaniappan", sharePct: 9 },
  { slug: "sundaram", name: "Sundaram family", contact: "Lakshmi Sundaram", sharePct: 8 },
  { slug: "venkatesh", name: "Venkatesh family", contact: "R. Venkatesh", sharePct: 8 },
  { slug: "chettiar", name: "Chettiar family", contact: "K. Chettiar", sharePct: 7 },
  { slug: "gounder", name: "Gounder family", contact: "P. Gounder", sharePct: 7 },
  { slug: "iyer", name: "Iyer family", contact: "Meera Iyer", sharePct: 6 },
  { slug: "naidu", name: "Naidu family", contact: "V. Naidu", sharePct: 6 },
  { slug: "subramanian", name: "Subramanian family", contact: "Karthika Subramanian", sharePct: 5 },
  { slug: "rajendran", name: "Rajendran family", contact: "T. Rajendran", sharePct: 5 },
  { slug: "mudaliar", name: "Mudaliar family", contact: "G. Mudaliar", sharePct: 4 },
  { slug: "pillai", name: "Pillai family", contact: "Anand Pillai", sharePct: 4 },
];

export const START_CAPITAL = 100000;
export const family = (slug: string) => FAMILIES.find((f) => f.slug === slug);
