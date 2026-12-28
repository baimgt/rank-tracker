import { defineConfig } from 'vite'
import tailwind from '@tailwindcss/vite'
export default defineConfig({
  plugins: [tailwind()],
  build: {
    rollupOptions: {
      onwarn(w, warn) {
        if (w.code !== 'MODULE_LEVEL_DIRECTIVE') warn(w)
      },
      output: {
        manualChunks: {
          motion: ['gsap', 'framer-motion', 'howler'],
          framework: ['react', 'react-dom', 'react-router-dom'],
          socket: ['socket.io-client'],
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    fs: {
      allow: [
        '.',
        '../public',
        '../shared/src',
        '../backend/config',
        '../backend/src/services/statistics.service.ts',
        '../node_modules',
      ],
      deny: ['**/.env*', '**/backend/data/**', '**/.git/**'],
    },
    proxy: {
      '/api': { target: 'http://127.0.0.1:3001', changeOrigin: false },
      '/socket.io': { target: 'http://127.0.0.1:3001', ws: true },
    },
  },
})
