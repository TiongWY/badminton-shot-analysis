import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const pagesBase = process.env.GITHUB_PAGES === 'true' ? '/badminton-shot-analysis/' : '/'

export default defineConfig({
  base: pagesBase,
  plugins: [react()],
  worker: {
    format: 'es',
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
})
