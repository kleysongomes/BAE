/**
 * Livros em PDF para ler e baixar:
 *  - Internet Archive (archive.org): gratuito, sem chave e sem cota; só itens com PDF e de acesso livre
 *    (fora as coleções de empréstimo controlado).
 *  - Google Livros, filtro "free-ebooks" (pela função /api/google-books): usa a cota diária da chave,
 *    por isso só busca quando a pessoa pede.
 * Um filtro de conteúdo (sempre ligado) tira da lista assuntos impróprios para a biblioteca.
 */

export interface FreeBook {
  source: 'archive' | 'google'
  id: string
  title: string
  author: string
  year: string
  cover: string
  /** Página do livro no site de origem. */
  pageUrl: string
  /** Link direto de download, quando já se sabe (Google). No Archive, ver archiveDetails. */
  pdfUrl?: string
  epubUrl?: string
  description?: string
  subjects?: string[]
  language?: string
  publisher?: string
  pages?: number
}

export const ARCHIVE_PAGE_SIZE = 24

/** Sugestões de busca mostradas na página. */
export const SUGGESTIONS = ['Ellen G. White', 'Bíblia', 'Devocional', 'Saúde', 'Família', 'Machado de Assis']

/** Assuntos que nunca aparecem (vale para busca, temas e Google). */
const BLOCKED_SUBJECTS = ['erotic', 'erótic', 'erotis', 'sexo', 'sexual', 'porn', 'adult content', 'conteúdo adulto', 'nsfw', 'hentai', 'nudez', 'nude', 'ocultismo', 'occult', 'satan', 'bruxaria', 'magia negra']
/** No título, só palavras inequívocas (evita esconder "O tesouro oculto" ou "Educação de adultos"). */
const BLOCKED_TITLE = ['porn', 'erótic', 'erotic', 'hentai', 'nsfw', 'xxx', 'sexo explícito']
const BLOCK_QUERY = '-subject:(erotica OR erótico OR erotismo OR sexo OR sexualidade OR porn OR pornografia OR nsfw OR hentai OR ocultismo OR occult)'

export function isAllowed(b: Pick<FreeBook, 'title' | 'subjects'>): boolean {
  const subjects = (b.subjects ?? []).join(' | ').toLowerCase()
  const title = b.title.toLowerCase()
  return !BLOCKED_SUBJECTS.some((w) => subjects.includes(w)) && !BLOCKED_TITLE.some((w) => title.includes(w))
}

function clean(q: string): string {
  return q.replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
}

const first = (v: unknown): string => (Array.isArray(v) ? String(v[0] ?? '') : v == null ? '' : String(v))
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : v == null || v === '' ? [] : String(v).split(/;\s*/))

/** Texto puro a partir do HTML que alguns itens do Archive usam na descrição. */
export function htmlToText(html: string): string {
  const withBreaks = html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h\d)>/gi, '\n')
  const text = new DOMParser().parseFromString(withBreaks, 'text/html').body.textContent ?? ''
  return text.replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*\n+/g, '\n\n').trim()
}

interface Cached {
  books: FreeBook[]
  total: number
  page: number
}
/** Resultados já buscados nesta visita: voltar de um livro para a lista não busca de novo. */
const cache = new Map<string, Cached>()
export const searchKey = (q: string, portuguese: boolean) => `${clean(q).toLowerCase()}|${portuguese ? 'pt' : 'all'}`
export const cachedSearch = (key: string) => cache.get(key)
export const saveSearch = (key: string, value: Cached) => cache.set(key, value)

export async function searchArchive(q: string, opts: { portuguese: boolean; page?: number; signal?: AbortSignal }) {
  const terms = clean(q)
  if (!terms) return { books: [] as FreeBook[], total: 0 }
  const filters = [
    'mediatype:texts',
    'format:PDF',
    '-collection:inlibrary',
    '-collection:printdisabled',
    '-access-restricted-item:true',
    BLOCK_QUERY,
    ...(opts.portuguese ? ['language:(por OR portuguese OR Português)'] : []),
  ]
  const params = new URLSearchParams({
    q: [`(${terms})`, ...filters].join(' AND '),
    rows: String(ARCHIVE_PAGE_SIZE),
    page: String(opts.page ?? 1),
    output: 'json',
  })
  for (const f of ['identifier', 'title', 'creator', 'year', 'subject', 'language']) params.append('fl[]', f)
  const r = await fetch(`https://archive.org/advancedsearch.php?${params}`, { signal: opts.signal })
  if (!r.ok) throw new Error('O Internet Archive não respondeu. Tente de novo em instantes.')
  const data = (await r.json()) as { response?: { numFound: number; docs: Record<string, unknown>[] } }
  const docs = data.response?.docs ?? []
  return {
    total: data.response?.numFound ?? 0,
    books: docs.map(archiveBook).filter(isAllowed),
  }
}

function archiveBook(d: Record<string, unknown>): FreeBook {
  const id = first(d.identifier)
  return {
    source: 'archive',
    id,
    title: first(d.title) || id,
    author: list(d.creator).join(', '),
    year: first(d.year) || first(d.date).slice(0, 4),
    cover: `https://archive.org/services/img/${encodeURIComponent(id)}`,
    pageUrl: `https://archive.org/details/${encodeURIComponent(id)}`,
    subjects: list(d.subject),
    language: first(d.language),
  }
}

