import { Download, ImageDown, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { formatMinutes, formatNumber } from '../lib/format'
import { formatDuration } from '../lib/media'
import { downloadBlob } from '../lib/storage'
import type { ChatAnalytics, LanguageAnalytics, Profile } from '../types'

const WIDTH = 1080
const HEIGHT = 1440
const FONT = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif'

const palette = {
  canvas: '#f4f5f1',
  ink: '#1f2925',
  muted: '#7a847d',
  teal: '#277469',
  tealSoft: '#dcebe6',
  coral: '#d97962',
  coralSoft: '#f3ded8',
  gold: '#d8a24e',
  line: '#dfe5de',
}

interface CardData {
  analytics: ChatAnalytics
  language: LanguageAnalytics
  profile: Profile
  togetherDays: number
  /** total connected call time in seconds, 0 when unknown */
  callSeconds?: number
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + width, y, x + width, y + height, radius)
  ctx.arcTo(x + width, y + height, x, y + height, radius)
  ctx.arcTo(x, y + height, x, y, radius)
  ctx.arcTo(x, y, x + width, y, radius)
  ctx.closePath()
}

function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color: string, weight = 500, align: CanvasTextAlign = 'left') {
  ctx.font = `${weight} ${size}px ${FONT}`
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.fillText(value, x, y)
}

function drawCard(canvas: HTMLCanvasElement, { analytics, language, profile, togetherDays, callSeconds = 0 }: CardData) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  canvas.width = WIDTH
  canvas.height = HEIGHT
  ctx.textBaseline = 'alphabetic'

  // background with soft color blobs
  ctx.fillStyle = palette.canvas
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  const blob = (x: number, y: number, r: number, color: string) => {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
    gradient.addColorStop(0, color)
    gradient.addColorStop(1, 'rgba(244,245,241,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
  }
  blob(920, 120, 520, 'rgba(217,121,98,0.20)')
  blob(80, 1320, 560, 'rgba(39,116,105,0.16)')

  const pad = 84
  text(ctx, '关系档案 · WECHAT LOVE STORY', pad, 132, 24, palette.teal, 700)
  text(ctx, `${profile.myName} & ${profile.partnerName}`, pad, 236, 84, palette.ink, 800)
  text(ctx, profile.anniversary ? `在一起的第 ${formatNumber(togetherDays)} 天` : `认识的第 ${formatNumber(togetherDays)} 天`, pad, 300, 36, palette.coral, 700)
  text(ctx, `${analytics.rangeStart.replace(/-/g, '.')} — ${analytics.rangeEnd.replace(/-/g, '.')}`, pad, 350, 26, palette.muted, 500)

  // stat cards
  const stats: Array<[string, string, string]> = [
    ['一共说了', formatNumber(analytics.totalMessages), '条消息'],
    ['有聊天的日子', formatNumber(analytics.activeDays), '天'],
    ['最长连续聊天', formatNumber(analytics.longestStreak.days), '天'],
    callSeconds > 0
      ? ['一共通话', formatDuration(callSeconds), '']
      : ['回复中位时长', formatMinutes((analytics.replyMedian.me + analytics.replyMedian.partner) / 2), ''],
  ]
  const cardWidth = (WIDTH - pad * 2 - 28) / 2
  stats.forEach(([label, value, unit], index) => {
    const x = pad + (index % 2) * (cardWidth + 28)
    const y = 404 + Math.floor(index / 2) * 178
    ctx.fillStyle = 'rgba(255,255,255,0.86)'
    roundRect(ctx, x, y, cardWidth, 150, 22)
    ctx.fill()
    ctx.strokeStyle = palette.line
    ctx.lineWidth = 2
    ctx.stroke()
    text(ctx, label, x + 32, y + 50, 24, palette.muted, 600)
    text(ctx, value, x + 32, y + 118, 54, palette.ink, 800)
    ctx.font = `800 54px ${FONT}`
    const valueWidth = ctx.measureText(value).width
    if (unit) text(ctx, unit, x + 40 + valueWidth, y + 118, 24, palette.muted, 600)
  })

  // balance bar
  let y = 800
  text(ctx, '谁说得更多', pad, y, 26, palette.ink, 700)
  y += 30
  const barWidth = WIDTH - pad * 2
  const mineWidth = Math.max(12, (barWidth * analytics.mineRatio) / 100)
  ctx.fillStyle = palette.teal
  roundRect(ctx, pad, y, mineWidth, 26, 13)
  ctx.fill()
  ctx.fillStyle = palette.coral
  roundRect(ctx, pad + mineWidth + 6, y, barWidth - mineWidth - 6, 26, 13)
  ctx.fill()
  text(ctx, `${profile.myName} ${analytics.mineRatio}%`, pad, y + 66, 24, palette.teal, 700)
  text(ctx, `${profile.partnerName} ${analytics.partnerRatio}%`, WIDTH - pad, y + 66, 24, palette.coral, 700, 'right')

  // hourly bars
  y = 960
  text(ctx, `最常在 ${analytics.activeHourLabel} 聊天`, pad, y, 26, palette.ink, 700)
  const chartTop = y + 28
  const chartHeight = 130
  const maxHour = Math.max(1, ...analytics.hourly.map((hour) => hour.total))
  const slot = barWidth / 24
  analytics.hourly.forEach((hour, index) => {
    const height = Math.max(4, (hour.total / maxHour) * chartHeight)
    ctx.fillStyle = hour.hour === analytics.activeHour?.hour ? palette.coral : 'rgba(39,116,105,0.72)'
    roundRect(ctx, pad + index * slot + 4, chartTop + chartHeight - height, slot - 8, height, 5)
    ctx.fill()
  })
  ;[0, 6, 12, 18, 23].forEach((hour) => text(ctx, `${hour}时`, pad + hour * slot + slot / 2, chartTop + chartHeight + 34, 20, palette.muted, 500, 'center'))

  // top words
  y = 1250
  text(ctx, '你们最常说', pad, y, 26, palette.ink, 700)
  let x = pad
  const chipY = y + 24
  language.topWords.slice(0, 7).forEach((word, index) => {
    ctx.font = `700 28px ${FONT}`
    const width = ctx.measureText(word.word).width + 40
    if (x + width > WIDTH - pad) return
    ctx.fillStyle = index % 2 ? palette.coralSoft : palette.tealSoft
    roundRect(ctx, x, chipY, width, 54, 27)
    ctx.fill()
    text(ctx, word.word, x + 20, chipY + 37, 28, index % 2 ? '#aa5e4d' : palette.teal, 700)
    x += width + 14
  })

  text(ctx, '数据只在本地浏览器生成', WIDTH - pad, HEIGHT - 44, 20, palette.muted, 500, 'right')
}

