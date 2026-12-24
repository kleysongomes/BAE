/**
 * Consulta ao Google Books feita pelo servidor, para a chave não ir para o navegador.
 * GET /api/google-books?q=...&maxResults=...&printType=books&langRestrict=pt&filter=free-ebooks
 * A chave fica na variável GOOGLE_BOOKS_KEY da Vercel (sem prefixo público).
 * No beta local, o Vite chama este mesmo GET (chave em .env.development.local).
 */

const ALLOWED = ['q', 'maxResults', 'printType', 'langRestrict', 'filter']

export async function GET(request) {
  const key = process.env.GOOGLE_BOOKS_KEY
  if (!key) return Response.json({ error: 'Chave do Google Books não configurada no servidor (GOOGLE_BOOKS_KEY).' }, { status: 503 })

  const url = new URL(request.url)
  const q = url.searchParams.get('q') ?? ''
  if (!q.trim() || q.length > 300) return Response.json({ error: 'Busca inválida.' }, { status: 400 })

  const params = new URLSearchParams()
  for (const name of ALLOWED) {
    const v = url.searchParams.get(name)
    if (v) params.set(name, v)
  }
  params.set('maxResults', String(Math.min(Number(params.get('maxResults')) || 15, 40)))
  // Só o filtro de livros grátis (página "Livros grátis") é aceito
  if (params.has('filter') && params.get('filter') !== 'free-ebooks') params.delete('filter')
  params.set('key', key)

  try {
    const r = await fetch(`https://www.googleapis.com/books/v1/volumes?${params}`, { headers: { Accept: 'application/json' } })
    const body = await r.text()
    return new Response(body, {
      status: r.status,
      // Mesma busca repetida (ex.: abrir o cadastro de novo) vem do cache por 1 dia
      headers: { 'Content-Type': 'application/json', 'Cache-Control': r.ok ? 'public, s-maxage=86400, max-age=3600' : 'no-store' },
    })
  } catch {
    return Response.json({ error: 'Não foi possível falar com o Google Books.' }, { status: 502 })
  }
}
