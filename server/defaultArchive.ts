/**
 * Serves `local/default-archive.json` — the chat this machine opens with — at
 * `/api/default-archive`. The file is written by `npm run set-default`, is ignored by git
 * and is never part of a build, so the chat stays on this computer.
 */
import { createReadStream, existsSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'

const archivePath = resolve(process.cwd(), 'local', 'default-archive.json')

function isSameOrigin(req: IncomingMessage) {
  const origin = req.headers.origin
  if (!origin) return true
  try {
    return new URL(origin).host === req.headers.host
  } catch {
    return false
  }
}

function handle(req: IncomingMessage, res: ServerResponse) {
  // other websites must not be able to read the chat through the visitor's browser
  if (!isSameOrigin(req) || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
    res.statusCode = 403
    res.end()
    return
  }
  if (req.method !== 'GET' || !existsSync(archivePath)) {
    // "nothing set" is the normal case, so answer quietly instead of logging a 404 in the console
    res.statusCode = 204
    res.end()
    return
  }
  res.statusCode = 200
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  createReadStream(archivePath).pipe(res)
}

export function defaultArchivePlugin(): Plugin {
  return {
    name: 'local-default-archive',
    configureServer(server) {
      server.middlewares.use('/api/default-archive', handle)
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/default-archive', handle)
    },
  }
}
