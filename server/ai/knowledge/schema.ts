import { z } from 'zod'

/**
 * The external equipment-maintenance knowledge base. It is deliberately separate from workspace data:
 *  - it lives in its own files (server/ai/knowledge/entries) and its own vector index, never in an organization's data;
 *  - nothing a customer records is ever written into it;
 *  - every entry says where it came from, so an answer can cite its source and a reader can check it.
 *
 * Entries are ORIGINAL SUMMARIES written from the cited sources (what the source says, in our words, with the section it came
 * from), not copies of the documents. That respects copyright and licensing, and keeps retrieval passages short and focused.
 */

export const DOC_TYPES = ['manufacturer-manual', 'government-guide', 'standard-reference', 'engineering-publication', 'technical-guide'] as const
export const KINDS = ['fault', 'diagnostic-procedure', 'inspection', 'preventive-maintenance', 'corrective-maintenance', 'operating-consideration', 'safety', 'overview'] as const

export const SourceSchema = z.object({
  /** Name as a reader would recognise it: the document or page title. */
  name: z.string().min(3),
  publisher: z.string().min(2),
  documentType: z.enum(DOC_TYPES),
  /** Where it was read. A URL, or a document reference (title, number, edition) for material without one. */
  url: z.string().url().optional(),
  documentRef: z.string().optional(),
  manufacturer: z.string().optional(),
  /** Publication date, edition or revision, exactly as the source states it. Omit if the source does not state one. */
  publishedOrRevision: z.string().optional(),
  /** The day this was read (YYYY-MM-DD). */
  retrievedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** The part of the source this entry draws on. */
  section: z.string().optional(),
}).refine(s => s.url || s.documentRef, { message: 'a source needs a url or a documentRef' })
export type Source = z.infer<typeof SourceSchema>

export const EntrySchema = z.object({
  /** Stable, unique, kebab-case. Changing an entry's content re-indexes it under the same id. */
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  /** Equipment category in singular lower-case kebab form (see CATEGORIES in search.ts), or 'general' for cross-cutting material. */
  equipment: z.string().regex(/^[a-z]+(-[a-z]+)*$/),
  kind: z.enum(KINDS),
  title: z.string().min(5),
  summary: z.string().min(20),
  symptoms: z.array(z.string()).optional(),
  possibleCauses: z.array(z.string()).optional(),
  diagnostics: z.array(z.string()).optional(),
  actions: z.array(z.string()).optional(),
  cautions: z.array(z.string()).optional(),
  /** Sentry signal names this is relevant to (Vibration, Temperature, Pressure, Flow, Current...). Used to rank, never to assert. */
  relatedSignals: z.array(z.string()).optional(),
  keywords: z.array(z.string()).optional(),
  sources: z.array(SourceSchema).min(1),
})
export type Entry = z.infer<typeof EntrySchema>

/** The text that is embedded and shown to the model: one focused passage per entry. */
export function passageOf(e: Entry): string {
  const list = (h: string, xs?: string[]) => (xs?.length ? `${h}:\n${xs.map(x => `- ${x}`).join('\n')}\n` : '')
  return `${e.title} (${e.equipment}, ${e.kind})\n${e.summary}\n${list('Typical symptoms', e.symptoms)}${list('Possible causes', e.possibleCauses)}${list('Diagnostic steps', e.diagnostics)}${list('Corrective / preventive actions', e.actions)}${list('Cautions', e.cautions)}`.trim()
}