export default function ShareCardDialog({
  data,
  onClose,
  onDownloaded,
}: {
  data: CardData
  onClose: () => void
  onDownloaded: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [preview, setPreview] = useState('')

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    drawCard(canvas, data)
    setPreview(canvas.toDataURL('image/png'))
  }, [data])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const download = () => {
    canvasRef.current?.toBlob((blob) => {
      if (!blob) return
      downloadBlob(blob, `我们的聊天档案-${data.analytics.rangeEnd || 'card'}.png`)
      onDownloaded()
    }, 'image/png')
  }

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dialog share-dialog" role="dialog" aria-modal="true" aria-labelledby="share-title">
        <div className="dialog-head">
          <div>
            <div className="panel-eyebrow"><ImageDown size={12} /> 纪念卡片</div>
            <h2 id="share-title">把这段时间，存成一张图</h2>
            <p>基于当前的分析区间生成，图片只在本地绘制。</p>
          </div>
          <button type="button" className="icon-button" aria-label="关闭" onClick={onClose}><X size={16} /></button>
        </div>
        <canvas ref={canvasRef} className="visually-hidden" aria-hidden="true" />
        <div className="share-preview">
          {preview ? <img src={preview} alt="纪念卡片预览" /> : null}
        </div>
        <div className="dialog-actions">
          <button type="button" className="ghost-button" onClick={onClose}>关闭</button>
          <button type="button" className="primary-button" onClick={download}><Download size={15} /> 下载 PNG</button>
        </div>
      </div>
    </div>
  )
}
