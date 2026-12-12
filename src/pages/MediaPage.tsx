import { AudioLines, Camera, Clapperboard, Info, Mic, MoveRight, Phone, PhoneCall, PhoneMissed, Timer, Video } from 'lucide-react'
import type { ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AnimatedNumber } from '../components/motion'
import { COLORS, EmptyState, MetricCard, PageIntro, PanelHeading, SplitBar, axisTick, tooltipStyle } from '../components/ui'
import { formatLongDate, formatNumber, formatShortDate } from '../lib/format'
import { formatClock, formatDuration, type CallKind, type MediaAnalytics } from '../lib/media'
import { weekdayLabel } from '../lib/time'
import type { Profile } from '../types'

const CALL_COLORS = { voice: COLORS.lilac, video: COLORS.gold }

const kindLabel: Record<CallKind, string> = { voice: '语音通话', video: '视频通话', unknown: '通话' }

const statusLabels: Array<{ key: keyof MediaAnalytics['calls']['byStatus']; label: string }> = [
  { key: 'connected', label: '接通' },
  { key: 'cancelled', label: '取消' },
  { key: 'no-answer', label: '无应答' },
  { key: 'busy', label: '忙线' },
  { key: 'declined', label: '拒绝' },
]

function minutesTick(value: number) {
  return value >= 120 ? `${Math.round(value / 60)}时` : `${Math.round(value)}分`
}

