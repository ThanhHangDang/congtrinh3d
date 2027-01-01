import { defineConfig } from 'vite'
// base './' de dat web o thu muc con nao cung chay
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 900 } })
