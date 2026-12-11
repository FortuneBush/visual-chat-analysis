import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { defaultArchivePlugin } from './server/defaultArchive'
import { wechatExtractorPlugin } from './server/wechatExtractor'

export default defineConfig({
  // The WeChat extractor only exists while `npm run dev` / `npm run preview` is running locally.
  plugins: [react(), wechatExtractorPlugin(), defaultArchivePlugin()],
  build: {
    // recharts alone is ~550 kB minified; it is split into its own cached chunk
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks: {
          charts: ['recharts'],
        },
      },
    },
  },
})
