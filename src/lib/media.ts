import type { ChatMessage, PerSpeaker, Speaker } from '../types'
import { pad } from './time'

/**
 * Voice messages, calls, photos and videos.
 *
 * Durations travel inside the message text so every import path keeps them:
 *   "[语音] 7秒"   "[视频] 21秒"   "[视频通话] 通话时长 01:49"   "[语音通话] 对方无应答"
 * (written by the local WeChat extractor; exports from other tools usually only say "[语音]").
 */

export type CallKind = 'voice' | 'video' | 'unknown'
export type CallStatus = 'connected' | 'no-answer' | 'cancelled' | 'declined' | 'busy'

export interface CallInfo {
  kind: CallKind
  status: CallStatus
  seconds: number
}

const clockPattern = /(?:(\d+):)?(\d{1,2}):(\d{2})/

export function parseCall(content: string): CallInfo {
  const kind: CallKind = /视频通话/.test(content) ? 'video' : /语音通话/.test(content) ? 'voice' : 'unknown'
  const clock = content.match(clockPattern)
  const seconds = clock ? Number(clock[1] ?? 0) * 3600 + Number(clock[2]) * 60 + Number(clock[3]) : 0
  let status: CallStatus = 'connected'
  if (/无应答|未应答|未接/.test(content) && !/忙线/.test(content)) status = 'no-answer'
  else if (/取消/.test(content)) status = 'cancelled'
  else if (/拒绝/.test(content)) status = 'declined'
  else if (/忙线/.test(content)) status = 'busy'
  return { kind, status, seconds }
}

