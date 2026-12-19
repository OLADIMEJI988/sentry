/**
 * Presentation clean-up for text written by the AI assistant (chat answers, and the notes / work orders it drafts).
 *
 * Models habitually wrap ordinary readings in LaTeX ("$4.7\text{ mm/s}$"), mangle degree signs ("$89\text{elsius}$"),
 * and mix heading styles. Sentry has no math renderer, so that markup would show up as raw symbols. This is the ONE place
 * that turns it back into plain engineering text. It only changes how a value is WRITTEN: digits, units, signs and
 * words that carry meaning are never recalculated, rounded or dropped. Anything it does not fully understand (real
 * mathematical notation, code) is left exactly as it was.
 *
 * Shared by the chat renderer (src/components/AiMarkdown.tsx) and the server (text the assistant drafts for people to confirm).
 */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** Units that are safe to recognise after a number. Order matters: longer first. */
const UNITS = 'mm/s²|mm/s\\^2|mm/s|m/s²|m/s\\^2|m/s|rpm|kPa|MPa|psi|bar|kHz|Hz|kW|kV|mA|mm|µm|°C|°F|L/min|m³/h|dB'
const UNIT_RE = `(?:${UNITS})`

// ---------------------------------------------------------------------------------------------------------------- LaTeX → text

const SYMBOLS: Record<string, string> = {
  pm: '±', mp: '∓', times: '×', cdot: '·', approx: '≈', sim: '~', neq: '≠', ne: '≠', le: '≤', leq: '≤', ge: '≥', geq: '≥',
  to: '→', rightarrow: '→', Rightarrow: '→', leftarrow: '←', uparrow: '↑', downarrow: '↓', Delta: 'Δ', delta: 'δ', mu: 'µ', Omega: 'Ω', omega: 'ω',
  circ: '°', degree: '°', textdegree: '°', celsius: '°C', textcelsius: '°C', fahrenheit: '°F', percent: '%', ldots: '…', dots: '…', infty: '∞',
  quad: ' ', qquad: ' ', ',': ' ', ';': ' ', ':': ' ', '!': '', ' ': ' ', '%': '%', '_': '_', '&': '&', '#': '#', '$': '$', '{': '{', '}': '}',
}
const SUPERSCRIPT: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻', '+': '⁺' }

