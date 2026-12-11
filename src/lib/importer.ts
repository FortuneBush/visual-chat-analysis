import type {
  ChatImportResult,
  DiagnosticSeverity,
  MessageType,
  ParseDiagnostic,
  SourceFormat,
  SourceParticipant,
  SourceRecord,
  Speaker,
} from '../types'
import { parseDateTime, toDateString, toTimeString } from './time'

type MessageDraft = {
  stamp: Date
  sender: string
  content: string[]
  rawLines: string[]
  sourceLine: number
}

type ParseOutput = {
  messages: SourceRecord[]
  diagnostics: ParseDiagnostic[]
  /** Sender names known to be the chat partner (e.g. from an export's session header). */
  partnerHints?: string[]
}

type RecordInput = {
  stamp: Date | null
  sender: string
  content: string
  sourceLine: number
  rawText: string
  explicitType?: unknown
  isMe?: unknown
}

const ME_ALIASES = ['我', '自己', 'me', 'self', '本人', 'myself']
const PARTNER_ALIASES = ['她', '他', 'ta', '对方', '女朋友', '男朋友', 'girlfriend', 'boyfriend', 'partner']

/** WeChat database message type codes (as exported by most backup tools). */
const WECHAT_TYPE_CODES: Record<string, MessageType> = {
  '1': 'text',
  '3': 'image',
  '34': 'voice',
  '42': 'link',
  '43': 'video',
  '47': 'sticker',
  '48': 'link',
  '49': 'link',
  '50': 'call',
  '10000': 'system',
  '10002': 'system',
}

const TYPE_PLACEHOLDER: Record<MessageType, string> = {
  text: '',
  image: '[图片]',
  voice: '[语音]',
  video: '[视频]',
  call: '[通话]',
  sticker: '[表情]',
  link: '[链接]',
  system: '[系统消息]',
}

function isTruthyFlag(value: unknown) {
  if (value === true || value === 1) return true
  const raw = String(value ?? '').trim().toLowerCase()
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === '是'
}

function hasFlag(value: unknown) {
  return value !== undefined && value !== null && String(value).trim() !== ''
}

function roleForSender(sender: string, isMe?: unknown): Speaker | 'unknown' {
  if (hasFlag(isMe)) return isTruthyFlag(isMe) ? 'me' : 'partner'
  const normalized = sender.trim().toLowerCase().replace(/\s+/g, '')
  if (ME_ALIASES.includes(normalized)) return 'me'
  if (PARTNER_ALIASES.includes(normalized)) return 'partner'
  return 'unknown'
}

/**
 * WeChat 4.x stores some message types as `(subType << 32) | baseType`
 * (e.g. 21474836529 for an app message); only the low 32 bits are the base type.
 */
function normalizeTypeCode(explicitType: unknown) {
  const code = String(explicitType ?? '').trim().toLowerCase()
  if (/^\d{10,}$/.test(code)) return String(Number(BigInt(code) & 0xffffffffn))
  return code
}

function isSystemTypeCode(explicitType: unknown) {
  return WECHAT_TYPE_CODES[normalizeTypeCode(explicitType)] === 'system'
}

/**
 * Type 49 is WeChat's catch-all "app message": shared links, files, mini programs, forwarded
 * chat records — but also quote-replies, which are ordinary text the person typed.
 * Exporters label the shared kinds with a tag such as "[链接] …" or "🔗链接 …".
 */
