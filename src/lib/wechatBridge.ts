/** Client for the local WeChat extractor served by `server/wechatExtractor.ts`. */

export interface WeChatSession {
  username: string
  name: string
  remark: string
  nickname: string
  approxCount: number
  lastTime: number
}

export interface SessionListing {
  dir: string
  decryptedAt: string | null
  sessions: WeChatSession[]
}

export class BridgeUnavailableError extends Error {}

const DIR_KEY = 'vca.wechatDecryptedDir'

export function loadSavedDir() {
  try {
    return localStorage.getItem(DIR_KEY) ?? ''
  } catch {
    return ''
  }
}

export function saveDir(dir: string) {
  try {
    if (dir.trim()) localStorage.setItem(DIR_KEY, dir.trim())
    else localStorage.removeItem(DIR_KEY)
  } catch {
    // storage may be disabled; the folder just won't be remembered
  }
}

async function request(path: string, params: Record<string, string>) {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value))
  let response: Response
  try {
    response = await fetch(`/api/wechat${path}?${query}`)
  } catch {
    throw new BridgeUnavailableError('连接不到本机提取服务')
  }
  // A static host answers with index.html (or a plain 404) instead of JSON.
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new BridgeUnavailableError('本机提取服务未运行')
  }
  const body = await response.json() as { error?: string }
  if (!response.ok) throw new Error(body.error ?? `请求失败（${response.status}）`)
  return body
}

export async function fetchSessions(dir: string) {
  return await request('/sessions', { dir }) as SessionListing
}

/** Returns the raw JSON text so it can go through the regular importer. */
export async function fetchChat(dir: string, username: string) {
  const body = await request('/extract', { dir, username })
  return JSON.stringify(body)
}