/** Plain text for a LaTeX fragment, or null when it is real mathematics we should not touch. */
export function latexToText(src: string): string | null {
  let s = src
  // Wrappers that only carry text: \text{ mm/s}, \mathrm{bar}, \textbf{x}, \operatorname{...}
  for (let i = 0; i < 4; i++) s = s.replace(/\\(?:text|textrm|textit|textbf|textsf|mathrm|mathit|mathbf|mathsf|operatorname|mbox|hbox)\s*\{([^{}]*)\}/g, '$1')
  // Degree: ^\circ, ^{\circ}, ^\text{o}, and the broken "\text{elsius}" / "elsius" left behind when "\c" was swallowed.
  s = s.replace(/\^\s*\{?\s*\\circ\s*\}?/g, '°').replace(/\^\s*\{\s*o\s*\}/g, '°')
  s = s.replace(/°\s*(?:\\,|\\;|\s)*(C|F)\b/g, '°$1')
  s = s.replace(/(?<![A-Za-z\\])(?:\\c)?elsius\b/g, '°C').replace(/(?<![A-Za-z\\])ahrenheit\b/g, '°F')
  s = s.replace(/\\(?:mu|upmu)\s*m\b/g, 'µm').replace(/\\(?:mu|upmu)\s*s\b/g, 'µs')
  s = s.replace(/\\(%|\$|_|&|#|\{|\}|,|;|:|!| )/g, (_m, c: string) => SYMBOLS[c] ?? c)
  s = s.replace(/\\([A-Za-z]+)\s?/g, (m, c: string) => (c in SYMBOLS ? SYMBOLS[c] : m))
  s = s.replace(/~/g, ' ')
  s = s.replace(/\^\s*\{?\s*([-+]?\d+)\s*\}?/g, (_m, d: string) => [...d].map(ch => SUPERSCRIPT[ch] ?? ch).join(''))
  // Whatever is left that still looks like LaTeX (a command, ^, _, \frac …) is genuine math: leave the original alone.
  if (/\\[A-Za-z]|[\\^_]/.test(s)) return null
  s = s.replace(/[{}]/g, '').replace(/\s*--\s*/g, '–').replace(/\s+/g, ' ').trim()
  return s
}

const NUMBERISH = /^[-+−–]?\d[\d.,]*\s*%?$/
/** A "$…$" span counts as math only when it cannot be money: it has LaTeX in it, or it is just a bare number. */
const looksLikeMath = (inner: string) => /\\|[\^_]|\{/.test(inner) || NUMBERISH.test(inner.trim())

function unwrapMath(text: string): string {
  const plain = (inner: string, whole: string) => { const t = latexToText(inner); return t === null ? whole : t }
  return text
    .replace(/\$\$([\s\S]+?)\$\$/g, (m, i: string) => plain(i, m))
    .replace(/\\\(([\s\S]+?)\\\)/g, (m, i: string) => plain(i, m))
    .replace(/\\\[([\s\S]+?)\\\]/g, (m, i: string) => plain(i, m))
    // $…$ : open `$` not glued to a word before it, content starts and ends without a space, close `$` not followed by a digit
    .replace(/(?<![\w$\\])\$(?=\S)([^$\n]*?\S)\$(?!\d)/g, (m, i: string) => (looksLikeMath(i) ? plain(i, m) : m))
}

// ---------------------------------------------------------------------------------------------------------------- values

const group = (n: string) => n.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

function tidyValues(t: string): string {
  return t
    // Typographic minus sign before a figure -> plain hyphen-minus ("−28.2%" -> "-28.2%").
    .replace(/−(?=\d)/g, '-')
    // Temperatures: 89°C, 89 ºC, 89 degrees Celsius, 89 deg C, 89 ℃  ->  89 °C   (same for Fahrenheit)
    .replace(/(\d)\s*(?:°|º|˚)\s*([CF])\b/g, '$1 °$2')
    .replace(/(\d)\s*(?:degrees?|deg\.?)\s+(?:([CF])\b|(Celsius|Fahrenheit)\b)/gi, (_m, d: string, l?: string, w?: string) => `${d} °${(l ?? w!.charAt(0)).toUpperCase()}`)
    .replace(/(\d)\s*Celsius\b/gi, '$1 °C').replace(/(\d)\s*Fahrenheit\b/gi, '$1 °F')
    .replace(/(\d)\s*℃/g, '$1 °C').replace(/(\d)\s*℉/g, '$1 °F')
    // A space between a figure and its unit; none before a percent sign.
    .replace(new RegExp(`(\\d)(${UNIT_RE})(?![\\w/])`, 'g'), '$1 $2')
    .replace(new RegExp(`(\\d)[ \\u00a0]{2,}(${UNIT_RE})(?![\\w/])`, 'g'), '$1 $2')
    .replace(/(\d)\s+%/g, '$1%')
    .replace(/mm\/s\^2/g, 'mm/s²').replace(/m\/s\^2/g, 'm/s²')
    // Thousands separator on rpm figures: 2930 rpm -> 2,930 rpm (digits unchanged)
    .replace(/(?<![\d.,])(\d{4,})(\s+rpm\b)/g, (_m, n: string, u: string) => `${group(n)}${u}`)
    // Ranges that carry a unit: 0-6.1 mm/s, 10 — 40 bar, 2,900-3,100 rpm -> en dash, no spaces
    .replace(new RegExp(`(?<![\\w.,/-])(-?\\d[\\d,]*(?:\\.\\d+)?)\\s*[-—–]\\s*(-?\\d[\\d,]*(?:\\.\\d+)?)(?=(?:\\s*(?:${UNIT_RE}|%)(?![\\w/])))`, 'g'), '$1–$2')
}

function tidyDates(t: string): string {
  const day = (y: number, m: number, d: number) => `${d} ${MONTHS[m - 1]} ${y}`
  return t
    // 2026-11-03T08:30:00.000Z -> 3 November 2026, 08:30 UTC (the time is only shown when it is not midnight)
    .replace(/\b(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?Z\b/g, (m, y, mo, d, h, mi) => {
      if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31) return m
      return `${day(+y, +mo, +d)}${h === '00' && mi === '00' ? '' : `, ${h}:${mi} UTC`}`
    })
    // 2026-11-03 -> 3 November 2026 (not when it is part of a longer number / ISO time handled above)
    .replace(/(?<![\d-])(\d{4})-(\d{2})-(\d{2})(?![\d-]|T\d)/g, (m, y, mo, d) => (+mo >= 1 && +mo <= 12 && +d >= 1 && +d <= 31 ? day(+y, +mo, +d) : m))
    // Durations: "overdue by 44 days" -> "44 days overdue"; "1 days" -> "1 day"
    .replace(/\boverdue\s+by\s+(\d[\d.,]*)\s+(days?|weeks?|months?|hours?)\b/gi, (_m, n: string, u: string) => `${n} ${u.toLowerCase()} overdue`)
    .replace(/(?<![\d.,])1\s+(day|week|month|hour)s\b/g, '1 $1')
}

// ---------------------------------------------------------------------------------------------------------------- structure

const HEADING = /^(#{1,6})[ \t]*(?=\S)(.*)$/

function tidyStructure(t: string): string {
  const lines = t.split('\n'), PSEUDO = '\u0000'
  // 1) "Pseudo headings": a line that is nothing but **Short title** (optionally ending in a colon), standing alone before content.
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s{0,3}\*\*([^*\n]{2,60}?)\*\*:?\s*$/)
    if (!m || /[.!?]$/.test(m[1])) continue
    const prevBlank = i === 0 || lines[i - 1].trim() === '', next = lines[i + 1]
    if (prevBlank && next !== undefined && (next.trim() !== '' || lines[i + 2]?.trim())) lines[i] = `${PSEUDO}${m[1].replace(/:\s*$/, '').trim()}`
  }
  // 2) Bullets typed as "•", "▪" or "●".
  for (let i = 0; i < lines.length; i++) lines[i] = lines[i].replace(/^(\s*)[•▪●◦]\s+/, '$1- ')
  // 3) Heading levels: ranked so the top level used is "##", the next "###", then "####" (no skipped levels, no giant "#").
  const real = new Set<number>(), fenced = new Set<number>()
  let inFence = false
  lines.forEach((l, i) => { if (/^\s*(```|~~~)/.test(l)) inFence = !inFence; else if (inFence) fenced.add(i); else { const h = l.match(HEADING); if (h) real.add(h[1].length) } })
  const ranks = [...real].sort((a, b) => a - b), levelOf = (n: number) => Math.min(4, 2 + ranks.indexOf(n))
  for (let i = 0; i < lines.length; i++) {
    if (fenced.has(i)) continue
    if (lines[i].startsWith(PSEUDO)) { lines[i] = `${'#'.repeat(ranks.length ? Math.min(4, 2 + ranks.length) : 2)} ${lines[i].slice(1)}`; continue }
    const h = lines[i].match(HEADING)
    if (!h) continue
    const title = h[2].replace(/^\*\*(.+?)\*\*$/, '$1').replace(/^__(.+?)__$/, '$1').replace(/\s*#+\s*$/, '').replace(/:\s*$/, '').trim()
    lines[i] = title ? `${'#'.repeat(levelOf(h[1].length))} ${title}` : ''
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n')
}

// ---------------------------------------------------------------------------------------------------------------- entry points

/** Applies `fn` to the parts of `text` that are not code (fenced blocks and `inline code` are never touched). */
function outsideCode(text: string, fn: (s: string) => string): string {
  return text.split(/(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`[^`\n]*`)/g).map((part, i) => (i % 2 ? part : fn(part))).join('')
}

/** Full clean-up for a chat answer: math markup, units, ranges, dates, durations, headings and bullets. */
export function tidyAiText(text: string): string {
  if (!text) return text
  return outsideCode(text, s => tidyStructure(tidyDates(tidyValues(unwrapMath(s)))))
}

/** Lighter clean-up for short drafted text (note, work-order title or description): no heading or bullet rewriting. */
export function tidyAiPlain(text: string): string {
  if (!text) return text
  return outsideCode(text, s => tidyDates(tidyValues(unwrapMath(s))))
}