const appCardPattern = /^(?:\p{Extended_Pictographic}\uFE0F?\s*)?[[【]?(链接|文件|小程序|聊天记录|视频号|音乐|转账|红包|名片|位置|笔记|直播|公众号|link|file)/iu

function isAppCard(content: string) {
  const trimmed = content.trim()
  return !trimmed || appCardPattern.test(trimmed) || trimmed.includes('当前微信版本不支持展示该内容')
}

export function detectMessageType(content: string, explicitType?: unknown): MessageType {
  const code = normalizeTypeCode(explicitType)
  if (code === '49') return isAppCard(content) ? 'link' : 'text'
  if (code) {
    if (WECHAT_TYPE_CODES[code]) return WECHAT_TYPE_CODES[code]
    if (/image|photo|picture|图片/.test(code)) return 'image'
    if (/sticker|emoji|emoticon|表情/.test(code)) return 'sticker'
    if (/call|voip|通话/.test(code)) return 'call'
    if (/voice|audio|语音/.test(code)) return 'voice'
    if (/video|视频/.test(code)) return 'video'
    if (/link|file|share|app|链接|文件/.test(code)) return 'link'
    if (/system|系统/.test(code)) return 'system'
  }
  const trimmed = content.trim()
  if (/^[[【](图片|照片|image|photo)[\]】]/i.test(trimmed)) return 'image'
  if (/^[[【](动画表情|表情|贴图|sticker|emoji)[\]】]/i.test(trimmed)) return 'sticker'
  if (/^[[【](通话|语音通话|视频通话|call)/i.test(trimmed)) return 'call'
  if (/^[[【](语音|voice)/i.test(trimmed)) return 'voice'
  if (/^[[【](视频|video)/i.test(trimmed)) return 'video'
  if (/^[[【](链接|文件|分享|位置|小程序|link|file)/i.test(trimmed)) return 'link'
  if (/撤回了一条消息|拍了拍|以上是打招呼的内容|你已添加了/.test(trimmed)) return 'system'
  return 'text'
}

function addDiagnostic(
  diagnostics: ParseDiagnostic[],
  severity: DiagnosticSeverity,
  message: string,
  line?: number,
  detail?: string,
) {
  diagnostics.push({ severity, message, line, detail: detail?.slice(0, 160) })
}

function makeSourceRecord(id: string, input: RecordInput): SourceRecord | null {
  if (!input.stamp) return null
  const type = detectMessageType(input.content, input.explicitType)
  const content = input.content.trim() || TYPE_PLACEHOLDER[type]
  if (!content) return null
  const sender = input.sender.trim() || (isTruthyFlag(input.isMe) ? '我' : '未知发送者')
  const role = roleForSender(sender, input.isMe)
  const date = toDateString(input.stamp)
  const time = toTimeString(input.stamp)
  return {
    id,
    ts: input.stamp.valueOf(),
    date,
    time,
    timestamp: `${date}T${time}:00`,
    speaker: role === 'me' ? 'me' : 'partner',
    senderName: sender,
    rawSender: sender,
    content,
    type,
    sourceLine: input.sourceLine,
    rawText: input.rawText.slice(0, 400),
  }
}

/* ---------------------------------- text --------------------------------- */

const DATE_TIME = String.raw`(\d{4}[./-]\d{1,2}[./-]\d{1,2})[T\s]+(\d{1,2}:\d{2}(?::\d{2})?)`
const leadingStampPattern = new RegExp(String.raw`^\s*\[?\s*${DATE_TIME}\s*\]?\s*(.*)$`)
const trailingStampPattern = new RegExp(String.raw`^(.+?)\s*[(（]?\s*${DATE_TIME}\s*[)）]?\s*$`)

function splitSenderAndContent(rest: string) {
  const clean = rest.trim().replace(/^[-,，]\s*/, '')
  if (!clean) return { sender: '', content: '' }

  const tabParts = clean.split(/\t+/).map((part) => part.trim()).filter(Boolean)
  if (tabParts.length > 1) return { sender: tabParts[0], content: tabParts.slice(1).join(' ').trim() }

  const separator = clean.search(/[:：]/)
  if (separator > 0 && separator <= 24) {
    return { sender: clean.slice(0, separator).trim(), content: clean.slice(separator + 1).trim() }
  }

  const spaced = clean.match(/^(.{1,24}?)\s{2,}(.+)$/)
  if (spaced) return { sender: spaced[1].trim(), content: spaced[2].trim() }
  if (clean.length <= 24) return { sender: clean, content: '' }
  return { sender: '', content: clean }
}

function parseTextMessages(text: string): ParseOutput {
  const lines = text.split(/\r?\n/)
  const messages: SourceRecord[] = []
  const diagnostics: ParseDiagnostic[] = []
  let current: MessageDraft | null = null
  let pendingStamp: { stamp: Date; sourceLine: number; rawText: string } | null = null

  const flush = () => {
    if (!current) return
    const record = makeSourceRecord(`import-${String(messages.length).padStart(6, '0')}`, {
      stamp: current.stamp,
      sender: current.sender,
      content: current.content.join('\n'),
      sourceLine: current.sourceLine,
      rawText: current.rawLines.join('\n'),
    })
    if (record) messages.push(record)
    else addDiagnostic(diagnostics, 'warning', '发现带时间的记录，但没有识别到有效消息内容。', current.sourceLine, current.rawLines[0])
    current = null
  }

  lines.forEach((rawLine, index) => {
    const sourceLine = index + 1
    const line = rawLine.trim()
    if (!line) return

    const leading = line.match(leadingStampPattern)
    if (leading) {
      const stamp = parseDateTime(`${leading[1]} ${leading[2]}`)
      if (stamp) {
        flush()
        pendingStamp = null
        const parts = splitSenderAndContent(leading[3])
        if (parts.sender) {
          current = { stamp, sender: parts.sender, content: parts.content ? [parts.content] : [], rawLines: [rawLine], sourceLine }
        } else {
          pendingStamp = { stamp, sourceLine, rawText: rawLine }
        }
        return
      }
    }

    // "昵称 2024-03-01 08:12:33" — the name comes first, content on the following lines
    const trailing = line.match(trailingStampPattern)
    if (trailing && trailing[1].length <= 24 && !/[，。,.!?！？：:]/.test(trailing[1])) {
      const stamp = parseDateTime(`${trailing[2]} ${trailing[3]}`)
      if (stamp) {
        flush()
        pendingStamp = null
        current = { stamp, sender: trailing[1].trim(), content: [], rawLines: [rawLine], sourceLine }
        return
      }
    }

    if (pendingStamp) {
      const inline = splitSenderAndContent(line)
      if (inline.sender) {
        current = {
          stamp: pendingStamp.stamp,
          sender: inline.sender,
          content: inline.content ? [inline.content] : [],
          rawLines: [pendingStamp.rawText, rawLine],
          sourceLine: pendingStamp.sourceLine,
        }
      } else {
        addDiagnostic(diagnostics, 'warning', '时间记录后没有识别到发送者。', pendingStamp.sourceLine)
      }
      pendingStamp = null
      return
    }

    if (current) {
      current.content.push(line)
      current.rawLines.push(rawLine)
      return
    }

    addDiagnostic(diagnostics, 'warning', '跳过无法识别的文本行。', sourceLine, rawLine)
  })

  flush()
  const leftover = pendingStamp as { sourceLine: number } | null
  if (leftover) addDiagnostic(diagnostics, 'warning', '文件末尾有一条不完整的时间记录。', leftover.sourceLine)
  return { messages, diagnostics }
}

/* ----------------------------------- csv --------------------------------- */

/** RFC4180-ish parser that keeps quoted newlines inside a cell. */
function parseDelimited(text: string, delimiter: ',' | '\t') {
  const rows: Array<{ cells: string[]; line: number }> = []
  let cells: string[] = []
  let cell = ''
  let quoted = false
  let line = 1
  let rowLine = 1

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        cell += '"'
        index += 1
      } else if (character === '"') {
        quoted = false
      } else {
        if (character === '\n') line += 1
        cell += character
      }
      continue
    }
    if (character === '"' && cell.trim() === '') {
      quoted = true
      cell = ''
    } else if (character === delimiter) {
      cells.push(cell)
      cell = ''
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[index + 1] === '\n') index += 1
      cells.push(cell)
      if (cells.some((value) => value.trim())) rows.push({ cells: cells.map((value) => value.trim()), line: rowLine })
      cells = []
      cell = ''
      line += 1
      rowLine = line
    } else {
      cell += character
    }
  }
  cells.push(cell)
  if (cells.some((value) => value.trim())) rows.push({ cells: cells.map((value) => value.trim()), line: rowLine })
  return rows
}

function findColumn(headers: string[], patterns: RegExp[]) {
  for (const pattern of patterns) {
    const index = headers.findIndex((header) => pattern.test(header))
    if (index >= 0) return index
  }
  return -1
}

function parseCsvMessages(text: string): ParseOutput {
  const diagnostics: ParseDiagnostic[] = []
  const messages: SourceRecord[] = []
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const delimiter: ',' | '\t' = firstLine.includes('\t') ? '\t' : ','
  const rows = parseDelimited(text.replace(/^﻿/, ''), delimiter)
  if (!rows.length) return { messages, diagnostics }

  const headers = rows[0].cells.map((cell) => cell.toLowerCase().replace(/[\s_]/g, ''))
  const hasHeader = headers.some((header) =>
    /日期|时间|date|time|sender|发送|内容|content|message|strcontent|issender|nickname/.test(header),
  )
  const columns = hasHeader
    ? {
        datetime: findColumn(headers, [/^strtime$/, /^datetime$/, /^timestamp$/, /^消息时间$/, /^发送时间$/, /^createtime$/, /^createdat$/]),
        date: findColumn(headers, [/^日期$/, /^date$/, /^day$/]),
        time: findColumn(headers, [/^时间$/, /^time$/]),
        sender: findColumn(headers, [/^sender$/, /^发送者$/, /^发言人$/, /^发送人$/, /^speaker$/, /^from$/, /^remark$/, /^备注$/, /^nickname$/, /^昵称$/, /^name$/]),
        senderFallbacks: [/^remark$/, /^备注$/, /^nickname$/, /^昵称$/, /^name$/, /^talker$/].map((pattern) => findColumn(headers, [pattern])).filter((index) => index >= 0),
        content: findColumn(headers, [/^strcontent$/, /^content$/, /^内容$/, /^消息内容$/, /^message$/, /^消息$/, /^text$/, /^msg$/]),
        isMe: findColumn(headers, [/^issender$/, /^isme$/, /^isself$/, /^是否发送者$/, /^是否自己$/, /^我发送$/]),
        type: findColumn(headers, [/^type$/, /^类型$/, /^消息类型$/, /^msgtype$/]),
      }
    : { datetime: -1, date: 0, time: 1, sender: 2, senderFallbacks: [] as number[], content: 3, isMe: -1, type: -1 }

  if (columns.content < 0) {
    addDiagnostic(diagnostics, 'error', 'CSV 中没有找到消息内容列（content / 内容 / StrContent）。')
    return { messages, diagnostics }
  }

  rows.slice(hasHeader ? 1 : 0).forEach(({ cells, line }) => {
    const cell = (index: number) => (index >= 0 ? cells[index] ?? '' : '')
    const stamp = parseDateTime(cell(columns.datetime))
      ?? parseDateTime(`${cell(columns.date)} ${cell(columns.time)}`.trim())
      ?? parseDateTime(cell(columns.date))
    const isMe = columns.isMe >= 0 ? cell(columns.isMe) : undefined
    // In WeChat backups the nickname column names the contact on every row, so trust IsSender first.
    const namedSender = [columns.sender, ...columns.senderFallbacks].map(cell).find(Boolean) ?? ''
    const sender = isMe !== undefined && isTruthyFlag(isMe) ? '我' : namedSender || (isMe !== undefined ? '对方' : '')
    const explicitType = cell(columns.type)
    if (isSystemTypeCode(explicitType)) return
    const record = makeSourceRecord(`import-${String(messages.length).padStart(6, '0')}`, {
      stamp,
      sender,
      content: cell(columns.content),
      sourceLine: line,
      rawText: cells.join(delimiter),
      explicitType,
      isMe,
    })
    if (record) messages.push(record)
    else addDiagnostic(diagnostics, 'warning', '跳过时间或内容不完整的 CSV 行。', line, cells.join(delimiter))
  })

  return { messages, diagnostics }
}

/* ---------------------------------- json --------------------------------- */

function pick(value: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    if (value[key] !== undefined && value[key] !== null && value[key] !== '') return value[key]
  }
  return undefined
}

