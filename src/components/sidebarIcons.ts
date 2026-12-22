// The sidebar minimize / expand pair. Drawn on lucide's 24px grid and built with lucide's own factory, so they share the
// menu icons' geometry and pick up the same 1.4px stroke (`svg.lucide` in index.css). Each pictures the sidebar it
// leads to: a narrow rail of icons (minimize), or a wide panel of labels (expand). No chevrons or arrows.
import { createLucideIcon } from 'lucide-react'

const frame = ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'frame' }] as const

export const SidebarMinimizeIcon = createLucideIcon('SidebarMinimize', [
  [...frame],
  ['path', { d: 'M9.75 3v18', key: 'divider' }],
  ['path', { d: 'M6 8.25h.75', key: 'dot-1' }],
  ['path', { d: 'M6 11.25h.75', key: 'dot-2' }],
])

export const SidebarExpandIcon = createLucideIcon('SidebarExpand', [
  [...frame],
  ['path', { d: 'M15.75 3v18', key: 'divider' }],
  ['path', { d: 'M7 8.25h5', key: 'label-1' }],
  ['path', { d: 'M7 11.25h5', key: 'label-2' }],
])
