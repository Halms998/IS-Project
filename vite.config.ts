
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      // All three entry pages are built: the voter demo UI, the interactive Paillier UI,
      // and the admin election/token management page.
      input: {
        main: 'index.html',
        ui: 'ui.html',
        admin: 'admin.html',
      },
    },
  },
})
