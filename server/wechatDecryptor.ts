/**
 * Decrypts the live WeChat 4.x databases in place (`<wx>/db_storage/...`) using
 * per-database keys the user supplies once, writing plain SQLite copies into a
 * local cache that mirrors JunHaiChatExport's `decrypted/` layout — so the
 * existing extractor can read them and the analysis always reflects current data.
 *
 * Each database file is SQLCipher-like: 4096-byte pages, AES-256-CBC per page
 * with the IV stored in the page's 80-byte reserve. The key is looked up by the
 * file's own 16-byte salt (its first 16 bytes). Everything stays on this machine.
 */
import { createDecipheriv } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const PAGE_SIZE = 4096
const RESERVE = 80 // 16-byte IV + 64-byte HMAC
const IV_OFFSET = PAGE_SIZE - RESERVE
const SQLITE_HEADER = Buffer.from('SQLite format 3\0', 'latin1')

const APP_DIR = join(homedir(), '.visual-chat-analysis')
const KEY_STORE = join(APP_DIR, 'wechat-keys.json')
const CACHE_DIR = join(APP_DIR, 'decrypted')

/* --------------------------------- keys ---------------------------------- */

export type KeyMap = Record<string, string>

export function loadKeyMap(): KeyMap {
  try {
    const parsed = JSON.parse(readFileSync(KEY_STORE, 'utf8')) as unknown
    if (parsed && typeof parsed === 'object') {
      const map: KeyMap = {}
      for (const [salt, key] of Object.entries(parsed as Record<string, unknown>)) {
        if (/^[0-9a-f]{32}$/i.test(salt) && typeof key === 'string' && /^[0-9a-f]{64}$/i.test(key)) {
          map[salt.toLowerCase()] = key.toLowerCase()
        }
      }
      return map
    }
  } catch {
    // no store yet or unreadable
  }
  return {}
}

/**
 * Parses a pasted key dump into (salt → key) pairs. Accepts the common layouts:
 * "salt <32hex>" / "key <64hex>" on separate lines, or a 32-hex and 64-hex token
 * on one line, in any order. A 32-hex token is a salt; the next 64-hex token is its key.
 */
export function parseKeyDump(text: string): KeyMap {
  const map: KeyMap = {}
  const tokens = text.toLowerCase().match(/[0-9a-f]{32,64}/g) ?? []
  let pendingSalt: string | null = null
  for (const token of tokens) {
    if (token.length === 32) {
      pendingSalt = token
    } else if (token.length === 64 && pendingSalt) {
      map[pendingSalt] = token
      pendingSalt = null
    }
  }
  return map
}

/** Merges new pairs into the stored key map; returns the merged map. */
export function saveKeys(text: string): { added: number; total: number } {
  const incoming = parseKeyDump(text)
  const merged = { ...loadKeyMap(), ...incoming }
  mkdirSync(APP_DIR, { recursive: true })
  writeFileSync(KEY_STORE, JSON.stringify(merged, null, 2), { mode: 0o600 })
  return { added: Object.keys(incoming).length, total: Object.keys(merged).length }
}

export function hasKeys() {
  return Object.keys(loadKeyMap()).length > 0
}

/* ----------------------------- locate db_storage ------------------------- */

