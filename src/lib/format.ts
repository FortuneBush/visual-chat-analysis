export function formatNumber(value: number) {
  return Math.round(value).toLocaleString('zh-CN')
}

export function formatShortDate(value: string) {
  return value ? `${value.slice(5, 7)}.${value.slice(8, 10)}` : '--'
}

export function formatLongDate(value: string) {
  if (!value) return '--'
  return `${value.slice(0, 4)} 年 ${Number(value.slice(5, 7))} 月 ${Number(value.slice(8, 10))} 日`
}

export function formatMinutes(minutes: number) {
  if (!minutes) return '暂无'
  if (minutes < 1) return `${Math.max(1, Math.round(minutes * 60))} 秒`
  if (minutes < 60) return `${Math.round(minutes * 10) / 10} 分钟`
  const hours = Math.floor(minutes / 60)
  return `${hours} 小时 ${Math.round(minutes % 60)} 分`
}

export function formatPercent(part: number, total: number) {
  if (!total) return '0%'
  return `${Math.round((part / total) * 100)}%`
}

export function formatDelta(current: number, previous: number) {
  if (!previous) return null
  const delta = Math.round(((current - previous) / previous) * 100)
  // "+14478%" is hard to read; past 3x say how many times instead
  if (current >= previous * 3) return { value: delta, label: `×${Math.round(current / previous)} 倍` }
  return { value: delta, label: `${delta > 0 ? '+' : ''}${delta}%` }
}
