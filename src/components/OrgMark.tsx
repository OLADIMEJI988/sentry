/**
 * Geometric lettermark for the organisation avatar. Every letter is built on one 20×20 grid from the
 * same few parts (straight strokes, true circular arcs, 45° diagonals), drawn as a single even
 * monoline with flat caps and mitred joins, so the whole alphabet reads as one family. Counters are
 * left open (E, F, P, R…) rather than filled, which keeps the negative space doing the work.
 * Colour is `currentColor`, so contrast follows the surrounding text token in both themes.
 */
const STROKES: Record<string, string> = {
  A: 'M4 17 L10 3 L16 17 M6.8 11.5 H13.2',
  B: 'M5 3 V17 M5 3 H10 A3.5 3.5 0 0 1 10 10 H5 M10 10 A3.5 3.5 0 0 1 10 17 H5',
  C: 'M15.7 6 A7 7 0 1 0 15.7 14',
  D: 'M5 3 V17 H9 A7 7 0 0 0 9 3 Z',
  E: 'M15 3 H5 V17 H15 M5 10 H13',
  F: 'M15 3 H5 V17 M5 10 H13',
  G: 'M15.7 6 A7 7 0 1 0 17 10 H10.5',
  H: 'M5 3 V17 M15 3 V17 M5 10 H15',
  I: 'M6.5 3 H13.5 M6.5 17 H13.5 M10 3 V17',
  J: 'M14 3 V12 A4 4 0 0 1 6 12',
  K: 'M5 3 V17 M15 3 L5 11.5 M8.6 8.8 L15 17',
  L: 'M5 3 V17 H15',
  M: 'M4 17 V3 L10 11 L16 3 V17',
  N: 'M5 17 V3 L15 17 V3',
  O: 'M3 10 A7 7 0 1 0 17 10 A7 7 0 1 0 3 10',
  P: 'M5 17 V3 H10 A3.8 3.8 0 0 1 10 10.6 H5',
  Q: 'M3 10 A7 7 0 1 0 17 10 A7 7 0 1 0 3 10 M12 12 L16.5 17',
  R: 'M5 17 V3 H10 A3.8 3.8 0 0 1 10 10.6 H5 M10 10.6 L15.5 17',
  S: 'M15 6.5 A3.5 3.5 0 0 0 11.5 3 H8.5 A3.5 3.5 0 0 0 5 6.5 A3.5 3.5 0 0 0 8.5 10 H11.5 A3.5 3.5 0 0 1 15 13.5 A3.5 3.5 0 0 1 11.5 17 H8.5 A3.5 3.5 0 0 1 5 13.5',
  T: 'M4 3 H16 M10 3 V17',
  U: 'M5 3 V11 A5 5 0 0 0 15 11 V3',
  V: 'M4 3 L10 17 L16 3',
  W: 'M3 3 L6.5 17 L10 7 L13.5 17 L17 3',
  X: 'M5 3 L15 17 M15 3 L5 17',
  Y: 'M4.5 3 L10 10 L15.5 3 M10 10 V17',
  Z: 'M5 3 H15 L5 17 H15',
}
/** Digits, symbols and non-Latin scripts have no letter here; they get a neutral geometric mark instead of a typed glyph. */
const FALLBACK = 'M10 3 L17 10 L10 17 L3 10 Z'

/** First character of `name`, accents folded (É → E) and upper-cased, mapped to its drawing. */
export const markPath = (name: string) => {
  const c = name.trim().normalize('NFD').replace(/[̀-ͯ]/g, '').charAt(0).toUpperCase()
  return STROKES[c] ?? FALLBACK
}

export default function OrgMark({ name, className = '' }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="butt" strokeLinejoin="miter" className={className}>
      <path d={markPath(name)} />
    </svg>)
}
