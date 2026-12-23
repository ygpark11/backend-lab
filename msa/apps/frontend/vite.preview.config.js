// 촬영 화면(view=longform*, shorts-v2) 로컬 비교용 서버 설정. 사이트 배포에는 쓰지 않는다.
//   npx vite build --outDir <임시 폴더> && npx vite preview --config vite.preview.config.js --outDir <임시 폴더>
// 운영 API를 읽기 전용으로 중계한다: GET·HEAD만 통과시키고, 운영이 거절하는 localhost Origin 헤더와 쿠키는 뗀다.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'read-only-api',
      configurePreviewServer(server) {
        server.middlewares.use('/api', (req, res, next) => {
          if (req.method === 'GET' || req.method === 'HEAD') return next()
          res.statusCode = 405
          res.end()
        })
      },
    },
  ],
  preview: {
    port: 4174,
    strictPort: true,
    host: '127.0.0.1',
    proxy: {
      '/api': {
        target: 'https://ps-signal.com',
        changeOrigin: true,
        configure: (proxy) => proxy.on('proxyReq', (req) => { req.removeHeader('origin'); req.removeHeader('cookie') }),
      },
    },
  },
})