function parseJsonMessages(text: string): ParseOutput {
  const diagnostics: ParseDiagnostic[] = []
  const messages: SourceRecord[] = []
  let parsed: unknown

  try {
    parsed = JSON.parse(text)
  } catch (error) {
    addDiagnostic(diagnostics, 'error', 'JSON 文件无法解析。', undefined, error instanceof Error ? error.message : undefined)
    return { messages, diagnostics }
  }

  const container = parsed as {
    messages?: unknown[]
    data?: unknown[]
    items?: unknown[]
    records?: unknown[]
    session?: { name?: unknown; username?: unknown }
  }
  // JunHaiChatExport-style header: { session: { name, username }, messages: [...] }.
  // In a one-to-one chat the session username is the partner's account id.
  const sessionName = typeof container.session?.name === 'string' ? container.session.name.trim() : ''
  const sessionUsername = typeof container.session?.username === 'string' ? container.session.username.trim() : ''
  const partnerHints = new Set<string>(sessionName ? [sessionName] : [])
  const records = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null
      ? container.messages ?? container.data ?? container.items ?? container.records ?? []
      : []

  if (!records.length) addDiagnostic(diagnostics, 'error', 'JSON 中没有找到消息数组（messages / data / items）。')

  records.forEach((record, index) => {
    const line = index + 1
    if (typeof record !== 'object' || record === null) {
      addDiagnostic(diagnostics, 'warning', '跳过不是对象的 JSON 记录。', line)
      return
    }
    const value = record as Record<string, unknown>
    const stamp = parseDateTime(pick(value, ['timestamp', 'datetime', 'StrTime', 'strTime', 'createdAt', 'created_at', 'CreateTime', 'createTime', 'time_stamp']))
      ?? parseDateTime(`${pick(value, ['date', 'day']) ?? ''} ${pick(value, ['time']) ?? ''}`.trim())
      ?? parseDateTime(pick(value, ['time']))
    const isMe = pick(value, ['isMe', 'is_me', 'IsSender', 'isSender', 'is_sender', 'isSelf'])
    const explicitType = pick(value, ['type', 'Type', 'msgType', 'message_type', 'local_type', 'localType'])
    if (isSystemTypeCode(explicitType)) return
    const senderValue = pick(value, ['sender', 'from', 'speaker', 'name', 'author', 'talker', 'Remark', 'NickName', 'nickname'])
    const sender = hasFlag(isMe) && isTruthyFlag(isMe) ? '我' : String(senderValue ?? (hasFlag(isMe) ? '对方' : ''))
    if (sessionUsername && sender && value.username === sessionUsername) partnerHints.add(sender)
    const recordValue = makeSourceRecord(`import-${String(messages.length).padStart(6, '0')}`, {
      stamp,
      sender,
      content: String(pick(value, ['content', 'text', 'message', 'body', 'StrContent', 'strContent', 'msg']) ?? ''),
      sourceLine: line,
      rawText: JSON.stringify(record),
      explicitType,
      isMe,
    })
    if (recordValue) messages.push(recordValue)
    else addDiagnostic(diagnostics, 'warning', '跳过字段不完整的 JSON 记录。', line)
  })

  return { messages, diagnostics, partnerHints: [...partnerHints] }
}

