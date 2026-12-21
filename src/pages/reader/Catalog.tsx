import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { BookOpen, Search, SearchX } from 'lucide-react'
import { useLibrary } from '../../lib/library'
import { useDebounced } from '../../lib/hooks'
import { displayTitle, matches } from '../../lib/format'
import { findCopyByCode } from '../../lib/db'
import { normalizeCode } from '../../lib/codes'
import { Badge, BookCover, Empty, Pagination, Spinner, cx, paginate } from '../../components/ui'
import { useToast } from '../../components/toast'

const PAGE_SIZE = 24

export default function Catalog() {
  const { titles, settings, categoryName, loadingCatalog } = useLibrary()
  // Busca, filtros e página ficam no endereço: ao voltar de um livro, tudo continua como estava
  const [params, setParams] = useSearchParams()
  const cat = params.get('cat') ?? ''
  const onlyAvailable = params.get('disp') === '1'
  const pageParam = Number(params.get('p') || 1)
  const [q, setQ] = useState(params.get('q') ?? '')
  const query = useDebounced(q)
  const gridRef = useRef<HTMLDivElement>(null)

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)))
    next.delete('p') // filtro novo → volta para a página 1
    setParams(next, { replace: true })
  }
  const setCat = (v: string) => update({ cat: v || null })
  const setOnlyAvailable = (v: boolean) => update({ disp: v ? '1' : null })
  useEffect(() => {
    if ((params.get('q') ?? '') !== query) update({ q: query || null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])

  const goToPage = (n: number) => {
    const next = new URLSearchParams(params)
    if (n > 1) next.set('p', String(n))
    else next.delete('p')
    setParams(next)
    gridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const navigate = useNavigate()
  const toast = useToast()

  const usedCats = useMemo(() => {
    const counts = new Map<string, number>()
    titles.forEach((t) => t.total > 0 && counts.set(t.category, (counts.get(t.category) ?? 0) + 1))
    return settings.categories.filter((c) => counts.has(c.sigla)).map((c) => ({ ...c, count: counts.get(c.sigla)! }))
  }, [titles, settings.categories])

  const list = useMemo(
    () =>
      titles
        .filter((t) => t.total > 0)
        .filter((t) => !cat || t.category === cat)
        .filter((t) => !onlyAvailable || t.available > 0)
        .filter((t) => matches(`${t.searchText} ${displayTitle(t.title)} ${categoryName(t.category)}`, query))
        // Livros com capa primeiro (página mais bonita), depois em ordem alfabética
        .sort((a, b) => Number(!!b.coverUrl) - Number(!!a.coverUrl) || displayTitle(a.title).localeCompare(displayTitle(b.title), 'pt-BR')),
    [titles, cat, onlyAvailable, query, categoryName],
  )

  /** Enter na busca: se parecer um código (novo ou legado), vai direto ao livro. */
  const onEnter = async () => {
    const code = normalizeCode(q)
    const looksLikeCode = /\d/.test(code) && !/\s/.test(q.trim())
    if (looksLikeCode) {
      const copy = await findCopyByCode(code)
      if (copy) return navigate(`/livro/${copy.titleId}`)
      if (!list.length) return toast.info(`Nenhum livro com o código ${code}.`)
    }
    if (list.length === 1) navigate(`/livro/${list[0].id}`)
  }

  const pg = paginate(list, pageParam, PAGE_SIZE)

  return (
    <div>
      <section className="relative mb-8 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 px-6 py-10 text-white shadow-lg md:px-12 md:py-14">
        <img src="/logo-simbolo.png" alt="" className="pointer-events-none absolute -right-10 -bottom-6 w-80 opacity-15 md:w-[28rem]" />
        <div className="relative max-w-2xl">
          <p className="mb-2 text-xs font-semibold tracking-[0.2em] text-gold-300 uppercase">Biblioteca Adventista da Esperança</p>
          <h1 className="font-serif text-4xl leading-tight font-semibold text-white md:text-5xl">Encontre sua próxima leitura</h1>
          <p className="mt-3 text-brand-100">
            Consulte o acervo, veja em qual prateleira o livro está e peça o empréstimo pelo site.
          </p>
          <div className="relative mt-6">
            <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void onEnter()}
              placeholder="Título, autor ou código do livro (novo ou antigo)"
              className="w-full rounded-2xl border-0 bg-white py-4 pr-4 pl-12 text-base text-slate-800 shadow-xl placeholder:text-slate-400 focus:ring-4 focus:ring-gold-300/50 focus:outline-none"
              autoFocus
            />
          </div>
        </div>
      </section>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <button
          onClick={() => setCat('')}
          className={cx('rounded-full px-3 py-1.5 text-sm font-medium transition', !cat ? 'bg-brand-500 text-white' : 'bg-white text-slate-600 ring-1 ring-pearl-200 hover:ring-brand-300')}
        >
          Todos
        </button>
        {usedCats.map((c) => (
          <button
            key={c.sigla}
            onClick={() => setCat(cat === c.sigla ? '' : c.sigla)}
            className={cx(
              'rounded-full px-3 py-1.5 text-sm font-medium transition',
              cat === c.sigla ? 'bg-brand-500 text-white' : 'bg-white text-slate-600 ring-1 ring-pearl-200 hover:ring-brand-300',
            )}
          >
            {c.nome} <span className="opacity-60">{c.count}</span>
          </button>
        ))}
        <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} className="size-4 accent-brand-500" />
          Só disponíveis
        </label>
      </div>

      {loadingCatalog ? (
        <Spinner label="Carregando acervo…" />
      ) : list.length === 0 ? (
        <Empty icon={titles.length ? <SearchX className="size-8" /> : <BookOpen className="size-8" />} title={titles.length ? 'Nenhum livro encontrado' : 'O acervo ainda está vazio'}>
          {titles.length ? 'Tente outro termo ou limpe os filtros.' : 'Os livros aparecerão aqui assim que forem cadastrados.'}
        </Empty>
      ) : (
        <>
          <p ref={gridRef} className="mb-3 scroll-mt-24 text-sm text-slate-500">
            {list.length} {list.length === 1 ? 'título' : 'títulos'}
            {pg.pages > 1 && <> · página {pg.page} de {pg.pages}</>}
          </p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {pg.items.map((t) => (
              <Link key={t.id} to={`/livro/${t.id}`} className="group">
                <BookCover title={t.title} author={t.author} url={t.coverUrl} className="w-full transition group-hover:-translate-y-1 group-hover:shadow-xl" />
                <div className="mt-2">
                  <div className="line-clamp-2 text-[0.95rem] leading-snug font-semibold text-slate-800 group-hover:text-brand-600">{displayTitle(t.title)}</div>
                  {t.author && <div className="truncate text-sm text-slate-500">{t.author}</div>}
                  <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                    {t.available > 0 ? (
                      <Badge tone="green">{t.available} {t.available > 1 ? 'disponíveis' : 'disponível'}</Badge>
                    ) : (
                      <Badge tone="slate">Indisponível</Badge>
                    )}
                    {t.total > 1 && <span className="text-xs text-slate-500">{t.total} volumes</span>}
                  </div>
                </div>
              </Link>
            ))}
          </div>
          <Pagination {...pg} onChange={goToPage} noun="títulos" />
        </>
      )}
    </div>
  )
}
