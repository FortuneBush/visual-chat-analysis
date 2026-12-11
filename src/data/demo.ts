import { detectMessageType } from '../lib/importer'
import { toDateString, toTimeString } from '../lib/time'
import type { ChatMessage, Profile, Speaker } from '../types'

/**
 * A deterministic, fictional two-person chat history used for the demo mode.
 * It is generated (not stored) so the bundle stays small and the numbers look natural.
 */

export const demoProfile: Profile = {
  myName: '我',
  partnerName: 'TA',
  anniversary: '2025-05-20',
}

const START = new Date(2025, 2, 8)
const END = new Date(2026, 10, 30)
const TOGETHER = new Date(2025, 4, 20)

function mulberry32(seed: number) {
  let value = seed
  return () => {
    value |= 0
    value = (value + 0x6d2b79f5) | 0
    let t = Math.imul(value ^ (value >>> 15), 1 | value)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const random = mulberry32(520)
const pick = <T,>(items: T[]) => items[Math.floor(random() * items.length)]
const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1))

type Slot = 'morning' | 'noon' | 'afternoon' | 'evening' | 'night'

const pools: Record<Slot, string[]> = {
  morning: ['早安', '早呀，醒了没', '今天降温了，多穿点', '地铁好挤', '起床啦起床啦', '我到公司了', '早餐吃了包子', '困死了', '还没醒…再睡五分钟', '今天天气好好'],
  noon: ['吃饭了吗', '中午吃什么呀', '食堂又是土豆', '午休一下', '下午还有个会', '我点了你上次推荐的那家', '好饿好饿', '吃完了，好撑', '今天的饭好难吃'],
  afternoon: ['好困啊', '在忙吗', '刚刚在开会', '我想喝奶茶', '我给你点了奶茶', '下班还有两个小时', '老板又加需求了', '摸鱼中', '你看这个视频'],
  evening: ['下班了吗', '我到家了', '今天好累', '晚上吃什么', '要不要视频', '想你了', '周末一起去散步吧', '今天的云很好看', '看到这个就想起你了', '你到家了吗', '记得带伞', '好想吃火锅', '这首歌好好听', '今天也辛苦啦', '我在做饭', '等下打电话'],
  night: ['晚安', '早点睡', '还不睡吗', '明天见', '爱你', '做个好梦', '睡不着', '再聊五分钟', '我也想你', '晚安晚安', '明天要早起', '抱抱'],
}

const generic = ['哈哈哈哈', '好呀', '嗯嗯', '真的吗', '我也是', '太可爱了吧', '好的好的', '那明天再说', '笑死', '我觉得可以', '你在干嘛', '周末去哪玩', '我刚刚突然想到你', '一起去吧', '开心', '可以可以', '你说得对', '那就这么定了', '哈哈哈', '辛苦啦']

const flavor: Record<Speaker, string[]> = {
  me: ['哈哈哈哈哈', '收到', '好嘞', '[旺柴]', '没问题', '冲', '[呲牙]', '懂了'],
  partner: ['嘿嘿', '哼', '宝宝', '呜呜呜', '[可怜]', '好耶', '😂', '🥺', '[捂脸]', '抱抱'],
}

const media = ['[动画表情]', '[动画表情]', '[图片]', '[图片]', '[语音]', '[链接] 周末展览', '[视频]']

const slotWindows: Record<Slot, [number, number]> = {
  morning: [7 * 60 + 10, 9 * 60 + 40],
  noon: [11 * 60 + 40, 13 * 60 + 20],
  afternoon: [14 * 60 + 30, 17 * 60 + 30],
  evening: [18 * 60, 21 * 60 + 30],
  night: [22 * 60, 23 * 60 + 40],
}

const slotChance: Record<Slot, number> = { morning: 0.72, noon: 0.55, afternoon: 0.4, evening: 0.93, night: 0.82 }
const slotLength: Record<Slot, [number, number]> = {
  morning: [2, 8],
  noon: [3, 12],
  afternoon: [2, 9],
  evening: [8, 42],
  night: [4, 24],
}

type Draft = { ts: number; speaker: Speaker; content: string }

const specialDays: Record<string, Array<[number, Speaker, string]>> = {
  '2025-03-08': [
    [21 * 60 + 14, 'me', '你好呀，我是那天读书会坐你旁边的那个'],
    [21 * 60 + 16, 'partner', '哈哈记得记得！你好～'],
    [21 * 60 + 17, 'me', '那本书你看完了吗'],
    [21 * 60 + 20, 'partner', '还没有，才看到一半，你呢'],
    [21 * 60 + 21, 'me', '我也是，下次读书会见'],
    [21 * 60 + 22, 'partner', '好呀，下次见'],
  ],
  '2025-05-20': [
    [20 * 60 + 2, 'me', '今天可以早点出来吗，想见你'],
    [20 * 60 + 5, 'partner', '好呀，在哪里'],
    [22 * 60 + 41, 'me', '我喜欢你，我们在一起吧'],
    [22 * 60 + 43, 'partner', '好呀 我也喜欢你'],
    [22 * 60 + 44, 'partner', '[动画表情]'],
    [22 * 60 + 45, 'me', '今天是我最开心的一天'],
  ],
  '2025-12-24': [[19 * 60, 'partner', '平安夜快乐！给你准备了一个小惊喜'], [19 * 60 + 2, 'me', '我也有惊喜给你哈哈']],
  '2026-02-14': [[9 * 60, 'me', '情人节快乐，爱你'], [9 * 60 + 3, 'partner', '情人节快乐！晚上一起吃饭吧']],
  '2026-03-17': [[23 * 60 + 50, 'me', '对不起，今天是我不好'], [23 * 60 + 58, 'partner', '我也有不对的地方，抱抱']],
  '2026-05-20': [[0, 'partner', '一周年快乐！'], [1, 'me', '一周年快乐，以后每一年都要一起过'], [2, 'partner', '爱你']],
}