/* --------------------------------- entry --------------------------------- */

function detectFormat(text: string, fileName: string): SourceFormat {
  const lowerName = fileName.toLowerCase()
  const firstLine = text.replace(/^﻿/, '').split(/\r?\n/).find((line) => line.trim())?.trim() ?? ''
  if (lowerName.endsWith('.json') || firstLine.startsWith('{') || firstLine.startsWith('[')) return 'json'
  if (lowerName.endsWith('.csv') || lowerName.endsWith('.tsv')) return 'csv'
  if (/,|\t/.test(firstLine) && /日期|时间|date|time|sender|发送者|内容|content|strcontent|issender/i.test(firstLine)) return 'csv'
  if (text.trim()) return 'wechat-text'
  return 'unknown'
}

/** Export tools such as JunHaiChatExport name files `chat_<partner>.csv` (or `chat_<partner>_2.csv` when split). */
function partnerHintsFromFileName(fileName: string) {
  const match = fileName.match(/^chat_(.+)\.[a-z0-9]+$/i)
  if (!match) return []
  const name = match[1].trim()
  const unsplit = name.replace(/_\d+$/, '')
  return unsplit !== name ? [name, unsplit] : [name]
}

function buildParticipants(messages: SourceRecord[], partnerHints: string[] = []): SourceParticipant[] {
  const bySender = new Map<string, SourceParticipant>()
  messages.forEach((message) => {
    const existing = bySender.get(message.rawSender)
    if (existing) {
      existing.messageCount += 1
      existing.lastSeen = message.date
      return
    }
    bySender.set(message.rawSender, {
      name: message.rawSender,
      messageCount: 1,
      firstSeen: message.date,
      lastSeen: message.date,
      suggestedRole: roleForSender(message.rawSender),
    })
  })
  const participants = [...bySender.values()].sort((a, b) => b.messageCount - a.messageCount)
  const nobodyKnown = participants.every((participant) => participant.suggestedRole === 'unknown')
  if (nobodyKnown && partnerHints.length) {
    participants.forEach((participant) => {
      if (partnerHints.includes(participant.name)) participant.suggestedRole = 'partner'
    })
  }
  // In a two-person chat, if one side is known the other one can be inferred.
  if (participants.length === 2) {
    const [a, b] = participants
    if (a.suggestedRole !== 'unknown' && b.suggestedRole === 'unknown') b.suggestedRole = a.suggestedRole === 'me' ? 'partner' : 'me'
    if (b.suggestedRole !== 'unknown' && a.suggestedRole === 'unknown') a.suggestedRole = b.suggestedRole === 'me' ? 'partner' : 'me'
  }
  return participants
}

