import { useMemo, useState } from 'react'
import { weekdayIndex } from '../lib/time'
import { formatLongDate, formatNumber } from '../lib/format'
import type { DailyStat } from '../types'

function levelThresholds(values: number[]) {
  const nonZero = values.filter(Boolean).sort((a, b) => a - b)
  if (!nonZero.length) return [1, 1, 1]
  const q = (ratio: number) => nonZero[Math.min(nonZero.length - 1, Math.floor(nonZero.length * ratio))]
  return [q(0.25), q(0.5), q(0.8)]
}

function levelFor(value: number, thresholds: number[]) {
  if (!value) return 0
  if (value <= thresholds[0]) return 1
  if (value <= thresholds[1]) return 2
  if (value <= thresholds[2]) return 3
  return 4
}

const rowLabels = ['一', '', '三', '', '五', '', '日']

export function CalendarHeatmap({
  daily,
  names,
  onSelectDate,
}: {
  daily: DailyStat[]
  names: { me: string; partner: string }
  onSelectDate?: (date: string) => void
}) {
  const years = useMemo(() => [...new Set(daily.filter((day) => day.total).map((day) => day.date.slice(0, 4)))], [daily])
  const multiYear = daily.length > 380 && years.length > 1
  const [year, setYear] = useState<string>('')
  const activeYear = multiYear ? (years.includes(year) ? year : years[years.length - 1]) : ''
  const [hovered, setHovered] = useState<DailyStat | null>(null)

  const visible = useMemo(
    () => (activeYear ? daily.filter((day) => day.date.startsWith(activeYear)) : daily),
    [daily, activeYear],
  )
  const thresholds = useMemo(() => levelThresholds(visible.map((day) => day.total)), [visible])

  if (!visible.length) return null

  // pad the first column so rows line up with weekdays (Monday first)
  const leading = (weekdayIndex(visible[0].date) + 6) % 7
  const cells: Array<DailyStat | null> = [...Array<null>(leading).fill(null), ...visible]
  const weeks = Math.ceil(cells.length / 7)
  const monthLabels: Array<{ column: number; label: string }> = []
  visible.forEach((day, index) => {
    if (day.date.slice(8) === '01' || index === 0) {
      const column = Math.floor((index + leading) / 7)
      if (!monthLabels.some((item) => Math.abs(item.column - column) < 3)) {
        monthLabels.push({ column, label: `${Number(day.date.slice(5, 7))}月` })
      }
    }
  })
  const activeCount = visible.filter((day) => day.total).length
  const lastDate = visible[visible.length - 1].date

  return (
    <div className="calendar-heatmap">
      {multiYear ? (
        <div className="year-tabs" role="tablist" aria-label="选择年份">
          {years.map((item) => (
            <button key={item} type="button" role="tab" aria-selected={item === activeYear} className={item === activeYear ? 'selected' : ''} onClick={() => setYear(item)}>
              {item}
            </button>
          ))}
        </div>
      ) : null}
      <div className="calendar-scroll">
        <div className="calendar-frame" style={{ ['--weeks' as string]: weeks }}>
          <div className="calendar-months">
            {monthLabels.map((item) => (
              <span key={`${item.column}-${item.label}`} style={{ gridColumnStart: item.column + 1 }}>{item.label}</span>
            ))}
          </div>
          <div className="calendar-rows">
            {rowLabels.map((label, index) => <span key={index}>{label}</span>)}
          </div>
          <div className="calendar-grid" onMouseLeave={() => setHovered(null)}>
            {cells.map((day, index) => day ? (
              <button
                key={day.date}
                type="button"
                className={`calendar-cell level-${levelFor(day.total, thresholds)}`}
                aria-label={`${formatLongDate(day.date)}：${day.total} 条消息`}
                onMouseEnter={() => setHovered(day)}
                onFocus={() => setHovered(day)}
                onClick={() => day.total && onSelectDate?.(day.date)}
              />
            ) : <span key={`pad-${index}`} className="calendar-cell empty" />)}
          </div>
        </div>
      </div>
      <div className="calendar-footer">
        <span className="calendar-hover">
          {hovered
            ? <><strong>{formatLongDate(hovered.date)}</strong> · {hovered.total ? `${formatNumber(hovered.total)} 条（${names.me} ${hovered.mine} / ${names.partner} ${hovered.partner}）` : '没有聊天'}</>
            : <>{activeCount} 天有聊天 · 截至 {formatLongDate(lastDate)} · 点击格子打开当天回放</>}
        </span>
        <span className="calendar-legend">
          少
          {[0, 1, 2, 3, 4].map((level) => <i key={level} className={`calendar-cell level-${level}`} />)}
          多
        </span>
      </div>
    </div>
  )
}

const weekRowLabels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

export function WeekHourHeatmap({ matrix }: { matrix: number[][] }) {
  const max = Math.max(1, ...matrix.flat())
  const [hovered, setHovered] = useState<{ row: number; hour: number } | null>(null)
  const hoveredValue = hovered ? matrix[hovered.row][hovered.hour] : 0

  return (
    <div className="weekhour">
      <div className="weekhour-grid" onMouseLeave={() => setHovered(null)}>
        <span />
        {Array.from({ length: 24 }, (_, hour) => (
          <span key={hour} className="weekhour-hour">{hour % 3 === 0 ? hour : ''}</span>
        ))}
        {matrix.map((row, rowIndex) => (
          <div className="weekhour-row" key={weekRowLabels[rowIndex]} role="row">
            <span className="weekhour-label">{weekRowLabels[rowIndex]}</span>
            {row.map((value, hour) => (
              <span
                key={hour}
                className="weekhour-cell"
                style={{ ['--intensity' as string]: value ? 0.1 + (value / max) * 0.9 : 0 }}
                onMouseEnter={() => setHovered({ row: rowIndex, hour })}
                aria-label={`${weekRowLabels[rowIndex]} ${hour} 点：${value} 条`}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="calendar-footer">
        <span className="calendar-hover">
          {hovered
            ? <><strong>{weekRowLabels[hovered.row]} {String(hovered.hour).padStart(2, '0')}:00–{String((hovered.hour + 1) % 24).padStart(2, '0')}:00</strong> · {formatNumber(hoveredValue)} 条消息</>
            : '颜色越深，这个时段越常聊天'}
        </span>
      </div>
    </div>
  )
}
