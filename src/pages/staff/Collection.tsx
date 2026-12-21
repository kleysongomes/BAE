import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { BookPlus, Library, Rows3, ScanBarcode, Search, Tags, Wand2 } from 'lucide-react'
import { useLibrary, useStaffData } from '../../lib/library'
import { useDebounced } from '../../lib/hooks'
import { assignNewCode, assignShelf, setLegacyCode } from '../../lib/db'
import { normalizeCode } from '../../lib/codes'
import { displayTitle, matches } from '../../lib/format'
import { COPY_STATUS_LABEL, type Copy, type CopyStatus } from '../../lib/types'
import { AcervoBadge, Badge, Button, Card, CodeTag, CopyStatusBadge, Empty, Modal, PageHeader, Pagination, Spinner, Tabs, Field, paginate } from '../../components/ui'
import { TitleFormModal } from '../../components/TitleForm'
import { useToast } from '../../components/toast'

type View = 'titulos' | 'exemplares'
type AcervoFilter = '' | 'novo' | 'antigo'

const PAGE_SIZE = 50

export default function Collection() {
  const [params, setParams] = useSearchParams()
  const { titles, shelvesById, shelves, categoryName, settings, loadingCatalog } = useLibrary()
  const { copies, loading } = useStaffData()
  const navigate = useNavigate()
  const toast = useToast()

  const pendFilter = params.get('f') === 'pendencias'
  const [view, setView] = useState<View>(pendFilter ? 'exemplares' : 'titulos')
  const [q, setQ] = useState('')
  const query = useDebounced(q)
  const [acervo, setAcervo] = useState<AcervoFilter>('')
  const [cat, setCat] = useState('')
  const [status, setStatus] = useState<CopyStatus | ''>('')
  const [shelf, setShelf] = useState('')
  const [pending, setPending] = useState(pendFilter)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [moveOpen, setMoveOpen] = useState(false)
  const [legacyFor, setLegacyFor] = useState<Copy | null>(null)
  const creating = params.get('novo') === '1'
  // Paginação: volta para a página 1 quando a busca, os filtros ou a aba mudam
  const [page, setPage] = useState(1)
  const filterKey = JSON.stringify([view, query, acervo, cat, status, shelf, pending])
  const [lastKey, setLastKey] = useState(filterKey)
  if (filterKey !== lastKey) {
    setLastKey(filterKey)
    setPage(1)
  }

  const code = normalizeCode(query)

  const filteredCopies = useMemo(() => {
    const tcat = new Map(titles.map((t) => [t.id, t.category]))
    return copies
      .filter((c) => !acervo || c.acervo === acervo)
      .filter((c) => !status || c.status === status)
      .filter((c) => !shelf || (shelf === '-' ? !c.shelfId : c.shelfId === shelf))
      .filter((c) => !cat || tcat.get(c.titleId) === cat)
      .filter((c) => !pending || !c.shelfId || (!c.code && !c.legacyCode))
      .filter((c) => {
        if (!query) return true
        if (code && (c.code === code || c.legacyCode === code || c.code?.includes(code) || c.legacyCode === code.replace(/^0+/, ''))) return true
        return matches(`${c.titleName} ${c.author}`, query)
      })
      .sort((a, b) => displayTitle(a.titleName).localeCompare(displayTitle(b.titleName), 'pt-BR') || (a.code ?? a.legacyCode ?? '').localeCompare(b.code ?? b.legacyCode ?? ''))
  }, [copies, titles, acervo, status, shelf, cat, pending, query, code])

  const filteredTitles = useMemo(() => {
    const anyCopyFilter = acervo || status || shelf || pending
    const ids = new Set(filteredCopies.map((c) => c.titleId))
    return titles
      .filter((t) => !cat || t.category === cat)
      .filter((t) => {
        // Com filtros de exemplar, mostra só títulos com exemplares que passaram; senão casa por texto ou por código
        if (anyCopyFilter) return ids.has(t.id)
        return !query || matches(`${t.searchText} ${displayTitle(t.title)}`, query) || ids.has(t.id)
      })
      .sort((a, b) => displayTitle(a.title).localeCompare(displayTitle(b.title), 'pt-BR'))
  }, [titles, filteredCopies, cat, acervo, status, shelf, pending, query])

  const copyStats = useMemo(() => {
    const m = new Map<string, { novo: number; antigo: number }>()
    copies.forEach((c) => {
      if (c.status === 'baixado') return
      const s = m.get(c.titleId) ?? { novo: 0, antigo: 0 }
      s[c.acervo]++
      m.set(c.titleId, s)
    })
    return m
  }, [copies])

  if (loading || loadingCatalog) return <Spinner />

  const pgT = paginate(filteredTitles, page, PAGE_SIZE)
  const pgC = paginate(filteredCopies, page, PAGE_SIZE)
  const changePage = (n: number) => {
    setPage(n)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const toggle = (id: string) => setSelected((s) => {
    const n = new Set(s)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    return n
  })
  const allSelected = filteredCopies.length > 0 && filteredCopies.every((c) => selected.has(c.id))

  const genCode = async (c: Copy) => {
    try {
      const code = await assignNewCode(c.id, settings)
      toast.success(`Código ${code} gerado. Imprima a etiqueta.`)
    } catch (e) {
      toast.fail(e)
    }
  }

  return (
    <div>
      <PageHeader
        title="Acervo"
        subtitle={`${titles.length} títulos · ${copies.filter((c) => c.status !== 'baixado').length} exemplares`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/cadastro-rapido"><Button variant="outline" icon={<ScanBarcode className="size-4" />}>Cadastro rápido (ISBN)</Button></Link>
            <Button variant="gold" icon={<BookPlus className="size-4" />} onClick={() => setParams({ novo: '1' })}>Cadastrar livro</Button>
          </div>
        }
      />

      <Card className="mb-4 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[16rem] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <input className="input pl-9" placeholder="Título, autor ou código (novo ou legado)" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
          </div>
          <Tabs<AcervoFilter>
            value={acervo}
            onChange={setAcervo}
            items={[
              { value: '', label: 'Todo o acervo' },
              { value: 'novo', label: 'Acervo novo', count: copies.filter((c) => c.acervo === 'novo').length },
              { value: 'antigo', label: 'Acervo antigo', count: copies.filter((c) => c.acervo === 'antigo').length },
            ]}
          />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <select className="input" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Todas as categorias</option>
            {settings.categories.map((c) => <option key={c.sigla} value={c.sigla}>{c.nome}</option>)}
          </select>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value as CopyStatus | '')}>
            <option value="">Qualquer situação</option>
            {Object.entries(COPY_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className="input" value={shelf} onChange={(e) => setShelf(e.target.value)}>
            <option value="">Todas as prateleiras</option>
            <option value="-">Sem prateleira</option>
            {shelves.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
          </select>
          <label className="flex items-center gap-2 rounded-lg border border-pearl-300 bg-white px-3 text-sm">
            <input type="checkbox" className="size-4 accent-brand-500" checked={pending} onChange={(e) => setPending(e.target.checked)} />
            Só pendências (sem código / prateleira)
          </label>
        </div>
      </Card>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <Tabs<View>
          value={view}
          onChange={setView}
          items={[
            { value: 'titulos', label: 'Títulos', count: filteredTitles.length },
            { value: 'exemplares', label: 'Exemplares', count: filteredCopies.length },
          ]}
        />
        {view === 'exemplares' && selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-slate-600">{selected.size} selecionado(s)</span>
            <Button size="sm" variant="outline" icon={<Rows3 className="size-4" />} onClick={() => setMoveOpen(true)}>Mover p/ prateleira</Button>
            <Button size="sm" variant="outline" icon={<Tags className="size-4" />} onClick={() => navigate(`/admin/etiquetas?ids=${[...selected].join(',')}`)}>Imprimir etiquetas</Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Limpar</Button>
          </div>
        )}
      </div>

      <Card className="overflow-hidden">
        {view === 'titulos' ? (
          filteredTitles.length === 0 ? (
            <Empty icon={<Library className="size-8" />} title="Nenhum título encontrado" />
          ) : (
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr><th>Título</th><th>Categoria</th><th className="text-center">Exemplares</th><th className="text-center">Disponíveis</th><th>Acervo</th></tr>
                </thead>
                <tbody>
                  {pgT.items.map((t) => {
                    const st = copyStats.get(t.id)
                    return (
                      <tr key={t.id} className="cursor-pointer" onClick={() => navigate(`/admin/acervo/${t.id}`)}>
                        <td>
                          <div className="font-medium text-slate-800">{displayTitle(t.title)}</div>
                          <div className="text-xs text-slate-500">{t.author || 'Autor não informado'}</div>
                        </td>
                        <td className="text-slate-600">{t.category ? categoryName(t.category) : <span className="text-slate-400">—</span>}</td>
                        <td className="text-center">{t.total}</td>
                        <td className="text-center">{t.available > 0 ? <Badge tone="green">{t.available}</Badge> : <Badge>0</Badge>}</td>
                        <td>
                          <div className="flex flex-wrap gap-1">
                            {!!st?.novo && <Badge tone="blue">{st.novo} novo</Badge>}
                            {!!st?.antigo && <Badge tone="amber">{st.antigo} antigo</Badge>}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : filteredCopies.length === 0 ? (
          <Empty icon={<Library className="size-8" />} title="Nenhum exemplar encontrado" />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="w-8"><input type="checkbox" className="size-4 accent-brand-500" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(filteredCopies.map((c) => c.id)))} /></th>
                  <th>Código</th><th>Título</th><th>Acervo</th><th>Prateleira</th><th>Situação</th><th></th>
                </tr>
              </thead>
              <tbody>
                {pgC.items.map((c) => {
                  const s = c.shelfId ? shelvesById.get(c.shelfId) : null
                  return (
                    <tr key={c.id}>
                      <td><input type="checkbox" className="size-4 accent-brand-500" checked={selected.has(c.id)} onChange={() => toggle(c.id)} /></td>
                      <td className="whitespace-nowrap">
                        <CodeTag code={c.code || c.legacyCode} legacy={!c.code} />
                        {c.code && c.legacyCode && <div className="text-[0.65rem] text-slate-400">antigo {c.legacyCode}</div>}
                      </td>
                      <td><Link to={`/admin/acervo/${c.titleId}`} className="font-medium hover:text-brand-600">{displayTitle(c.titleName)}</Link></td>
                      <td><AcervoBadge acervo={c.acervo} /></td>
                      <td className="text-slate-600">{s ? <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: s.color }} />{s.code}</span> : <span className="text-slate-400">—</span>}</td>
                      <td><CopyStatusBadge status={c.status} /></td>
                      <td>
                        {!c.code && !c.legacyCode && (
                          <div className="flex justify-end gap-1">
                            <Button size="sm" variant="outline" onClick={() => setLegacyFor(c)}>Tem código antigo</Button>
                            <Button size="sm" icon={<Wand2 className="size-3.5" />} onClick={() => void genCode(c)}>Gerar código</Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {view === 'titulos' ? (
        <Pagination {...pgT} onChange={changePage} noun="títulos" />
      ) : (
        <Pagination {...pgC} onChange={changePage} noun="exemplares" />
      )}

      <TitleFormModal open={creating} onClose={() => setParams({})} onSaved={(id) => navigate(`/admin/acervo/${id}`)} />
      <MoveModal open={moveOpen} onClose={() => setMoveOpen(false)} ids={[...selected]} onDone={() => setSelected(new Set())} />
      <LegacyCodeModal copy={legacyFor} onClose={() => setLegacyFor(null)} />
    </div>
  )
}

export function MoveModal({ open, onClose, ids, onDone }: { open: boolean; onClose: () => void; ids: string[]; onDone?: () => void }) {
  const { shelves } = useLibrary()
  const [shelfId, setShelfId] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const submit = async () => {
    setBusy(true)
    try {
      await assignShelf(ids, shelfId || null)
      toast.success(`${ids.length} exemplar(es) movido(s).`)
      onDone?.()
      onClose()
    } catch (e) {
      toast.fail(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="Mover para prateleira" size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={submit} loading={busy}>Mover</Button></>}>
      <Field label={`Prateleira de destino (${ids.length} exemplares)`}>
        <select className="input" value={shelfId} onChange={(e) => setShelfId(e.target.value)}>
          <option value="">— Nenhuma —</option>
          {shelves.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
        </select>
      </Field>
    </Modal>
  )
}

export function LegacyCodeModal({ copy, onClose }: { copy: Copy | null; onClose: () => void }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const submit = async () => {
    if (!copy) return
    setBusy(true)
    try {
      await setLegacyCode(copy.id, code)
      toast.success('Código legado registrado.')
      setCode('')
      onClose()
    } catch (e) {
      toast.fail(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={!!copy} onClose={onClose} title="Código legado" size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={submit} loading={busy} disabled={!code.trim()}>Salvar</Button></>}>
      <p className="mb-3 text-sm text-slate-600">{copy && displayTitle(copy.titleName)}</p>
      <Field label="Código que já está no livro" hint="O exemplar passa a fazer parte do acervo antigo.">
        <input className="input font-mono" autoFocus value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void submit()} />
      </Field>
    </Modal>
  )
}
