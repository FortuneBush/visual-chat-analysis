import { ArrowDownToLine, ArrowLeft, ArrowUpToLine, CalendarSearch, MessagesSquare, Search, Shuffle, X } from 'lucide-react'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { EmptyState, PageIntro, Segmented } from '../components/ui'
import { formatLongDate, formatNumber } from '../lib/format'
import { weekdayLabel } from '../lib/time'
import type { ChatMessage, Profile, Speaker } from '../types'

export interface ReplayTarget {
  messageId?: string
  date?: string
  query?: string
  nonce: number
}

const PAGE = 150
const MAX_RESULTS = 300

type SpeakerFilter = 'all' | Speaker

function highlight(text: string, query: string): ReactNode {
  if (!query) return text
  const lower = text.toLowerCase()
  const needle = query.toLowerCase()
  const parts: ReactNode[] = []
  let cursor = 0
  let index = lower.indexOf(needle)
  while (index >= 0) {
    if (index > cursor) parts.push(text.slice(cursor, index))
    parts.push(<mark key={index}>{text.slice(index, index + needle.length)}</mark>)
    cursor = index + needle.length
    index = lower.indexOf(needle, cursor)
  }
  if (cursor < text.length) parts.push(text.slice(cursor))
  return parts
}

export default function ReplayPage({
  messages,
  profile,
  target,
}: {
  messages: ChatMessage[]
  profile: Profile
  target: ReplayTarget | null
}) {
  const names = { me: profile.myName, partner: profile.partnerName }
  const [window_, setWindow] = useState(() => ({ start: Math.max(0, messages.length - PAGE), end: messages.length }))
  const [highlightId, setHighlightId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [speaker, setSpeaker] = useState<SpeakerFilter>('all')
  const [contextMode, setContextMode] = useState(false)
  const [jumpDate, setJumpDate] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const scrollToId = useRef<string | 'bottom' | null>('bottom')
  const preserveFrom = useRef<number | null>(null)

  const indexById = useMemo(() => new Map(messages.map((message, index) => [message.id, index])), [messages])

  const focusIndex = (index: number, id: string | null) => {
    const start = Math.max(0, index - 60)
    setWindow({ start, end: Math.min(messages.length, start + PAGE + 60) })
    setHighlightId(id)
    scrollToId.current = id ?? messages[index]?.id ?? null
  }

  const jumpToDate = (date: string) => {
    const index = messages.findIndex((message) => message.date >= date)
    if (index < 0) return
    setContextMode(true)
    focusIndex(index, null)
    scrollToId.current = messages[index].id
  }

  // external navigation (from charts, milestones, recent messages)
  useEffect(() => {
    if (!target) return
    setQuery(target.query ?? '')
    setContextMode(false)
    if (target.query) {
      setSpeaker('all')
      return
    }
    if (target.messageId && indexById.has(target.messageId)) {
      focusIndex(indexById.get(target.messageId) ?? 0, target.messageId)
    } else if (target.date) {
      jumpToDate(target.date)
      setJumpDate(target.date)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.nonce])

  // reset when a different archive is loaded
  useEffect(() => {
    if (target) return
    setWindow({ start: Math.max(0, messages.length - PAGE), end: messages.length })
    scrollToId.current = 'bottom'
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages])

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return null
    const matched = messages.filter((message) =>
      (speaker === 'all' || message.speaker === speaker) && message.content.toLowerCase().includes(needle),
    )
    return {
      total: matched.length,
      mine: matched.filter((message) => message.speaker === 'me').length,
      items: matched.slice(-MAX_RESULTS).reverse(),
    }
  }, [messages, query, speaker])

  const visible = messages.slice(window_.start, window_.end)
  const showResults = Boolean(results) && !contextMode

  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    if (preserveFrom.current !== null) {
      list.scrollTop += list.scrollHeight - preserveFrom.current
      preserveFrom.current = null
      return
    }
    const id = scrollToId.current
    if (!id) return
    scrollToId.current = null
    if (id === 'bottom') {
      list.scrollTop = list.scrollHeight
      return
    }
    const element = list.querySelector<HTMLElement>(`[data-id="${id}"]`)
    if (element) list.scrollTop = element.offsetTop - list.clientHeight / 2 + element.clientHeight / 2
  })

  const loadEarlier = () => {
    preserveFrom.current = listRef.current?.scrollHeight ?? null
    setWindow((current) => ({ ...current, start: Math.max(0, current.start - PAGE) }))
  }

  const loadLater = () => setWindow((current) => ({ ...current, end: Math.min(messages.length, current.end + PAGE) }))

  const randomDay = () => {
    const dates = [...new Set(messages.map((message) => message.date))]
    const date = dates[Math.floor(Math.random() * dates.length)]
    setJumpDate(date)
    jumpToDate(date)
  }

  if (!messages.length) {
    return <div className="page-content"><EmptyState label="导入聊天后，就可以在这里回放每一条消息" /></div>
  }

  return (
    <div className="page-content">
      <PageIntro
        eyebrow="聊天回放"
        icon={MessagesSquare}
        title="回到当时的对话里。"
        description="按日期跳转、搜索关键词，或者随机翻到某一天。所有内容只在本地浏览器里读取。"
      />

      <section className="replay-layout">
        <aside className="panel replay-tools">
          <label className="replay-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              placeholder="搜索聊天内容，如「晚安」"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setContextMode(false)
              }}
            />
            {query ? <button type="button" aria-label="清空搜索" onClick={() => { setQuery(''); setContextMode(false) }}><X size={14} /></button> : null}
          </label>
          <Segmented
            label="按发送者筛选搜索结果"
            value={speaker}
            onChange={setSpeaker}
            options={[{ value: 'all', label: '全部' }, { value: 'me', label: names.me }, { value: 'partner', label: names.partner }]}
          />

          <div className="replay-tool-group">
            <span className="replay-tool-label"><CalendarSearch size={14} /> 跳到某一天</span>
            <input
              type="date"
              className="replay-date"
              value={jumpDate}
              min={messages[0].date}
              max={messages[messages.length - 1].date}
              onChange={(event) => {
                setJumpDate(event.target.value)
                if (event.target.value) jumpToDate(event.target.value)
              }}
            />
            <div className="replay-quick">
              <button type="button" className="ghost-button" onClick={() => { setContextMode(true); focusIndex(0, messages[0].id) }}><ArrowUpToLine size={14} /> 第一条</button>
              <button type="button" className="ghost-button" onClick={() => { setContextMode(true); setWindow({ start: Math.max(0, messages.length - PAGE), end: messages.length }); setHighlightId(null); scrollToId.current = 'bottom' }}><ArrowDownToLine size={14} /> 最新</button>
              <button type="button" className="ghost-button" onClick={randomDay}><Shuffle size={14} /> 随机一天</button>
            </div>
          </div>

          <div className="replay-stats">
            <div><span>档案共</span><strong>{formatNumber(messages.length)}</strong><span>条</span></div>
            <div><span>时间跨度</span><strong className="small">{messages[0].date}</strong><span>至 {messages[messages.length - 1].date}</span></div>
            {results ? (
              <div><span>搜索命中</span><strong>{formatNumber(results.total)}</strong><span>{names.me} {results.mine} · {names.partner} {results.total - results.mine}</span></div>
            ) : null}
          </div>
        </aside>

        <article className="panel replay-panel">
          {showResults && results ? (
            <div className="replay-results">
              <div className="replay-results-head">
                <strong>找到 {formatNumber(results.total)} 条包含「{query.trim()}」的消息</strong>
                <span>{results.total > MAX_RESULTS ? `显示最近 ${MAX_RESULTS} 条，` : ''}点击可查看上下文</span>
              </div>
              {results.items.length ? results.items.map((message) => (
                <button
                  type="button"
                  key={message.id}
                  className="result-row"
                  onClick={() => {
                    setContextMode(true)
                    focusIndex(indexById.get(message.id) ?? 0, message.id)
                  }}
                >
                  <span className={`result-who ${message.speaker === 'me' ? 'mine' : 'partner'}`}>{names[message.speaker]}</span>
                  <span className="result-text">{highlight(message.content, query.trim())}</span>
                  <span className="result-time">{message.date} {message.time}</span>
                </button>
              )) : <EmptyState label="没有找到匹配的消息，换个词试试" />}
            </div>
          ) : (
            <>
              {results ? (
                <button type="button" className="text-button replay-back" onClick={() => setContextMode(false)}>
                  <ArrowLeft size={14} /> 返回搜索结果
                </button>
              ) : null}
              <div className="chat-scroll" ref={listRef}>
                {window_.start > 0 ? (
                  <button type="button" className="load-more" onClick={loadEarlier}>加载更早的消息（还有 {formatNumber(window_.start)} 条）</button>
                ) : <div className="chat-origin">— 档案从这里开始 —</div>}
                {visible.map((message, index) => {
                  const previous = visible[index - 1] ?? messages[window_.start - 1]
                  const newDay = !previous || previous.date !== message.date
                  const sameSender = !newDay && previous?.speaker === message.speaker && message.ts - previous.ts < 5 * 60_000
                  return (
                    <Fragment key={message.id}>
                      {newDay ? (
                        <div className="chat-day"><span>{formatLongDate(message.date)} · {weekdayLabel(message.date)}</span></div>
                      ) : null}
                      <div
                        data-id={message.id}
                        className={`chat-line ${message.speaker === 'me' ? 'mine' : 'partner'} ${sameSender ? 'grouped' : ''} ${highlightId === message.id ? 'highlighted' : ''}`}
                      >
                        {!sameSender ? <span className="chat-avatar">{names[message.speaker].slice(0, 1)}</span> : <span className="chat-avatar spacer" />}
                        <div className="chat-bubble-wrap">
                          <div className={`chat-bubble type-${message.type}`}>{highlight(message.content, contextMode ? query.trim() : '')}</div>
                          <span className="chat-time">{message.time}</span>
                        </div>
                      </div>
                    </Fragment>
                  )
                })}
                {window_.end < messages.length ? (
                  <button type="button" className="load-more" onClick={loadLater}>加载之后的消息（还有 {formatNumber(messages.length - window_.end)} 条）</button>
                ) : <div className="chat-origin">— 最新的消息 —</div>}
              </div>
            </>
          )}
        </article>
      </section>
    </div>
  )
}
