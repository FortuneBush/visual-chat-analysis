export type Speaker = 'me' | 'partner'

export type MessageType = 'text' | 'sticker' | 'image' | 'voice' | 'video' | 'call' | 'link' | 'system'

export type SourceFormat = 'wechat-text' | 'json' | 'csv' | 'unknown'

export type DiagnosticSeverity = 'info' | 'warning' | 'error'

export interface ChatMessage {
  id: string
  /** epoch milliseconds, local time */
  ts: number
  date: string
  time: string
  speaker: Speaker
  content: string
  type: MessageType
  senderName?: string
  sourceLine?: number
  rawText?: string
}

export interface Profile {
  myName: string
  partnerName: string
  /** YYYY-MM-DD, optional */
  anniversary: string
}

export interface SourceParticipant {
  name: string
  messageCount: number
  firstSeen: string
  lastSeen: string
  suggestedRole: Speaker | 'unknown'
}

export interface ParseDiagnostic {
  severity: DiagnosticSeverity
  message: string
  line?: number
  detail?: string
}

export interface SourceRecord extends ChatMessage {
  rawSender: string
  timestamp: string
}

export interface ChatImportResult {
  fileName: string
  format: SourceFormat
  rawText: string
  totalLines: number
  detectedRows: number
  skippedRows: number
  messages: SourceRecord[]
  participants: SourceParticipant[]
  diagnostics: ParseDiagnostic[]
  status: 'ready' | 'warning' | 'error'
}

export interface PerSpeaker<T> {
  me: T
  partner: T
}

export interface TrendPoint {
  key: string
  label: string
  mine: number
  partner: number
  total: number
}

export interface DailyStat extends TrendPoint {
  date: string
}

export interface HourlyStat {
  hour: number
  label: string
  total: number
  mine: number
  partner: number
}

export interface KeywordStat {
  word: string
  count: number
  mine: number
  partner: number
}

export interface PhraseStat {
  label: string
  mine: number
  partner: number
  firstDate: string
  firstMessageId: string
}

export interface ReplyBucket {
  label: string
  mine: number
  partner: number
}

export interface SessionInfo {
  startId: string
  startTs: number
  endTs: number
  count: number
  starter: Speaker
  ender: Speaker
}

export type MilestoneKind =
  | 'first'
  | 'count'
  | 'anniversary'
  | 'peak'
  | 'streak'
  | 'silence'
  | 'session'
  | 'latenight'
  | 'phrase'
  | 'call'

export interface Milestone {
  id: string
  kind: MilestoneKind
  date: string
  title: string
  detail: string
  quote?: string
  speaker?: Speaker
  messageId?: string
}

export interface ChatAnalytics {
  totalMessages: number
  mine: number
  partner: number
  mineRatio: number
  partnerRatio: number
  activeDays: number
  spanDays: number
  averagePerDay: number
  rangeStart: string
  rangeEnd: string
  daily: DailyStat[]
  hourly: HourlyStat[]
  weekHour: number[][]
  weekday: Array<{ label: string; mine: number; partner: number; total: number }>
  peakDay: DailyStat | null
  activeHour: HourlyStat | null
  activeHourLabel: string
  longestStreak: { days: number; start: string; end: string }
  longestSilence: { days: number; start: string; end: string }
  lateNight: PerSpeaker<number>
  replyMedian: PerSpeaker<number>
  replyBuckets: ReplyBucket[]
  sessions: number
  sessionStarters: PerSpeaker<number>
  sessionEnders: PerSpeaker<number>
  longestSession: SessionInfo | null
  avgLength: PerSpeaker<number>
  chars: PerSpeaker<number>
  types: Record<MessageType, PerSpeaker<number>>
  recentMessages: ChatMessage[]
}

export interface LanguageAnalytics {
  topWords: KeywordStat[]
  myWords: KeywordStat[]
  partnerWords: KeywordStat[]
  phrases: PhraseStat[]
  emojis: KeywordStat[]
  longest: PerSpeaker<ChatMessage | null>
}
