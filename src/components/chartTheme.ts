/** Chart colours resolve to the design-system tokens at paint time (see src/index.css). */
export const chartTheme = {
  accent: 'var(--color-accent)',
  accentSoft: 'var(--color-accent-step-3)',
  grid: 'var(--color-grid)',
  axis: 'var(--color-text-muted)',
  axisLine: 'var(--color-border)',
  cursor: 'var(--color-cursor)',
  baseline: 'var(--color-cursor)',
  anomaly: 'var(--color-error)',
  healthy: 'var(--color-success-solid)',
  surface: 'var(--color-bg)',
  tipSurface: 'var(--color-inverse-surface)',
  tipText: 'var(--color-inverse-text)',
} as const
export const axisTick = { fontSize: 11, fill: chartTheme.axis } as const
