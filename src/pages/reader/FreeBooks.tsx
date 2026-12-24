import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { FileText, Search, SearchX, ShieldCheck } from 'lucide-react'
import {
  ARCHIVE_PAGE_SIZE,
  SUGGESTIONS,
  bookKey,
  cachedSearch,
  saveSearch,
  searchArchive,
  searchGoogleFree,
  searchKey,
  type FreeBook,
} from '../../lib/freeBooks'
import { useBlockedBooks } from '../../lib/pdfLibrary'
import { Alert, Button, Card, Empty, PageHeader, Spinner, cx } from '../../components/ui'
import { useToast } from '../../components/toast'

/** Resultados do Google já buscados nesta visita (por busca). */
const googleCache = new Map<string, FreeBook[]>()

/** Livros em PDF (Internet Archive e, se a pessoa pedir, Google Livros). */
export default function FreeBooks() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const portuguese = params.get('todos') !== '1'
  const key = searchKey(q, portuguese)
  const blocked = useBlockedBooks().keys

  const [text, setText] = useState(q)
  const [result, setResult] = useState(() => cachedSearch(key) ?? { books: [] as FreeBook[], total: 0, page: 0 })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [google, setGoogle] = useState<FreeBook[] | null>(() => googleCache.get(key) ?? null)
  const [googleBusy, setGoogleBusy] = useState(false)
  const toast = useToast()

  // Nova busca (texto ou idioma): usa o que já foi buscado nesta visita, senão busca
  useEffect(() => {
    setText(q)
    setError('')
    setGoogle(googleCache.get(key) ?? null)
    const cached = cachedSearch(key)
    if (cached) return setResult(cached)
    setResult({ books: [], total: 0, page: 0 })
    if (!q) return
    const ctrl = new AbortController()
    setLoading(true)
    searchArchive(q, { portuguese, page: 1, signal: ctrl.signal })
      .then((r) => {
        const value = { ...r, page: 1 }
        saveSearch(key, value)
        setResult(value)
      })
      .catch((e) => !ctrl.signal.aborted && setError(e instanceof Error ? e.message : 'Erro na busca.'))
      .finally(() => !ctrl.signal.aborted && setLoading(false))
    return () => ctrl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const go = (patch: { q?: string; pt?: boolean }) => {
    const next = new URLSearchParams()
    const nq = (patch.q ?? q).trim()
    if (nq) next.set('q', nq)
    if (!(patch.pt ?? portuguese)) next.set('todos', '1')
    setParams(next, { replace: true })
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    go({ q: text })
  }

  const more = async () => {
    setLoading(true)
    try {
      const r = await searchArchive(q, { portuguese, page: result.page + 1 })
      const value = { total: result.total, page: result.page + 1, books: [...result.books, ...r.books.filter((x) => !result.books.some((y) => y.id === x.id))] }
      saveSearch(key, value)
      setResult(value)
    } catch (e) {
      toast.fail(e)
    } finally {
      setLoading(false)
    }
  }

  const searchGoogle = async () => {
    setGoogleBusy(true)
    try {
      const books = await searchGoogleFree(q, { portuguese })
      googleCache.set(key, books)
      setGoogle(books)
    } catch (e) {
      toast.fail(e)
    } finally {
      setGoogleBusy(false)
    }
  }

  const { total, page } = result
  const books = result.books.filter((b) => !blocked.has(bookKey(b)))
  const googleBooks = google?.filter((b) => !blocked.has(bookKey(b))) ?? null

  return (
    <div>
      <PageHeader title="Livros em PDF" subtitle="Livros em PDF gratuitos (domínio público ou liberados pelos autores) para ler aqui ou baixar no celular e no computador." />

      <form onSubmit={submit} className="mb-3 flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Título, autor ou assunto" value={text} onChange={(e) => setText(e.target.value)} aria-label="Buscar livros em PDF" />
        </div>
        <Button type="submit" icon={<Search className="size-4" />}>Buscar</Button>
      </form>

      <div className="mb-2 flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => go({ q: s })}
            className={cx(
              'rounded-full border px-3 py-1 text-xs font-medium transition',
              q === s ? 'border-brand-500 bg-brand-500 text-white' : 'border-pearl-300 bg-white text-slate-600 hover:border-brand-300',
            )}
          >
            {s}
          </button>
        ))}
      </div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
        <span className="flex items-center gap-1.5 text-xs text-slate-500">
          <ShieldCheck className="size-4 text-emerald-600" /> Filtro de conteúdo impróprio sempre ligado
        </span>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={portuguese} onChange={(e) => go({ pt: e.target.checked })} />
          Só em português
        </label>
      </div>

      {error && <Alert tone="red">{error}</Alert>}

      {!q ? (
        <Empty icon={<FileText className="size-10" />} title="O que você quer ler?">
          Busque por título, autor ou assunto, ou toque numa das sugestões acima.
        </Empty>
      ) : loading && !books.length ? (
        <Spinner label="Procurando livros em PDF…" />
      ) : !books.length && !error ? (
        <Empty icon={<SearchX className="size-10" />} title="Nenhum livro em PDF encontrado">
          Tente outras palavras{portuguese ? ' ou desmarque “Só em português”' : ''}.
        </Empty>
      ) : (
        <>
          <p className="mb-3 text-sm text-slate-500">
            {total} {total === 1 ? 'livro' : 'livros'} em PDF
          </p>
          <BookGrid books={books} />
          {page * ARCHIVE_PAGE_SIZE < total && (
            <div className="mt-6 text-center">
              <Button variant="outline" loading={loading} onClick={more}>Carregar mais</Button>
            </div>
          )}
        </>
      )}

      {q && !loading && (
        <Card className="mt-8 p-5">
          {googleBooks ? (
            <>
              <h2 className="mb-3 font-semibold">Google Livros</h2>
              {googleBooks.length ? <BookGrid books={googleBooks} /> : <p className="text-sm text-slate-500">Nenhum livro grátis para baixar no Google Livros com essa busca.</p>}
            </>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600">Não achou? Procure também entre os livros grátis do Google Livros.</p>
              <Button variant="outline" loading={googleBusy} onClick={searchGoogle}>Procurar no Google Livros</Button>
            </div>
          )}
        </Card>
      )}

      <p className="mt-6 text-xs text-slate-500">
        Os arquivos vêm do Internet Archive (archive.org) e do Google Livros; a biblioteca não guarda esses PDFs.
        Se encontrar um livro impróprio ou que não deveria estar livre, avise a equipe.
      </p>
    </div>
  )
}

