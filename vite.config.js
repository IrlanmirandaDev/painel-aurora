import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        // Bibliotecas num arquivo à parte: mudam pouco, então ficam no cache do navegador entre versões do app.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/ },
            { name: 'bibliotecas', test: /node_modules[\\/]/ },
          ],
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    // Porta própria para não disputar a 5173 com outros projetos abertos ao mesmo tempo.
    port: 5180,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:3002' },
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
  },
})
