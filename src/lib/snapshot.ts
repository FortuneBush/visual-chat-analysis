import type { ChatMessage, MessageType, Profile } from '../types'
import type { RangeWindow } from './analytics'

/**
 * Offline snapshot support.
 *
 * `npm run snapshot` produces a single self-contained HTML file: the built app plus the
 * chat archive embedded as `<script id="snapshot-data" type="application/json">`.
 * Opening that file (even from file://) runs the app read-only on the embedded data.
 */

export const SNAPSHOT_TYPES: MessageType[] = ['text', 'sticker', 'image', 'voice', 'video', 'call', 'link', 'system']

/** Compact row: [ts, date, time, speaker (0 = me, 1 = partner), type index, content] */
export type SnapshotRow = [number, string, string, 0 | 1, number, string]

export interface SnapshotPayload {
  version: 1
  sourceName: string
  generatedAt: string
  profile: Profile
  defaultRange?: RangeWindow
  rows: SnapshotRow[]
}

export interface Snapshot {
  sourceName: string
  generatedAt: string
  profile: Profile
  defaultRange?: RangeWindow
  messages: ChatMessage[]
}

export function encodeSnapshotRows(messages: ChatMessage[]): SnapshotRow[] {
  return messages.map((message) => [
    message.ts,
    message.date,
    message.time,
    message.speaker === 'me' ? 0 : 1,
    Math.max(0, SNAPSHOT_TYPES.indexOf(message.type)),
    message.content,
  ])
}

function decode(payload: SnapshotPayload): Snapshot {
  return {
    sourceName: payload.sourceName,
    generatedAt: payload.generatedAt,
    profile: payload.profile,
    defaultRange: payload.defaultRange,
    messages: payload.rows.map(([ts, date, time, speaker, type, content], index) => ({
      id: `s-${index}`,
      ts,
      date,
      time,
      speaker: speaker === 0 ? 'me' : 'partner',
      type: SNAPSHOT_TYPES[type] ?? 'text',
      content,
    })),
  }
}

function readSnapshot(): Snapshot | null {
  if (typeof document === 'undefined') return null
  const element = document.getElementById('snapshot-data')
  if (!element?.textContent) return null
  try {
    const payload = JSON.parse(element.textContent) as SnapshotPayload
    return payload.version === 1 && Array.isArray(payload.rows) ? decode(payload) : null
  } catch {
    return null
  }
}

/** The embedded archive when running as an offline snapshot, otherwise null. */
export const snapshot = readSnapshot()

/**
 * The chat this machine opens with, if one was set with `npm run set-default`.
 * Served by the local dev / preview server only; a static deployment simply has none.
 */
export async function loadDefaultArchive(): Promise<Snapshot | null> {
  try {
    const response = await fetch('/api/default-archive', { cache: 'no-store' })
    if (response.status !== 200 || !response.headers.get('content-type')?.includes('json')) return null
    const payload = (await response.json()) as SnapshotPayload
    return payload.version === 1 && Array.isArray(payload.rows) && payload.rows.length ? decode(payload) : null
  } catch {
    return null
  }
}
