import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  // The page ships every saved model output and decision in data/ (about
  // 120 kB gzipped in all), so one chunk over the default 500 kB is expected.
  build: { chunkSizeWarningLimit: 800 },
  test: {
    include: ['tests/**/*.test.ts'],
  },
})