export default function MediaPage({
  media,
  profile,
  controls,
  onOpenReplay,
}: {
  media: MediaAnalytics
  profile: Profile
  controls: ReactNode
  onOpenReplay: (target: { messageId?: string; date?: string }) => void
}) {
  const names = { me: profile.myName, partner: profile.partnerName }
  const { calls, voice, visual } = media
  const voiceCount = voice.count.me + voice.count.partner
  const voiceSeconds = voice.seconds.me + voice.seconds.partner
  const imageCount = visual.images.me + visual.images.partner
  const videoCount = visual.videos.me + visual.videos.partner
  const longestCall = calls.longest[0]
  const movies = Math.round(calls.totalSeconds / 7200)
  const speakerName = (key: string) => (key === 'mine' || key === 'imagesMine' ? names.me : names.partner)

  const intro = (
    <PageIntro
      eyebrow="声音与画面"
      icon={AudioLines}
      title="除了打字，你们还这样陪着对方。"
      description="打了多久电话、谁更爱发语音、照片都是什么时候分享的。时长来自微信数据库里每条语音和每通电话的记录。"
      controls={controls}
    />
  )

  if (!media.hasAnything) {
    return <div className="page-content">{intro}<EmptyState label="这段时间里没有语音、通话、图片或视频" /></div>
  }

  return (
    <div className="page-content">
      {intro}

      {!media.hasDurations ? (
        <div className="insight-strip media-notice">
          <div className="insight-icon"><Info size={18} aria-hidden="true" /></div>
          <div className="insight-copy">
            <span>这份档案里没有时长信息</span>
            <p>导出文件只记了「[语音]」「[通话]」。用「导入聊天 → 从本机微信一键提取」重新载入，就能看到通话和语音的时长。</p>
          </div>
        </div>
      ) : null}

      <section className="metric-grid" aria-label="声音与画面指标">
        <MetricCard
          accent="lilac"
          icon={PhoneCall}
          label="通话总时长"
          value={media.hasDurations ? <AnimatedNumber value={calls.totalSeconds} format={formatDuration} /> : `${formatNumber(calls.total)} 次`}
          context={<>接通 <span className="metric-neutral">{formatNumber(calls.connected)}</span> / {formatNumber(calls.total)} 次{movies >= 2 ? ` · 约等于 ${movies} 部电影` : ''}</>}
        />
        <MetricCard
          accent="gold"
          icon={Timer}
          label="最长的一通"
          value={longestCall ? formatDuration(longestCall.seconds) : '暂无'}
          context={longestCall ? <>{formatShortDate(longestCall.message.date)} · {kindLabel[longestCall.kind ?? 'unknown']}</> : '还没有接通的电话'}
        />
        <MetricCard
          accent="mint"
          icon={Mic}
          label="语音消息"
          value={<AnimatedNumber value={voiceCount} />}
          context={voiceSeconds ? <>合计 <span className="metric-neutral">{formatDuration(voiceSeconds)}</span></> : <>{names.me} {formatNumber(voice.count.me)} · {names.partner} {formatNumber(voice.count.partner)}</>}
        />
        <MetricCard
          accent="coral"
          icon={Camera}
          label="照片与视频"
          value={<AnimatedNumber value={imageCount + videoCount} />}
          context={<>{formatNumber(imageCount)} 张照片 · {formatNumber(videoCount)} 段视频</>}
        />
      </section>

      {calls.total ? (
        <>
          <section className="overview-grid">
            <article className="panel">
              <PanelHeading
                eyebrow="01 · 通话走势"
                title={media.periodUnit === 'day' ? '每天打了多久电话' : '每个月打了多久电话'}
                description="只统计接通的通话，按语音和视频分开。"
                action={<span className="panel-badge"><Phone size={13} /> 平均每通 {formatDuration(calls.averageSeconds)}</span>}
              />
              {media.hasDurations ? (
                <div className="chart-container trend-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={media.periods} margin={{ top: 10, right: 6, left: -8, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke={COLORS.grid} strokeDasharray="3 5" />
                      <XAxis dataKey="label" axisLine={false} tickLine={false} tick={axisTick} minTickGap={14} />
                      <YAxis axisLine={false} tickLine={false} tick={axisTick} width={44} tickFormatter={minutesTick} />
                      <Tooltip cursor={{ fill: '#f2f4ef' }} {...tooltipStyle} formatter={(value, name) => [formatDuration(Number(value) * 60), name === 'voiceCallMinutes' ? '语音通话' : '视频通话']} />
                      <Legend iconType="circle" iconSize={7} formatter={(value) => <span className="chart-legend-text">{value === 'voiceCallMinutes' ? '语音通话' : '视频通话'}</span>} />
                      <Bar dataKey="voiceCallMinutes" stackId="call" fill={CALL_COLORS.voice} maxBarSize={38} animationDuration={900} />
                      <Bar dataKey="videoCallMinutes" stackId="call" fill={CALL_COLORS.video} radius={[5, 5, 0, 0]} maxBarSize={38} animationDuration={900} animationBegin={150} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <EmptyState label="没有通话时长数据" />}
            </article>

            <article className="panel">
              <PanelHeading eyebrow="02 · 通话结构" title="语音还是视频，谁打给谁" description="发起方就是拨出这通电话的人。" />
              <div className="conversation-stats">
                <div className="stat-row">
                  <div className="stat-row-head">
                    <span>语音 / 视频</span>
                    <span className="stat-row-values"><b className="lilac-text">语音 {formatNumber(calls.byKind.voice.count)}</b> · <b className="gold-text">视频 {formatNumber(calls.byKind.video.count)}</b> 次</span>
                  </div>
                  <SplitBar mine={calls.byKind.voice.count} partner={calls.byKind.video.count} tone="calls" />
                </div>
                {media.hasDurations ? (
                  <div className="stat-row">
                    <div className="stat-row-head">
                      <span>通话时长</span>
                      <span className="stat-row-values"><b className="lilac-text">语音 {formatDuration(calls.byKind.voice.seconds)}</b> · <b className="gold-text">视频 {formatDuration(calls.byKind.video.seconds)}</b></span>
                    </div>
                    <SplitBar mine={calls.byKind.voice.seconds} partner={calls.byKind.video.seconds} tone="calls" />
                  </div>
                ) : null}
                <div className="stat-row">
                  <div className="stat-row-head">
                    <span>谁拨出的</span>
                    <span className="stat-row-values"><b className="mint-text">{names.me} {formatNumber(calls.started.me)}</b> · <b className="coral-text">{names.partner} {formatNumber(calls.started.partner)}</b> 次</span>
                  </div>
                  <SplitBar mine={calls.started.me} partner={calls.started.partner} />
                </div>
              </div>
              <div className="call-status">
                {statusLabels.filter(({ key }) => calls.byStatus[key]).map(({ key, label }) => (
                  <span key={key} className={`call-chip ${key}`}>
                    {key === 'connected' ? <PhoneCall size={12} /> : <PhoneMissed size={12} />}
                    {label} <b>{formatNumber(calls.byStatus[key])}</b>
                  </span>
                ))}
              </div>
              {calls.longestDay ? (
                <button type="button" className="longest-session" onClick={() => onOpenReplay({ date: calls.longestDay?.date })}>
                  <span className="metric-icon gold"><Phone size={15} /></span>
                  <div>
                    <strong>电话打得最久的一天：{formatDuration(calls.longestDay.seconds)}</strong>
                    <span>{formatLongDate(calls.longestDay.date)} · {weekdayLabel(calls.longestDay.date)} · 点击回放</span>
                  </div>
                </button>
              ) : null}
            </article>
          </section>

          <section className="lower-grid media-pair">
            <article className="panel">
              <PanelHeading eyebrow="03 · 通话时段" title="一般几点打电话" description="按拨出的时间统计通话次数。" />
              <div className="chart-container hourly-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={calls.hourly} margin={{ top: 12, right: 4, left: -20, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={COLORS.grid} strokeDasharray="3 5" />
                    <XAxis dataKey="hour" axisLine={false} tickLine={false} tick={{ ...axisTick, fontSize: 10 }} interval={2} tickFormatter={(hour: number) => `${hour}时`} />
                    <YAxis axisLine={false} tickLine={false} tick={{ ...axisTick, fontSize: 10 }} width={36} allowDecimals={false} />
                    <Tooltip cursor={{ fill: '#f2f4ef' }} {...tooltipStyle} labelFormatter={(hour) => `${hour}:00 – ${Number(hour) + 1}:00`} formatter={(value, name) => [`${value} 次`, name === 'voice' ? '语音通话' : '视频通话']} />
                    <Bar dataKey="voice" stackId="h" fill={CALL_COLORS.voice} maxBarSize={22} animationDuration={900} />
                    <Bar dataKey="video" stackId="h" fill={CALL_COLORS.video} radius={[4, 4, 0, 0]} maxBarSize={22} animationDuration={900} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              {media.hasDurations ? (
                <div className="bucket-row">
                  {calls.buckets.map((bucket) => (
                    <div key={bucket.label}><strong>{formatNumber(bucket.count)}</strong><span>{bucket.label}</span></div>
                  ))}
                </div>
              ) : null}
            </article>

            <article className="panel">
              <PanelHeading eyebrow="04 · 最长的电话" title="舍不得挂的那几通" description="点击可以回到那一天的聊天里。" />
              {calls.longest.length ? (
                <ol className="call-list">
                  {calls.longest.map(({ message, seconds, kind }, index) => (
                    <li key={message.id}>
                      <button type="button" onClick={() => onOpenReplay({ messageId: message.id })}>
                        <span className="call-rank">{index + 1}</span>
                        <span className={`call-kind ${kind}`}>{kind === 'video' ? <Video size={14} /> : <Phone size={14} />}</span>
                        <span className="call-main">
                          <strong>{formatDuration(seconds)}</strong>
                          <small>{formatLongDate(message.date)} {message.time} · {names[message.speaker]} 拨出的{kindLabel[kind ?? 'unknown']}</small>
                        </span>
                        <span className="call-clock">{formatClock(seconds)}</span>
                        <MoveRight size={14} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ol>
              ) : <EmptyState label="没有带时长的通话记录" />}
            </article>
          </section>
        </>
      ) : null}

      {voiceCount ? (
        <section className="lower-grid media-pair">
          <article className="panel">
            <PanelHeading
              eyebrow="05 · 语音消息"
              title={voice.count.me === voice.count.partner ? '语音发得一样多' : `${voice.count.me > voice.count.partner ? names.me : names.partner} 更爱发语音`}
              description="条数、总时长和平均每条多长。"
              action={<Mic size={18} className="heading-icon" aria-hidden="true" />}
            />
            <div className="conversation-stats">
              <div className="stat-row">
                <div className="stat-row-head">
                  <span>条数</span>
                  <span className="stat-row-values"><b className="mint-text">{names.me} {formatNumber(voice.count.me)}</b> · <b className="coral-text">{names.partner} {formatNumber(voice.count.partner)}</b> 条</span>
                </div>
                <SplitBar mine={voice.count.me} partner={voice.count.partner} />
              </div>
              {voiceSeconds ? (
                <>
                  <div className="stat-row">
                    <div className="stat-row-head">
                      <span>总时长</span>
                      <span className="stat-row-values"><b className="mint-text">{names.me} {formatDuration(voice.seconds.me)}</b> · <b className="coral-text">{names.partner} {formatDuration(voice.seconds.partner)}</b></span>
                    </div>
                    <SplitBar mine={voice.seconds.me} partner={voice.seconds.partner} />
                  </div>
                  <div className="reply-medians">
                    {(['me', 'partner'] as const).map((speaker) => {
                      const longest = voice.longest[speaker]
                      return (
                        <button type="button" key={speaker} className={`reply-median ${speaker === 'me' ? 'mine' : 'partner'}`} onClick={() => longest && onOpenReplay({ messageId: longest.message.id })}>
                          <span>{names[speaker]} · 平均每条</span>
                          <strong>{voice.count[speaker] ? Math.round((voice.seconds[speaker] / voice.count[speaker]) * 10) / 10 : 0} 秒</strong>
                          <small>{longest ? `最长 ${Math.round(longest.seconds)} 秒 · ${formatShortDate(longest.message.date)}` : '暂无'}</small>
                        </button>
                      )
                    })}
                  </div>
                </>
              ) : null}
            </div>
          </article>

          <article className="panel">
            <PanelHeading eyebrow="06 · 语音长度" title="一条语音说多久" description={voiceSeconds ? '按每条语音的长度分组。' : '按发送时间统计语音条数。'} />
            <div className="chart-container reply-chart">
              <ResponsiveContainer width="100%" height="100%">
                {voiceSeconds ? (
                  <BarChart data={voice.buckets} margin={{ top: 8, right: 4, left: -14, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={COLORS.grid} strokeDasharray="3 5" />
                    <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ ...axisTick, fontSize: 10 }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ ...axisTick, fontSize: 10 }} width={42} />
                    <Tooltip cursor={{ fill: '#f2f4ef' }} {...tooltipStyle} formatter={(value, name) => [`${value} 条`, speakerName(String(name))]} />
                    <Legend iconType="circle" iconSize={7} formatter={(value) => <span className="chart-legend-text">{speakerName(String(value))}</span>} />
                    <Bar dataKey="mine" fill={COLORS.teal} radius={[4, 4, 0, 0]} maxBarSize={30} animationDuration={900} />
                    <Bar dataKey="partner" fill={COLORS.coral} radius={[4, 4, 0, 0]} maxBarSize={30} animationDuration={900} />
                  </BarChart>
                ) : (
                  <BarChart data={voice.hourly} margin={{ top: 8, right: 4, left: -14, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={COLORS.grid} strokeDasharray="3 5" />
                    <XAxis dataKey="hour" axisLine={false} tickLine={false} tick={{ ...axisTick, fontSize: 10 }} interval={2} tickFormatter={(hour: number) => `${hour}时`} />
                    <YAxis axisLine={false} tickLine={false} tick={{ ...axisTick, fontSize: 10 }} width={42} />
                    <Tooltip cursor={{ fill: '#f2f4ef' }} {...tooltipStyle} formatter={(value, name) => [`${value} 条`, speakerName(String(name))]} />
                    <Bar dataKey="mine" stackId="v" fill={COLORS.teal} maxBarSize={22} />
                    <Bar dataKey="partner" stackId="v" fill={COLORS.coral} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          </article>
        </section>
      ) : null}

      {imageCount + videoCount ? (
        <section className="lower-grid media-pair">
          <article className="panel">
            <PanelHeading
              eyebrow="07 · 照片分享"
              title={media.periodUnit === 'day' ? '每天分享了多少照片' : '每个月分享了多少照片'}
              description="两个人各自发出的图片数量。"
              action={<Camera size={18} className="heading-icon" aria-hidden="true" />}
            />
            <div className="chart-container hourly-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={media.periods} margin={{ top: 12, right: 4, left: -14, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={COLORS.grid} strokeDasharray="3 5" />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ ...axisTick, fontSize: 10 }} minTickGap={14} />
                  <YAxis axisLine={false} tickLine={false} tick={{ ...axisTick, fontSize: 10 }} width={40} allowDecimals={false} />
                  <Tooltip cursor={{ fill: '#f2f4ef' }} {...tooltipStyle} formatter={(value, name) => [`${value} 张`, speakerName(String(name))]} />
                  <Bar dataKey="imagesMine" stackId="i" fill={COLORS.teal} maxBarSize={34} animationDuration={900} />
                  <Bar dataKey="imagesPartner" stackId="i" fill={COLORS.coral} radius={[4, 4, 0, 0]} maxBarSize={34} animationDuration={900} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </article>

          <article className="panel">
            <PanelHeading eyebrow="08 · 画面" title="照片、视频和表情包" description="谁更爱拍给对方看。" action={<Clapperboard size={18} className="heading-icon" aria-hidden="true" />} />
            <div className="conversation-stats">
              {([
                ['照片', visual.images, '张'],
                ['视频', visual.videos, '段'],
                ['表情包', visual.stickers, '个'],
              ] as const).filter(([, value]) => value.me + value.partner).map(([label, value, unit]) => (
                <div className="stat-row" key={label}>
                  <div className="stat-row-head">
                    <span>{label}</span>
                    <span className="stat-row-values"><b className="mint-text">{names.me} {formatNumber(value.me)}</b> · <b className="coral-text">{names.partner} {formatNumber(value.partner)}</b> {unit}</span>
                  </div>
                  <SplitBar mine={value.me} partner={value.partner} />
                </div>
              ))}
            </div>
            {visual.videoSeconds ? <p className="media-footnote"><Video size={13} /> 视频加起来 {formatDuration(visual.videoSeconds)}</p> : null}
            {visual.peakDay ? (
              <button type="button" className="longest-session" onClick={() => onOpenReplay({ date: visual.peakDay?.date })}>
                <span className="metric-icon coral"><Camera size={15} /></span>
                <div>
                  <strong>照片最多的一天：{visual.peakDay.count} 张</strong>
                  <span>{formatLongDate(visual.peakDay.date)} · {weekdayLabel(visual.peakDay.date)} · 点击回放</span>
                </div>
              </button>
            ) : null}
          </article>
        </section>
      ) : null}
    </div>
  )
}