export function parseChatFile(text: string, fileName = '粘贴内容.txt'): ChatImportResult {
  const format = detectFormat(text, fileName)
  const parsed = format === 'json'
    ? parseJsonMessages(text)
    : format === 'csv'
      ? parseCsvMessages(text)
      : parseTextMessages(text)
  const messages = parsed.messages.sort((a, b) => a.ts - b.ts)
  const diagnostics = [...parsed.diagnostics]

  if (!messages.length && !diagnostics.some((diagnostic) => diagnostic.severity === 'error')) {
    addDiagnostic(diagnostics, 'error', '没有识别到聊天消息，请确认每条记录包含日期时间、发送者和消息内容。')
  }
  const partnerHints = parsed.partnerHints?.length ? parsed.partnerHints : partnerHintsFromFileName(fileName)
  const participants = buildParticipants(messages, partnerHints)
  const autoPartner = participants.find((participant) => participant.suggestedRole === 'partner' && partnerHints.includes(participant.name))
  if (autoPartner && participants.every((participant) => participant.suggestedRole !== 'unknown')) {
    addDiagnostic(diagnostics, 'info', `已根据导出文件的会话信息自动识别对方为「${autoPartner.name}」，可在下方调整。`)
  }

  const skippedRows = diagnostics.filter((diagnostic) => diagnostic.severity === 'warning').length
  if (messages.length && skippedRows) {
    addDiagnostic(diagnostics, 'info', `已从源文件中提取 ${messages.length.toLocaleString('zh-CN')} 条消息，其余行已进入诊断列表。`)
  }

  const status = diagnostics.some((diagnostic) => diagnostic.severity === 'error')
    ? 'error'
    : skippedRows
      ? 'warning'
      : 'ready'

  return {
    fileName,
    format,
    rawText: text,
    totalLines: text ? text.split(/\r?\n/).length : 0,
    detectedRows: messages.length,
    skippedRows,
    messages,
    participants,
    diagnostics,
    status,
  }
}

export function applyParticipantRoles(messages: SourceRecord[], roleMap: Record<string, Speaker>) {
  return messages.map(({ rawText: _rawText, timestamp: _timestamp, rawSender, ...message }) => ({
    ...message,
    senderName: rawSender,
    speaker: roleMap[rawSender] ?? message.speaker,
  }))
}

export function formatSourceFormat(format: SourceFormat) {
  return {
    'wechat-text': '微信文本',
    json: 'JSON 数据',
    csv: 'CSV / TSV',
    unknown: '未知格式',
  }[format]
}
