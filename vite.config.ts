import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/**
 * No `npm run dev`, atende as funções de /api/<nome> (arquivo api/<nome>.js); na Vercel elas
 * rodam como funções do servidor.
 * Com o beta local, o Firebase Admin fala com o emulador.
 */
function localApi(useEmulators: boolean, env: Record<string, string>): Plugin {
  return {
    name: 'bae-local-api',
    configureServer(server) {
      if (useEmulators) {
        process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099'
        process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
        process.env.GCLOUD_PROJECT ??= 'demo-bae'
      }
      if (env.GOOGLE_BOOKS_KEY) process.env.GOOGLE_BOOKS_KEY ??= env.GOOGLE_BOOKS_KEY
      server.middlewares.use('/api', async (req, res, next) => {
        const name = req.url?.match(/^\/([a-z-]+)(\?|$)/)?.[1]
        if (!name) return next()
        try {
          const chunks: Buffer[] = []
          for await (const c of req) chunks.push(c as Buffer)
          const request = new Request(`http://localhost/api${req.url}`, {
            method: req.method,
            headers: req.headers as Record<string, string>,
            body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
          })
          const mod = (await server.ssrLoadModule(`/api/${name}.js`)) as Record<string, ((r: Request) => Promise<Response>) | undefined>
          const handler = mod[req.method ?? 'GET']
          const response = handler ? await handler(request) : new Response(null, { status: 405 })
          res.statusCode = response.status
          res.setHeader('Content-Type', response.headers.get('Content-Type') ?? 'application/json')
          res.end(await response.text())
        } catch (e) {
          console.error(e)
          res.statusCode = 500
          res.end(JSON.stringify({ error: 'Erro no servidor local.' }))
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), tailwindcss(), localApi(env.VITE_USE_EMULATORS === 'true', env)],
    server: { port: 5173, host: true },
  }
})