/** Length in seconds of a voice message or video clip, 0 when the export didn't record it. */
export function parseClipSeconds(content: string) {
  const match = content.match(/(\d+(?:\.\d+)?)\s*(?:秒|″|"|s\b)/)
  return match ? Number(match[1]) : 0
}

export function formatDuration(totalSeconds: number) {
  const seconds = Math.round(totalSeconds)
  if (seconds <= 0) return '0 秒'
  if (seconds < 60) return `${seconds} 秒`
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (!hours) return seconds % 60 ? `${minutes} 分 ${seconds % 60} 秒` : `${minutes} 分钟`
  return minutes ? `${hours} 小时 ${minutes} 分` : `${hours} 小时`
}

export function formatClock(totalSeconds: number) {
  const seconds = Math.round(totalSeconds)
  const hours = Math.floor(seconds / 3600)
  const rest = `${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`
  return hours ? `${hours}:${rest}` : rest
}

export interface PeriodStat {
  key: string
  label: string
  voiceCallMinutes: number
  videoCallMinutes: number
  calls: number
  imagesMine: number
  imagesPartner: number
  videos: number
  voiceMineMinutes: number
  voicePartnerMinutes: number
}

export interface TimedMessage {
  message: ChatMessage
  seconds: number
  kind?: CallKind
}

export interface Bucket {
  label: string
  mine: number
  partner: number
}

export interface MediaAnalytics {
  /** False when the archive only has "[语音]" / "[通话]" placeholders without lengths. */
  hasDurations: boolean
  hasAnything: boolean
  periodUnit: 'day' | 'month'
  periods: PeriodStat[]
  calls: {
    total: number
    connected: number
    totalSeconds: number
    averageSeconds: number
    byKind: Record<CallKind, { count: number; connected: number; seconds: number }>
    byStatus: Record<CallStatus, number>
    started: PerSpeaker<number>
    hourly: Array<{ hour: number; voice: number; video: number }>
    buckets: Array<{ label: string; count: number }>
    longest: TimedMessage[]
    first: ChatMessage | null
    firstVideo: ChatMessage | null
    longestDay: { date: string; seconds: number } | null
  }
  voice: {
    count: PerSpeaker<number>
    seconds: PerSpeaker<number>
    longest: PerSpeaker<TimedMessage | null>
    buckets: Bucket[]
    hourly: Array<{ hour: number; mine: number; partner: number }>
  }
  visual: {
    images: PerSpeaker<number>
    videos: PerSpeaker<number>
    videoSeconds: number
    stickers: PerSpeaker<number>
    hourly: Array<{ hour: number; mine: number; partner: number }>
    peakDay: { date: string; count: number } | null
  }
}

const zero = (): PerSpeaker<number> => ({ me: 0, partner: 0 })
const side = (speaker: Speaker) => (speaker === 'me' ? 'mine' : 'partner')

const callBucketDefs = [
  { label: '1 分钟内', max: 60 },
  { label: '1–10 分钟', max: 600 },
  { label: '10–30 分钟', max: 1800 },
  { label: '30–60 分钟', max: 3600 },
  { label: '1 小时以上', max: Infinity },
]

const voiceBucketDefs = [
  { label: '5 秒内', max: 5 },
  { label: '5–15 秒', max: 15 },
  { label: '15–30 秒', max: 30 },
  { label: '30 秒以上', max: Infinity },
]

export function buildMedia(messages: ChatMessage[], spanDays: number): MediaAnalytics {
  const periodUnit: 'day' | 'month' = spanDays <= 62 ? 'day' : 'month'
  const periods = new Map<string, PeriodStat>()
  const periodFor = (date: string) => {
    const key = periodUnit === 'day' ? date : date.slice(0, 7)
    let period = periods.get(key)
    if (!period) {
      period = {
        key,
        label: periodUnit === 'day' ? `${date.slice(5, 7)}/${date.slice(8)}` : `${key.slice(2, 4)}年${Number(key.slice(5, 7))}月`,
        voiceCallMinutes: 0,
        videoCallMinutes: 0,
        calls: 0,
        imagesMine: 0,
        imagesPartner: 0,
        videos: 0,
        voiceMineMinutes: 0,
        voicePartnerMinutes: 0,
      }
      periods.set(key, period)
    }
    return period
  }

  const calls: MediaAnalytics['calls'] = {
    total: 0,
    connected: 0,
    totalSeconds: 0,
    averageSeconds: 0,
    byKind: {
      voice: { count: 0, connected: 0, seconds: 0 },
      video: { count: 0, connected: 0, seconds: 0 },
      unknown: { count: 0, connected: 0, seconds: 0 },
    },
    byStatus: { connected: 0, 'no-answer': 0, cancelled: 0, declined: 0, busy: 0 },
    started: zero(),
    hourly: Array.from({ length: 24 }, (_, hour) => ({ hour, voice: 0, video: 0 })),
    buckets: callBucketDefs.map(({ label }) => ({ label, count: 0 })),
    longest: [],
    first: null,
    firstVideo: null,
    longestDay: null,
  }
  const voice: MediaAnalytics['voice'] = {
    count: zero(),
    seconds: zero(),
    longest: { me: null, partner: null },
    buckets: voiceBucketDefs.map(({ label }) => ({ label, mine: 0, partner: 0 })),
    hourly: Array.from({ length: 24 }, (_, hour) => ({ hour, mine: 0, partner: 0 })),
  }
  const visual: MediaAnalytics['visual'] = {
    images: zero(),
    videos: zero(),
    videoSeconds: 0,
    stickers: zero(),
    hourly: Array.from({ length: 24 }, (_, hour) => ({ hour, mine: 0, partner: 0 })),
    peakDay: null,
  }
  const callSecondsByDay = new Map<string, number>()
  const imagesByDay = new Map<string, number>()
  const timedCalls: TimedMessage[] = []
  let timedVoice = 0

  messages.forEach((message) => {
    const { speaker, type, content, date } = message
    const hour = Number(message.time.slice(0, 2))

    if (type === 'call') {
      const info = parseCall(content)
      const period = periodFor(date)
      calls.total += 1
      calls.started[speaker] += 1
      calls.byStatus[info.status] += 1
      calls.byKind[info.kind].count += 1
      calls.first ??= message
      if (info.kind === 'video') calls.firstVideo ??= message
      period.calls += 1
      if (info.kind === 'video') calls.hourly[hour].video += 1
      else calls.hourly[hour].voice += 1
      if (info.status === 'connected') {
        calls.connected += 1
        calls.byKind[info.kind].connected += 1
        calls.byKind[info.kind].seconds += info.seconds
        calls.totalSeconds += info.seconds
        if (info.kind === 'video') period.videoCallMinutes += info.seconds / 60
        else period.voiceCallMinutes += info.seconds / 60
        if (info.seconds > 0) {
          timedCalls.push({ message, seconds: info.seconds, kind: info.kind })
          calls.buckets[callBucketDefs.findIndex((bucket) => info.seconds < bucket.max)].count += 1
          callSecondsByDay.set(date, (callSecondsByDay.get(date) ?? 0) + info.seconds)
        }
      }
    } else if (type === 'voice') {
      const seconds = parseClipSeconds(content)
      voice.count[speaker] += 1
      voice.seconds[speaker] += seconds
      voice.hourly[hour][side(speaker)] += 1
      if (seconds > 0) {
        timedVoice += 1
        voice.buckets[voiceBucketDefs.findIndex((bucket) => seconds < bucket.max)][side(speaker)] += 1
        const best = voice.longest[speaker]
        if (!best || seconds > best.seconds) voice.longest[speaker] = { message, seconds }
        const period = periodFor(date)
        if (speaker === 'me') period.voiceMineMinutes += seconds / 60
        else period.voicePartnerMinutes += seconds / 60
      }
    } else if (type === 'image') {
      visual.images[speaker] += 1
      visual.hourly[hour][side(speaker)] += 1
      imagesByDay.set(date, (imagesByDay.get(date) ?? 0) + 1)
      const period = periodFor(date)
      if (speaker === 'me') period.imagesMine += 1
      else period.imagesPartner += 1
    } else if (type === 'video') {
      visual.videos[speaker] += 1
      visual.videoSeconds += parseClipSeconds(content)
      periodFor(date).videos += 1
    } else if (type === 'sticker') {
      visual.stickers[speaker] += 1
    }
  })

  const timedConnected = timedCalls.length
  calls.averageSeconds = timedConnected ? calls.totalSeconds / timedConnected : 0
  calls.longest = [...timedCalls].sort((a, b) => b.seconds - a.seconds).slice(0, 5)
  callSecondsByDay.forEach((seconds, date) => {
    if (!calls.longestDay || seconds > calls.longestDay.seconds) calls.longestDay = { date, seconds }
  })
  imagesByDay.forEach((count, date) => {
    if (!visual.peakDay || count > visual.peakDay.count) visual.peakDay = { date, count }
  })

  const roundMinutes = (value: number) => Math.round(value * 10) / 10
  const voiceTotal = voice.count.me + voice.count.partner
  return {
    hasDurations: timedConnected > 0 || timedVoice > 0,
    hasAnything: calls.total + voiceTotal + visual.images.me + visual.images.partner + visual.videos.me + visual.videos.partner > 0,
    periodUnit,
    periods: [...periods.values()]
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((period) => ({
        ...period,
        voiceCallMinutes: roundMinutes(period.voiceCallMinutes),
        videoCallMinutes: roundMinutes(period.videoCallMinutes),
        voiceMineMinutes: roundMinutes(period.voiceMineMinutes),
        voicePartnerMinutes: roundMinutes(period.voicePartnerMinutes),
      })),
    calls,
    voice,
    visual,
  }
}
