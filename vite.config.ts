import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const upstreamHeaders = { Accept: 'application/json', 'User-Agent': 'OnCourt/1.0' }

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api/search': {
        target: 'https://site.web.api.espn.com',
        changeOrigin: true,
        headers: upstreamHeaders,
        rewrite: (path) => path.replace(/^\/api\/search/, '/apis/common/v3/search'),
      },
      '/api/nba': {
        target: 'https://site.api.espn.com',
        changeOrigin: true,
        headers: upstreamHeaders,
        rewrite: (path) => path.replace(/^\/api\/nba/, '/apis/site/v2/sports/basketball/nba'),
      },
    },
  },
})
