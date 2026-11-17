import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'node:path'

export default defineConfig({
  plugins: [
    vue(),
    {
      name: 'print-local-routes',
      configureServer(server) {
        server.httpServer?.once('listening', () => {
          const address = server.httpServer.address()
          const port = typeof address === 'object' && address ? address.port : 5173
          setTimeout(() => {
            console.log(`\n  Editable app: http://127.0.0.1:${port}/`)
            console.log(`  Readonly app: http://127.0.0.1:${port}/#/readonly\n`)
          }, 100)
        })
      }
    }
  ],
  clearScreen: false,
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:3000',
      '/uploads': 'http://127.0.0.1:3000'
    }
  },
  preview: {
    host: '127.0.0.1',
    port: 4173
  },
  build: {
    rollupOptions: {
      input: {
        app: resolve(__dirname, 'index.html'),
        diagnosticVite: resolve(__dirname, 'diagnostic-vite.html'),
        diagnosticVue: resolve(__dirname, 'diagnostic-vue.html'),
        diagnosticRouter: resolve(__dirname, 'diagnostic-router.html'),
        diagnosticRouterHash: resolve(__dirname, 'diagnostic-router-hash.html'),
        diagnosticRouterMemory: resolve(__dirname, 'diagnostic-router-memory.html')
      }
    }
  }
})