export interface ArchiveDetails {
  book: FreeBook
  pdfUrl: string | null
  pdfSize: number | null
  readerUrl: string
}

/** Dados completos de um item do Archive: descrição, assuntos, páginas e o PDF. */
export async function archiveDetails(id: string, signal?: AbortSignal): Promise<ArchiveDetails | null> {
  const r = await fetch(`https://archive.org/metadata/${encodeURIComponent(id)}`, { signal })
  if (!r.ok) throw new Error('O Internet Archive não respondeu. Tente de novo em instantes.')
  const data = (await r.json()) as {
    metadata?: Record<string, unknown>
    files?: { name: string; format?: string; source?: string; size?: string }[]
  }
  if (!data.metadata) return null
  const m = data.metadata
  const book: FreeBook = {
    ...archiveBook({ ...m, identifier: id }),
    description: htmlToText(list(m.description).join('\n\n')),
    publisher: first(m.publisher),
    pages: Number(first(m.imagecount)) || undefined,
  }
  const pdfs = (data.files ?? []).filter((f) => /\.pdf$/i.test(f.name))
  // Prefere o PDF original (enviado por quem publicou) ao gerado pelo Archive
  const pick = pdfs.find((f) => f.source === 'original') ?? pdfs.find((f) => f.format === 'Text PDF') ?? pdfs[0]
  return {
    book,
    pdfUrl: pick ? `https://archive.org/download/${encodeURIComponent(id)}/${pick.name.split('/').map(encodeURIComponent).join('/')}` : null,
    pdfSize: pick?.size ? Number(pick.size) : null,
    readerUrl: `https://archive.org/embed/${encodeURIComponent(id)}`,
  }
}

interface GoogleVolume {
  id: string
  volumeInfo?: {
    title?: string
    subtitle?: string
    authors?: string[]
    publisher?: string
    publishedDate?: string
    description?: string
    pageCount?: number
    categories?: string[]
    language?: string
    imageLinks?: { thumbnail?: string }
    infoLink?: string
  }
  accessInfo?: {
    pdf?: { isAvailable?: boolean; downloadLink?: string }
    epub?: { isAvailable?: boolean; downloadLink?: string }
    webReaderLink?: string
  }
}

/** Livros grátis do Google Livros que têm PDF ou EPUB para baixar. Gasta 1 consulta da cota. */
export async function searchGoogleFree(q: string, opts: { portuguese: boolean; signal?: AbortSignal }): Promise<FreeBook[]> {
  const terms = clean(q)
  if (!terms) return []
  const params = new URLSearchParams({ q: terms, filter: 'free-ebooks', printType: 'books', maxResults: '40' })
  if (opts.portuguese) params.set('langRestrict', 'pt')
  const r = await fetch(`/api/google-books?${params}`, { signal: opts.signal })
  if (r.status === 429) throw new Error('O limite diário de consultas ao Google acabou. Tente amanhã.')
  if (!r.ok) throw new Error('Não foi possível consultar o Google Livros.')
  const data = (await r.json()) as { items?: GoogleVolume[] }
  return (data.items ?? [])
    .map<FreeBook>((v) => {
      const info = v.volumeInfo ?? {}
      const acc = v.accessInfo ?? {}
      return {
        source: 'google',
        id: v.id,
        title: [info.title, info.subtitle].filter(Boolean).join(': ') || 'Sem título',
        author: (info.authors ?? []).join(', '),
        year: (info.publishedDate ?? '').slice(0, 4),
        cover: (info.imageLinks?.thumbnail ?? '').replace(/^http:/, 'https:'),
        pageUrl: acc.webReaderLink || info.infoLink || `https://books.google.com/books?id=${v.id}`,
        pdfUrl: acc.pdf?.isAvailable ? acc.pdf.downloadLink : undefined,
        epubUrl: acc.epub?.isAvailable ? acc.epub.downloadLink : undefined,
        description: info.description ? htmlToText(info.description) : undefined,
        subjects: info.categories,
        language: info.language,
        publisher: info.publisher,
        pages: info.pageCount,
      }
    })
    .filter((b) => (b.pdfUrl || b.epubUrl) && isAllowed(b))
}

/** Chave única do livro (id de documento no Firestore). */
export const bookKey = (b: Pick<FreeBook, 'source' | 'id'>) => `${b.source}_${b.id}`.replace(/\//g, '_').slice(0, 200)

/** Leitor do Google Livros para embutir na página. */
export const googleReaderUrl = (id: string) => `https://books.google.com/books?id=${encodeURIComponent(id)}&printsec=frontcover&output=embed`

const LANGS: Record<string, string> = { por: 'Português', pt: 'Português', portuguese: 'Português', eng: 'Inglês', en: 'Inglês', english: 'Inglês', spa: 'Espanhol', es: 'Espanhol', spanish: 'Espanhol' }
export const languageName = (l?: string) => (l ? LANGS[l.toLowerCase()] ?? l : '')
