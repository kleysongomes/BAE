/**
 * Busca de capas de livros em fontes públicas:
 *  - Open Library (sem chave)
 *  - Google Books (opcional: precisa de chave de API gratuita do Google Cloud)
 *
 * Usado pelo script `npm run capas` (preenche o acervo) e pelo botão "Buscar capa"
 * no cadastro do livro. Só aceita automaticamente quando título E autor batem:
 * melhor ficar sem capa do que mostrar a capa de outro livro.
 */

export type CoverSource = 'openlibrary' | 'google'

export interface CoverCandidate {
  url: string
  source: CoverSource
  title: string
  authors: string[]
  publishers: string[]
  year?: number
  portuguese: boolean
  /** 0–1; null = não confere (título ou autor diferente) */
  score: number | null
}

const STOP = new Set([
  'o', 'a', 'os', 'as', 'um', 'uma', 'uns', 'umas', 'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'no', 'na', 'nos', 'nas',
  'para', 'por', 'com', 'ao', 'aos', 'the', 'of', 'and', 'to', 'in', 'el', 'la', 'los', 'las', 'del', 'y',
])

function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** "Grande Conflito, O" → "O Grande Conflito" */
function unInvert(title: string): string {
  const m = title.match(/^(.*),\s*(o|a|os|as|um|uma)$/i)
  return m ? `${m[2]} ${m[1]}` : title
}

const tokens = (s: string) => norm(s).split(' ').filter((t) => t && !STOP.has(t))

/** Chave estável de um livro (título + autor), usada no arquivo de capas. */
export function coverKey(title: string, author: string): string {
  return `${tokens(unInvert(title)).join(' ')}|${tokens(author).join(' ')}`
}

/** Editora adventista brasileira ou Ellen G. White: confirma o livro quando o acervo não tem o autor. */
function isAdventist(authors: string[], publishers: string[]): boolean {
  const a = norm(authors.join(' '))
  const p = norm(publishers.join(' '))
  const words = new Set(a.split(' '))
  return (words.has('white') && words.has('ellen')) || /casa publicadora|(^| )cpb( |$)/.test(p)
}

/** Quanto um resultado confere com o livro procurado (null = não é o mesmo livro). */
export function matchScore(title: string, author: string, candTitle: string, candAuthors: string[], candPublishers: string[] = []): number | null {
  const qt = [...new Set(tokens(unInvert(title)))]
  // Ignora subtítulo do resultado ("Caminho a Cristo: edição especial")
  const ct = [...new Set(tokens(candTitle.split(/[:–—(]/)[0]))]
  if (!qt.length || !ct.length) return null
  const ctSet = new Set(ct)
  const hits = qt.filter((t) => ctSet.has(t)).length
  const coverage = hits / qt.length
  const precision = hits / ct.length
  if (coverage < 1 && !(coverage >= 0.75 && qt.length >= 4)) return null
  if (precision < 0.6) return null

  const qa = tokens(author).filter((t) => t.length > 2)
  const ca = new Set(candAuthors.flatMap((a) => tokens(a)))
  let authorOk = false
  if (qa.length) {
    if (ca.size) {
      authorOk = qa.some((t) => ca.has(t))
      if (!authorOk) return null
    } else if (precision < 1 || coverage < 1 || !isAdventist([], candPublishers)) {
      return null // sem autor no resultado: só aceita título idêntico da editora adventista (CPB)
    }
  } else if (precision < 1 || coverage < 1 || !isAdventist(candAuthors, candPublishers)) {
    // sem autor no acervo: só aceita título idêntico de editora adventista (CPB) ou de Ellen G. White
    return null
  }
  return Math.round((coverage * 0.5 + precision * 0.3 + (authorOk ? 0.2 : 0)) * 100) / 100
}

interface Opts {
  googleKey?: string
  signal?: AbortSignal
}

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const r = await fetch(url, { signal, headers: { Accept: 'application/json' } })
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status })
  return r.json()
}

