/**
 * Busca de capas de livros em fontes públicas:
 *  - Open Library (sem chave)
 *  - Google Books (pela função /api/google-books; chave GOOGLE_BOOKS_KEY só no servidor)
 *
 * Usado pelos botões "Buscar capa" e "Buscar sinopse no Google" do cadastro do livro
 * e pelas buscas de capas e sinopses em lote (Configurações). Com ISBN, procura por ele primeiro. Só aceita automaticamente quando título E autor batem:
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
  signal?: AbortSignal
  /** Quando o livro tem ISBN, procura por ele primeiro (bem mais certeiro que título + autor). */
  isbn?: string
  /**
   * Economiza a cota do Google (1.000 consultas/dia): procura primeiro no Open Library (grátis)
   * e só consulta o Google se lá não houver capa que confira. Usado na busca em lote.
   */
  saveQuota?: boolean
}

/** ISBN só com dígitos (10 ou 13), ou '' se não for um ISBN. */
export function cleanIsbn(raw?: string): string {
  const d = (raw ?? '').replace(/[^0-9Xx]/g, '').toUpperCase()
  return /^(\d{13}|\d{9}[\dX])$/.test(d) ? d : ''
}

/**
 * Resultado achado pelo ISBN: aceita se o título tiver ao menos uma palavra em comum
 * (protege contra ISBN digitado errado no cadastro).
 */
function isbnScore(title: string, author: string, candTitle: string, candAuthors: string[], candPublishers: string[]): number | null {
  const strict = matchScore(title, author, candTitle, candAuthors, candPublishers)
  if (strict !== null) return Math.max(strict, 0.95)
  const ct = new Set(tokens(candTitle))
  return tokens(unInvert(title)).some((t) => t.length > 2 && ct.has(t)) ? 0.9 : null
}

/** Google Books via função do servidor (/api/google-books): a chave nunca vai para o navegador. */
async function googleVolumes(params: URLSearchParams, signal?: AbortSignal): Promise<unknown> {
  return getJson(`/api/google-books?${params}`, signal)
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
  const isbn = cleanIsbn(opts.isbn)
  let byIsbn = false
  let docs: OLDoc[] = []
  if (isbn) {
    const q = new URLSearchParams({ isbn, fields, limit: '5' })
    docs = ((await getJson(`https://openlibrary.org/search.json?${q}`, opts.signal)) as { docs?: OLDoc[] }).docs ?? []
    byIsbn = docs.some((d) => d.cover_i)
  }
  if (!byIsbn) {
    docs = await run(true)
    if (!docs.length && author) docs = await run(false)
  }
  const score = byIsbn ? isbnScore : matchScore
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
      score: score(title, author, d.title!, d.author_name ?? [], d.publisher ?? []),
    }))
}

interface GBItem {
  volumeInfo?: { title?: string; authors?: string[]; publisher?: string; language?: string; publishedDate?: string; imageLinks?: { thumbnail?: string; smallThumbnail?: string } }
}

async function googleBooks(title: string, author: string, opts: Opts): Promise<CoverCandidate[]> {
  const t = unInvert(title)
  const fetchItems = async (q: string) => {
    const params = new URLSearchParams({ q, maxResults: '15', printType: 'books' })
    const data = (await googleVolumes(params, opts.signal)) as { items?: GBItem[] }
    return (data.items ?? [])
      .map((i) => i.volumeInfo)
      .filter((v): v is NonNullable<GBItem['volumeInfo']> => !!v?.title && !!(v.imageLinks?.thumbnail || v.imageLinks?.smallThumbnail))
  }
  const isbn = cleanIsbn(opts.isbn)
  let items = isbn ? await fetchItems(`isbn:${isbn}`) : []
  const byIsbn = items.length > 0
  if (!byIsbn) items = await fetchItems(`intitle:${t}${author ? ` inauthor:${author}` : ''}`)
  const score = byIsbn ? isbnScore : matchScore
  return items
    .map((v) => ({
      url: (v.imageLinks!.thumbnail || v.imageLinks!.smallThumbnail)!.replace(/^http:/, 'https:').replace('&edge=curl', '') + '&fife=w400-h600', // versão maior (o padrão tem 128px)
      source: 'google' as const,
      title: v.title!,
      authors: v.authors ?? [],
      publishers: v.publisher ? [v.publisher] : [],
      year: v.publishedDate ? Number(v.publishedDate.slice(0, 4)) || undefined : undefined,
      portuguese: v.language === 'pt' || v.language === 'pt-BR',
      score: score(title, author, v.title!, v.authors ?? [], v.publisher ? [v.publisher] : []),
    }))
}

