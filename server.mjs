import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'

const port = Number(process.env.PORT || 4173)
const root = resolve('dist')
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
}

async function proxy(url, target, prefix, remotePrefix, response) {
  const upstream = `${target}${remotePrefix}${url.pathname.slice(prefix.length)}${url.search}`
  try {
    const result = await fetch(upstream, {
      headers: { Accept: 'application/json', 'User-Agent': 'OnCourt/1.0' },
      signal: AbortSignal.timeout(15000),
    })
    const body = Buffer.from(await result.arrayBuffer())
    response.writeHead(result.status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    })
    response.end(body)
  } catch {
    if (response.headersSent) {
      response.destroy()
      return
    }
    response.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
    response.end(JSON.stringify({ message: '暂时无法连接比赛数据服务，请稍后重试。' }))
  }
}

createServer(async (request, response) => {
  const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`)

  if (url.pathname === '/api/search') {
    return proxy(url, 'https://site.web.api.espn.com', '/api/search', '/apis/common/v3/search', response)
  }
  if (url.pathname.startsWith('/api/nba/')) {
    return proxy(url, 'https://site.api.espn.com', '/api/nba', '/apis/site/v2/sports/basketball/nba', response)
  }

  try {
    let filePath = resolve(root, `.${decodeURIComponent(url.pathname)}`)
    if (filePath !== root && !filePath.startsWith(`${root}${sep}`)) throw new Error('Invalid path')
    try {
      if ((await stat(filePath)).isDirectory()) filePath = resolve(filePath, 'index.html')
    } catch {
      filePath = resolve(root, 'index.html')
    }
    const body = await readFile(filePath)
    response.writeHead(200, { 'Content-Type': types[extname(filePath)] || 'application/octet-stream' })
    response.end(body)
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('请先运行 npm run build')
  }
}).listen(port, '0.0.0.0', () => {
  console.log(`On Court is running at http://localhost:${port}`)
})