interface OLDoc {
  title?: string
  author_name?: string[]
  publisher?: string[]
  cover_i?: number
  language?: string[]
  first_publish_year?: number
}

async function openLibrary(title: string, author: string, opts: Opts): Promise<CoverCandidate[]> {
  const t = unInvert(title)
  const fields = 'title,author_name,publisher,cover_i,language,first_publish_year'
  const run = async (withAuthor: boolean) => {
    const q = new URLSearchParams({ title: t, fields, limit: '15' })
    if (withAuthor && author) q.set('author', author)
    const data = (await getJson(`https://openlibrary.org/search.json?${q}`, opts.signal)) as { docs?: OLDoc[] }
    return data.docs ?? []
  }
  let docs = await run(true)
  if (!docs.length && author) docs = await run(false)
  return docs
    .filter((d) => d.cover_i && d.title)
    .map((d) => ({
      url: `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg?default=false`,
      source: 'openlibrary' as const,
      title: d.title!,
      authors: d.author_name ?? [],
      publishers: d.publisher ?? [],
      year: d.first_publish_year,
      portuguese: !!d.language?.includes('por'),
      score: matchScore(title, author, d.title!, d.author_name ?? [], d.publisher ?? []),
    }))
}

interface GBItem {
  volumeInfo?: { title?: string; authors?: string[]; publisher?: string; language?: string; publishedDate?: string; imageLinks?: { thumbnail?: string; smallThumbnail?: string } }
}

async function googleBooks(title: string, author: string, opts: Opts): Promise<CoverCandidate[]> {
  if (!opts.googleKey) return []
  const t = unInvert(title)
  const q = `intitle:${t}${author ? ` inauthor:${author}` : ''}`
  const params = new URLSearchParams({ q, maxResults: '15', printType: 'books', key: opts.googleKey })
  const data = (await getJson(`https://www.googleapis.com/books/v1/volumes?${params}`, opts.signal)) as { items?: GBItem[] }
  return (data.items ?? [])
    .map((i) => i.volumeInfo)
    .filter((v): v is NonNullable<GBItem['volumeInfo']> => !!v?.title && !!(v.imageLinks?.thumbnail || v.imageLinks?.smallThumbnail))
    .map((v) => ({
      url: (v.imageLinks!.thumbnail || v.imageLinks!.smallThumbnail)!.replace(/^http:/, 'https:').replace('&edge=curl', '') + '&fife=w400-h600', // versão maior (o padrão tem 128px)
      source: 'google' as const,
      title: v.title!,
      authors: v.authors ?? [],
      publishers: v.publisher ? [v.publisher] : [],
      year: v.publishedDate ? Number(v.publishedDate.slice(0, 4)) || undefined : undefined,
      portuguese: v.language === 'pt' || v.language === 'pt-BR',
      score: matchScore(title, author, v.title!, v.authors ?? [], v.publisher ? [v.publisher] : []),
    }))
}

/** Todos os candidatos, os que conferem primeiro (edições em português na frente). */
export async function searchCovers(title: string, author: string, opts: Opts = {}): Promise<CoverCandidate[]> {
  const settled = await Promise.allSettled([googleBooks(title, author, opts), openLibrary(title, author, opts)])
  const all = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  if (!all.length) {
    const err = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected')
    if (err) throw err.reason
  }
  const seen = new Set<string>()
  const rank = (c: CoverCandidate) => (c.score ?? -1) + (c.portuguese ? 0.15 : 0) + (c.source === 'google' ? 0.02 : 0)
  return all
    .sort((a, b) => rank(b) - rank(a))
    .filter((c) => (seen.has(c.url) ? false : (seen.add(c.url), true)))
}

/** Melhor candidato que confere com o livro, ou null. */
export function bestCover(cands: CoverCandidate[]): CoverCandidate | null {
  return cands.find((c) => c.score !== null) ?? null
}