function BookGrid({ books }: { books: FreeBook[] }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {books.map((b) => <FreeBookCard key={`${b.source}-${b.id}`} book={b} />)}
    </div>
  )
}

export function FreeCover({ book, className }: { book: FreeBook; className?: string }) {
  const [failed, setFailed] = useState(!book.cover)
  if (failed) {
    return (
      <div className={cx('flex aspect-[2/3] items-center justify-center rounded-md bg-pearl-100 text-slate-400 ring-1 ring-pearl-200', className)}>
        <FileText className="size-10" />
      </div>
    )
  }
  return (
    <img
      src={book.cover}
      alt={`Capa de ${book.title}`}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cx('aspect-[2/3] w-full rounded-md bg-pearl-100 object-cover shadow', className)}
    />
  )
}

export const freeBookPath = (b: FreeBook) => (b.source === 'google' ? `/livros-pdf/google/${encodeURIComponent(b.id)}` : `/livros-pdf/${encodeURIComponent(b.id)}`)

function FreeBookCard({ book }: { book: FreeBook }) {
  return (
    <Link to={freeBookPath(book)} state={{ book }} className="group flex flex-col">
      <div className="relative">
        <FreeCover book={book} className="transition group-hover:shadow-lg" />
        <span className="absolute top-1.5 left-1.5 rounded bg-red-600 px-1.5 py-0.5 text-[0.6rem] font-bold tracking-wide text-white shadow">
          {book.source === 'google' && !book.pdfUrl ? 'EPUB' : 'PDF'}
        </span>
      </div>
      <div className="mt-2 line-clamp-2 text-sm font-semibold group-hover:text-brand-600" title={book.title}>{book.title}</div>
      <div className="line-clamp-1 text-xs text-slate-500">{[book.author, book.year].filter(Boolean).join(' · ')}</div>
    </Link>
  )
}
