import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { authorizedWatcher } from './src/watcher/authorizedWatcher'

export default defineConfig({
  plugins: [react(), authorizedWatcher({ agentes: process.env.AGENT_OFFICE_AGENTES !== '0' })],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  server: { host: '127.0.0.1', port: 4300, strictPort: true },
  preview: { host: '127.0.0.1', strictPort: true },
})
