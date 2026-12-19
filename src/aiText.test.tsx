// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import AiMarkdown from './components/AiMarkdown'
import { tidyAiPlain, tidyAiText as t } from './analysis/aiText'

describe('AI text: LaTeX that should be plain text', () => {
  it.each([
    ['Vibration is $4.7\\text{ mm/s}$ now', 'Vibration is 4.7 mm/s now'],
    ['Bearing at $89\\text{elsius}$', 'Bearing at 89 °C'],
    ['Bearing at $89^\\circ\\text{C}$ and $90^{\\circ}C$', 'Bearing at 89 °C and 90 °C'],
    ['Temp $89\\,^\\circ \\mathrm{C}$', 'Temp 89 °C'],
    ['up $+61.8\\%$, down $-28.2\\%$ and $-8.4\\%$', 'up +61.8%, down -28.2% and -8.4%'],
    ['range $0\\text{--}6.1\\text{ mm/s}$', 'range 0–6.1 mm/s'],
    ['$10$–$40\\text{ bar}$', '10–40 bar'],
    ['at \\(2{,}930\\text{ rpm}\\)', 'at 2,930 rpm'],
    ['$\\pm 0.5\\text{ bar}$', '±0.5 bar'],
    ['accel $9.8\\text{ m/s}^2$', 'accel 9.8 m/s²'],
    ['$$4.7\\text{ mm/s}$$', '4.7 mm/s'],
    ['$\\mu m$ clearance', 'µm clearance'],
  ])('%s', (input, out) => expect(t(input)).toBe(out))

  it('leaves real mathematics and money alone', () => {
    expect(t('Use $\\frac{a}{b}$ here')).toBe('Use $\\frac{a}{b}$ here')
    expect(t('RMS $= \\sqrt{x^2}$')).toBe('RMS $= \\sqrt{x^2}$')
    expect(t('It costs $5 and then $6 more')).toBe('It costs $5 and then $6 more')
    expect(t('Between $100 and $200.')).toBe('Between $100 and $200.')
  })
  it('never touches code', () => {
    const c = 'Run `echo $4.7\\text{ x}$` or\n```\n$89\\text{elsius}$ 2026-11-03\n```'
    expect(t(c)).toBe(c)
  })
})

describe('AI text: units, ranges, dates', () => {
  it('normalises units, temperatures and percentages without changing digits', () => {
    expect(t('89°C, 89 ºC, 89 degrees Celsius, 89 deg C, 89 ℃')).toBe('89 °C, 89 °C, 89 °C, 89 °C, 89 °C')
    expect(t('4.7mm/s and 20bar and 2930 rpm and 61.8 %')).toBe('4.7 mm/s and 20 bar and 2,930 rpm and 61.8%')
    expect(t('−28.2%')).toBe('-28.2%')
    expect(t('Pump C is at 12 A')).toBe('Pump C is at 12 A')
  })
  it('writes ranges with an en dash and keeps other hyphens', () => {
    expect(t('0-6.1 mm/s, 10 - 40 bar, 2,900-3,100 rpm, 10—120 °C')).toBe('0–6.1 mm/s, 10–40 bar, 2,900–3,100 rpm, 10–120 °C')
    expect(t('PMP-01 to PMP-02, 5-10 pumps')).toBe('PMP-01 to PMP-02, 5-10 pumps')
  })
  it('writes dates and durations readably', () => {
    expect(t('Started 2026-11-03 and last read 2026-11-03T00:00:00.000Z or 2026-11-05T14:30:00.000Z')).toBe('Started 3 November 2026 and last read 3 November 2026 or 5 November 2026, 14:30 UTC')
    expect(t('Overdue by 44 days; overdue by 1 days; 1 days ago')).toBe('44 days overdue; 1 day overdue; 1 day ago')
    expect(t('11 days and 21 days')).toBe('11 days and 21 days')
  })
})

describe('AI text: structure', () => {
  it('gives headings one consistent hierarchy and removes bold/colon decoration', () => {
    const out = t('# **Summary**\nText\n\n### Evidence:\n- a\n\n#### Detail\nx')
    expect(out).toBe('## Summary\nText\n\n### Evidence\n- a\n\n#### Detail\nx')
  })
  it('turns lone bold lines into headings but not bold sentences', () => {
    expect(t('Intro.\n\n**Likely causes:**\n- Misalignment\n\n**This asset needs attention soon.**\nBecause.')).toBe('Intro.\n\n## Likely causes\n- Misalignment\n\n**This asset needs attention soon.**\nBecause.')
  })
  it('puts lone bold titles one level below real headings', () => expect(t('## Findings\nx\n\n**Likely causes:**\n- a')).toBe('## Findings\nx\n\n### Likely causes\n- a'))
  it('normalises bullet glyphs', () => expect(t('• one\n• two')).toBe('- one\n- two'))
  it('is idempotent', () => { const x = t('## A\n$4.7\\text{ mm/s}$ 0-6.1 mm/s\n\n**B:**\n• c'); expect(t(x)).toBe(x) })
  it('drafted text keeps its own layout', () => expect(tidyAiPlain('Vib $4.7\\text{ mm/s}$\n• a')).toBe('Vib 4.7 mm/s\n• a'))
})

describe('AiMarkdown rendering', () => {
  const sample = `# **Pump 01 status**\n\nVibration is **$4.7\\text{ mm/s}$** (configured range $0\\text{--}6.1\\text{ mm/s}$), bearing at $89\\text{elsius}$, **+61.8%** vs baseline.\n\n**What to check:**\n- Bearing at 2930rpm, overdue by 44 days since 2026-11-03\n- Pressure 10-40 bar\n\n| Signal | Latest |\n|---|---|\n| Temp | $89^\\circ\\text{C}$ |`
  it('renders clean headings, lists, tables and plain units', () => {
    const { container } = render(<AiMarkdown text={sample} />)
    const text = container.textContent ?? ''
    expect(text).not.toMatch(/\$|\\text|elsius|\^\\circ/)
    expect(container.querySelector('h2')?.textContent).toBe('Pump 01 status')
    expect(container.querySelector('h3')?.textContent).toBe('What to check')
    expect(container.querySelectorAll('li')).toHaveLength(2)
    expect(container.querySelector('td:last-child')?.textContent).toBe('89 °C')
    expect(text).toContain('4.7 mm/s'); expect(text).toContain('0–6.1 mm/s'); expect(text).toContain('89 °C'); expect(text).toContain('+61.8%')
    expect(text).toContain('2,930 rpm'); expect(text).toContain('44 days overdue'); expect(text).toContain('3 November 2026'); expect(text).toContain('10–40 bar')
  })
})