/** Days we were together in person, so the chat goes quiet. */
const quietRanges: Array<[string, string]> = [
  ['2025-10-02', '2025-10-05'],
  ['2026-02-16', '2026-02-18'],
  ['2026-03-15', '2026-03-16'],
]

function isQuiet(date: string) {
  return quietRanges.some(([start, end]) => date >= start && date <= end)
}

function intensityFor(day: Date) {
  const sinceStart = (day.valueOf() - START.valueOf()) / 86_400_000
  const sinceTogether = (day.valueOf() - TOGETHER.valueOf()) / 86_400_000
  if (sinceTogether < 0) return 0.22 + (sinceStart / 73) * 0.55
  const weekend = day.getDay() === 0 || day.getDay() === 6 ? 0.78 : 1
  const honeymoon = sinceTogether < 120 ? 1.25 : 1
  const summerDip = day.getMonth() === 6 || day.getMonth() === 7 ? 0.85 : 1
  return weekend * honeymoon * summerDip * (0.85 + random() * 0.35)
}

function contentFor(slot: Slot, speaker: Speaker, early: boolean) {
  const roll = random()
  if (!early && roll < 0.1) return pick(media)
  if (!early && roll < 0.26) return pick(flavor[speaker])
  if (roll < 0.62) return pick(pools[slot].filter((text) => !early || !/爱你|想你|宝宝|抱抱/.test(text)))
  return pick(generic)
}

export function createDemoMessages(): ChatMessage[] {
  const drafts: Draft[] = []

  for (const day = new Date(START); day <= END; day.setDate(day.getDate() + 1)) {
    const date = toDateString(day)
    const base = new Date(day.getFullYear(), day.getMonth(), day.getDate()).valueOf()
    const special = specialDays[date]
    if (special) special.forEach(([minute, speaker, content]) => drafts.push({ ts: base + minute * 60_000, speaker, content }))
    if (date === '2025-03-08') continue

    const quiet = isQuiet(date)
    const intensity = quiet ? 0.12 : intensityFor(day)
    const early = day < TOGETHER

    ;(Object.keys(slotWindows) as Slot[]).forEach((slot) => {
      if (random() > slotChance[slot] * Math.min(1, intensity + 0.25)) return
      const [from, to] = slotWindows[slot]
      const [minLen, maxLen] = slotLength[slot]
      const length = Math.max(2, Math.round(between(minLen, maxLen) * intensity))
      let minute = between(from, to)
      let speaker: Speaker = slot === 'morning'
        ? (random() < 0.62 ? 'partner' : 'me')
        : slot === 'night' ? (random() < 0.6 ? 'me' : 'partner') : (random() < 0.5 ? 'me' : 'partner')

      for (let index = 0; index < length; index += 1) {
        const isLast = index === length - 1
        const content = slot === 'night' && isLast && !early ? pick(['晚安', '晚安晚安', '晚安，爱你', '晚安～明天见']) : contentFor(slot, speaker, early)
        drafts.push({ ts: base + minute * 60_000 + between(0, 59) * 1000, speaker, content })

        const switching = random() < 0.62
        const partnerSlow = speaker === 'me' ? 1.25 : 1
        if (switching) {
          speaker = speaker === 'me' ? 'partner' : 'me'
          minute += random() < 0.1 ? between(6, 45) : Math.round(random() * 3 * partnerSlow)
        } else {
          minute += random() < 0.8 ? 0 : 1
        }
      }
      // late-night tail: sometimes we keep talking past midnight
      if (slot === 'night' && !early && random() < 0.08) {
        const tailBase = base + (24 * 60 + between(5, 110)) * 60_000
        for (let index = 0; index < between(3, 9); index += 1) {
          speaker = speaker === 'me' ? 'partner' : 'me'
          drafts.push({ ts: tailBase + index * 70_000, speaker, content: pick(['睡不着', '再聊五分钟', '你也还没睡呀', '数羊中', '好吧好吧，真的睡了', '晚安']) })
        }
      }
    })
  }

  drafts.sort((a, b) => a.ts - b.ts)
  return drafts.map((draft, index) => {
    const stamp = new Date(draft.ts)
    return {
      id: `demo-${String(index).padStart(6, '0')}`,
      ts: draft.ts,
      date: toDateString(stamp),
      time: toTimeString(stamp),
      speaker: draft.speaker,
      content: draft.content,
      type: detectMessageType(draft.content),
    }
  })
}

let cache: ChatMessage[] | null = null

export function getDemoMessages() {
  cache ??= createDemoMessages()
  return cache
}