function readJsonSafe(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

function fromJunHaiMarker(): string | null {
  // JunHaiChatExport records the live db_storage path it decrypted from.
  for (const root of ['D:/Program Files/JunHaiChatExport', 'C:/Program Files/JunHaiChatExport']) {
    const marker = readJsonSafe(join(root, 'dist', 'decrypted', '.cache', 'decrypt.json')) as { db_root?: string } | null
    if (marker?.db_root && existsSync(marker.db_root)) return marker.db_root
  }
  return null
}

function searchForDbStorage(): string | null {
  // WeChat 4.x stores chats under <some root>/xwechat_files/<wxid>/db_storage.
  const roots = [
    process.env.USERPROFILE && join(process.env.USERPROFILE, 'Documents', 'xwechat_files'),
    'D:/Program Files/wx_files/xwechat_files',
    'C:/wx_files/xwechat_files',
  ].filter((value): value is string => Boolean(value) && existsSync(value as string))
  for (const root of roots) {
    for (const entry of readdirSync(root)) {
      const candidate = join(root, entry, 'db_storage')
      if (existsSync(join(candidate, 'message'))) return candidate
    }
  }
  return null
}

function isDbStorage(dir: string) {
  return existsSync(join(dir, 'message')) && (existsSync(join(dir, 'contact')) || existsSync(join(dir, 'session')))
}

/** Finds the live WeChat db_storage directory, or null. */
export function resolveDbStorage(input?: string): string | null {
  const explicit = input?.trim() || process.env.WECHAT_DB_STORAGE
  if (explicit) {
    const dir = resolve(explicit)
    return isDbStorage(dir) ? dir : null
  }
  return fromJunHaiMarker() ?? searchForDbStorage()
}

/* -------------------------------- decrypt -------------------------------- */

/** Decrypts one SQLCipher-style database file to a standalone SQLite buffer, or null if no key matches its salt. */
export function decryptDatabase(encrypted: Buffer, keyMap: KeyMap): Buffer | null {
  if (encrypted.length < PAGE_SIZE) return null
  const saltHex = encrypted.subarray(0, 16).toString('hex')
  const keyHex = keyMap[saltHex]
  if (!keyHex) return null
  const key = Buffer.from(keyHex, 'hex')

  const pages = Math.floor(encrypted.length / PAGE_SIZE)
  const out = Buffer.alloc(pages * PAGE_SIZE)
  for (let p = 0; p < pages; p++) {
    const base = p * PAGE_SIZE
    const page = encrypted.subarray(base, base + PAGE_SIZE)
    const ctStart = p === 0 ? 16 : 0
    const ct = page.subarray(ctStart, IV_OFFSET)
    const iv = page.subarray(IV_OFFSET, IV_OFFSET + 16)
    let plain: Buffer
    try {
      const decipher = createDecipheriv('aes-256-cbc', key, iv)
      decipher.setAutoPadding(false)
      plain = Buffer.concat([decipher.update(ct), decipher.final()])
    } catch {
      return p === 0 ? null : out.subarray(0, base) // stop at a torn/invalid trailing page
    }
    if (p === 0) {
      SQLITE_HEADER.copy(out, 0)
      plain.copy(out, 16)
      // Verify the key: a correct page-1 plaintext starts with the SQLite header fields.
      if (out[16] !== 0x10 || out[17] !== 0x00) return null
    } else {
      plain.copy(out, base)
    }
    // keep the page's reserve bytes (IV + HMAC) so page size and layout stay valid
    page.subarray(IV_OFFSET, PAGE_SIZE).copy(out, base + IV_OFFSET)
  }
  // Normalize the header the way standalone-export tools do: rollback journal + 80-byte reserve.
  out[18] = 0x01
  out[19] = 0x01
  out[20] = RESERVE
  return out
}

/* ------------------------------ decrypt cache ---------------------------- */

type Manifest = Record<string, { mtimeMs: number; size: number }>

function dbFilesToDecrypt(dbStorage: string): string[] {
  const files: string[] = []
  for (const rel of ['contact/contact.db', 'session/session.db']) {
    if (existsSync(join(dbStorage, rel))) files.push(rel)
  }
  const messageDir = join(dbStorage, 'message')
  if (existsSync(messageDir)) {
    for (const name of readdirSync(messageDir).filter((n) => /^message_\d+\.db$/.test(n))) {
      files.push(`message/${name}`)
    }
  }
  return files
}

export interface DecryptStatus {
  dir: string
  decrypted: number
  reused: number
  missingKey: string[]
  failed: string[]
  decryptedAt: string
}

/**
 * Decrypts the chat databases from `dbStorage` into the local cache, skipping files
 * whose source is unchanged since last run. Returns the cache dir (a decrypted layout).
 */
export function ensureDecryptedDir(dbStorage: string, keyMap: KeyMap): DecryptStatus {
  mkdirSync(CACHE_DIR, { recursive: true })
  const manifestPath = join(CACHE_DIR, '.manifest.json')
  const manifest = (readJsonSafe(manifestPath) as Manifest | null) ?? {}
  const status: DecryptStatus = { dir: CACHE_DIR, decrypted: 0, reused: 0, missingKey: [], failed: [], decryptedAt: new Date().toISOString() }

  for (const rel of dbFilesToDecrypt(dbStorage)) {
    const src = join(dbStorage, rel)
    const dst = join(CACHE_DIR, rel)
    let stat: ReturnType<typeof statSync>
    try {
      stat = statSync(src)
    } catch {
      continue
    }
    const prev = manifest[rel]
    if (prev && existsSync(dst) && prev.mtimeMs === stat.mtimeMs && prev.size === stat.size) {
      status.reused += 1
      continue
    }
    let plain: Buffer | null
    try {
      plain = decryptDatabase(readFileSync(src), keyMap)
    } catch {
      status.failed.push(rel)
      continue
    }
    if (!plain) {
      status.missingKey.push(rel)
      continue
    }
    mkdirSync(dirname(dst), { recursive: true })
    writeFileSync(dst, plain)
    manifest[rel] = { mtimeMs: stat.mtimeMs, size: stat.size }
    status.decrypted += 1
  }

  writeFileSync(manifestPath, JSON.stringify(manifest))
  return status
}
