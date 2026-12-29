import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Three.js is one big module, loaded on its own after the page is up.
  build: { chunkSizeWarningLimit: 1500 },
})
