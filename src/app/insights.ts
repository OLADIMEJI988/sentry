import { useMemo } from 'react'
import { buildInsights, type Insights } from '../analysis/insights'
import { useWorkspace } from './workspace'

/**
 * Derived, presentation-side view of the current organization (conditions, trends, scores, systems, events).
 * Recomputed only when the workspace snapshot changes, so it always reflects the selected organization.
 */
export function useInsights(): Insights {
  const ws = useWorkspace()
  return useMemo(() => buildInsights(ws), [ws.assets, ws.readings, ws.analyses, ws.investigations, ws.maintenance]) // eslint-disable-line react-hooks/exhaustive-deps
}
