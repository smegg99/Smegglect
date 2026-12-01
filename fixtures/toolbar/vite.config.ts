// fixtures/toolbar/vite.config.ts
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import smegglect from 'smegglect/vite'

export default defineConfig({
  cacheDir: '.vite',
  plugins: [vue(), smegglect({ project: { id: 'tuner' }, bridgeRoot: '.', bridge: true, client: '/development.ts', mount: { open: true } })],
  server: {
    host: '127.0.0.1', port: 5283, strictPort: true,
    watch: { ignored: (path: string) => path.startsWith(process.cwd() + '/.run-') },
  },
})