/** Todos os candidatos, os que conferem primeiro (edições em português na frente). */
export async function searchCovers(title: string, author: string, opts: Opts = {}): Promise<CoverCandidate[]> {
  let settled: PromiseSettledResult<CoverCandidate[]>[]
  if (opts.saveQuota) {
    const ol = await openLibrary(title, author, opts).then(
      (value) => ({ status: 'fulfilled' as const, value }),
      (reason: unknown) => ({ status: 'rejected' as const, reason }),
    )
    const olOk = ol.status === 'fulfilled' && ol.value.some((c) => c.score !== null)
    settled = olOk ? [ol] : [ol, ...(await Promise.allSettled([googleBooks(title, author, opts)]))]
  } else {
    settled = await Promise.allSettled([googleBooks(title, author, opts), openLibrary(title, author, opts)])
  }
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

/* ───────────────────────────── Sinopses (Google Books) ───────────────────────────── */

export interface SynopsisResult {
  text: string
  /** Título e autor do resultado do Google, para conferência. */
  title: string
  authors: string[]
}

interface GBDescItem {
  volumeInfo?: { title?: string; authors?: string[]; publisher?: string; language?: string; description?: string }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

/** A descrição do Google às vezes vem com HTML simples (<p>, <br>, <b>) e entidades. */
export function cleanSynopsis(raw: string): string {
  return raw
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*p\s*>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) =>
      e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e.toLowerCase()] ?? m))
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 2500)
}

/** O idioma informado pelo Google às vezes está errado (livro em português marcado "en"): olha o texto. */
export function looksPortuguese(text: string): boolean {
  const w = ` ${text.toLowerCase().replace(/[^a-zà-ú]+/g, ' ')} `
  const count = (list: string[]) => list.reduce((n, x) => n + (w.split(` ${x} `).length - 1), 0)
  const pt = count(['de', 'que', 'não', 'uma', 'com', 'para', 'os', 'das', 'dos', 'como', 'mais', 'sua', 'seu', 'você', 'é', 'ao', 'pela', 'pelo'])
  const en = count(['the', 'and', 'of', 'to', 'is', 'that', 'with', 'for', 'this', 'you', 'his', 'her', 'are', 'was'])
  const es = count(['el', 'los', 'las', 'del', 'por', 'una', 'sus', 'pero', 'también', 'está'])
  return pt >= 3 && pt > en * 1.5 && pt > es
}

/**
 * Sinopse do livro no Google Books, só de um resultado que confere (título e autor, mesmas regras
 * das capas) e em português. Consulta pelo servidor (/api/google-books), com a chave do projeto.
 * Erro 429 (cota esgotada) é repassado para quem chamou parar a busca em lote.
 */
export async function searchSynopsis(title: string, author: string, opts: Opts = {}): Promise<SynopsisResult | null> {
  const t = unInvert(title)
  const fetchHits = async (q: string, byIsbn: boolean) => {
    const params = new URLSearchParams({ q, maxResults: byIsbn ? '10' : '20', printType: 'books' })
    if (!byIsbn) params.set('langRestrict', 'pt')
    const data = (await googleVolumes(params, opts.signal)) as { items?: GBDescItem[] }
    const score = byIsbn ? isbnScore : matchScore
    return (data.items ?? [])
      .map((i) => i.volumeInfo)
      .filter((v): v is NonNullable<GBDescItem['volumeInfo']> => !!v?.title && !!v.description && looksPortuguese(cleanSynopsis(v.description)))
      .map((v) => ({ v, score: score(title, author, v.title!, v.authors ?? [], v.publisher ? [v.publisher] : []) }))
      .filter((c): c is { v: typeof c.v; score: number } => c.score !== null)
  }
  const isbn = cleanIsbn(opts.isbn)
  let hits = isbn ? await fetchHits(`isbn:${isbn}`, true) : []
  if (!hits.length) hits = await fetchHits(`intitle:${t}${author ? ` inauthor:${author}` : ''}`, false)
  // No máximo 2 consultas por livro (cota): com ISBN, a tentativa só pelo título fica de fora
  if (!hits.length && author && !isbn) hits = await fetchHits(`intitle:${t}`, false)
  if (!hits.length) return null
  // Melhor conferência; empate → descrição mais completa
  hits.sort((a, b) => b.score - a.score || (b.v.description!.length - a.v.description!.length))
  const best = hits[0].v
  const text = cleanSynopsis(best.description!)
  return text.length >= 40 ? { text, title: best.title!, authors: best.authors ?? [] } : null
}

/** Mensagem amigável para os erros do Google Books. */
export function googleErrorMessage(e: unknown): string {
  const status = (e as { status?: number })?.status
  if (status === 503) return 'A chave do Google Books não está configurada no servidor (variável GOOGLE_BOOKS_KEY na Vercel).'
  if (status === 429) return 'A cota gratuita do Google para hoje acabou. Tente de novo amanhã.'
  if (status === 403) return 'O Google recusou a chave (403). Confira as restrições da chave no Google Cloud: o site precisa estar liberado e a Books API marcada.'
  return 'Não foi possível buscar agora. Verifique a internet e tente de novo.'
}
