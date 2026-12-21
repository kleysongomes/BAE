import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { query, where } from 'firebase/firestore'
import { ArrowLeft, Copy as CopyIcon, Pencil, Plus, Tags, Trash2, Wand2 } from 'lucide-react'
import { useLibrary } from '../../lib/library'
import { useQuery } from '../../lib/hooks'
import { addCopies, assignNewCode, col, deleteCopy, deleteTitle, updateCopy } from '../../lib/db'
import { displayTitle, fmtDate } from '../../lib/format'
import { COPY_STATUS_LABEL, type Acervo, type Copy, type CopyStatus, type Loan } from '../../lib/types'
import { AcervoBadge, Badge, BookCover, Button, Card, CodeTag, CopyStatusBadge, Empty, Field, LoanStatusBadge, Modal, Spinner, cx } from '../../components/ui'
import { TitleFormModal } from '../../components/TitleForm'
import { LegacyCodeModal } from './Collection'
import { useToast } from '../../components/toast'

export default function TitleAdmin() {
  const { id = '' } = useParams()
  const { titlesById, shelvesById, categoryName, settings, loadingCatalog } = useLibrary()
  const copies = useQuery<Copy>(query(col.copies, where('titleId', '==', id)), [id])
  const loans = useQuery<Loan>(query(col.loans, where('titleId', '==', id)), [id])
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [editCopy, setEditCopy] = useState<Copy | null>(null)
  const [legacyFor, setLegacyFor] = useState<Copy | null>(null)
  const toast = useToast()
  const navigate = useNavigate()

  const title = titlesById.get(id)
  if (loadingCatalog) return <Spinner />
  if (!title) return <Empty title="Título não encontrado"><Link to="/admin/acervo" className="text-brand-600 underline">Voltar ao acervo</Link></Empty>

  const sorted = [...copies.data].sort((a, b) => (a.code ?? a.legacyCode ?? '').localeCompare(b.code ?? b.legacyCode ?? '', 'pt-BR', { numeric: true }))
  const history = [...loans.data].sort((a, b) => b.requestedAt.toMillis() - a.requestedAt.toMillis()).slice(0, 30)

  const removeTitle = async () => {
    if (!confirm('Excluir este título? Esta ação não pode ser desfeita.')) return
    try {
      await deleteTitle(id)
      toast.success('Título excluído.')
      navigate('/admin/acervo')
    } catch (e) {
      toast.fail(e)
    }
  }

  const relabel = async (c: Copy) => {
    if (!confirm(`Gerar um código novo para o exemplar ${c.legacyCode ?? ''}? O código antigo continua valendo na busca e no leitor.`)) return
    try {
      const code = await assignNewCode(c.id, settings)
      toast.success(`Código ${code} gerado. Imprima a nova etiqueta.`)
    } catch (e) {
      toast.fail(e)
    }
  }

  return (
    <div>
      <Link to="/admin/acervo" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand-600">
        <ArrowLeft className="size-4" /> Acervo
      </Link>
      <div className="mb-6 flex flex-wrap gap-6">
        <BookCover title={title.title} author={title.author} url={title.coverUrl} className="w-28" />
        <div className="min-w-0 flex-1">
          {title.category && <Badge tone="gold">{title.category} · {categoryName(title.category)}</Badge>}
          <h1 className="mt-1 font-serif text-3xl font-semibold md:text-4xl">{displayTitle(title.title)}</h1>
          <p className="text-slate-600">{title.author || 'Autor não informado'}</p>
          <p className="mt-1 text-sm text-slate-500">
            {title.total} exemplar(es) · {title.available} disponível(is)
            {title.publisher && ` · ${title.publisher}`}{title.year && ` · ${title.year}`}{title.edition && ` · ${title.edition}`}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="outline" size="sm" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Editar dados</Button>
            <Link to={`/livro/${id}`}><Button variant="ghost" size="sm">Ver no catálogo</Button></Link>
            <Button variant="ghost" size="sm" className="text-red-600" icon={<Trash2 className="size-4" />} onClick={removeTitle}>Excluir</Button>
          </div>
        </div>
      </div>

      <Card className="mb-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pearl-200 px-4 py-3">
          <h2 className="font-semibold">Exemplares</h2>
          <div className="flex gap-2">
            {sorted.length > 0 && (
              <Link to={`/admin/etiquetas?ids=${sorted.filter((c) => c.status !== 'baixado').map((c) => c.id).join(',')}`}>
                <Button size="sm" variant="outline" icon={<Tags className="size-4" />}>Etiquetas</Button>
              </Link>
            )}
            <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Adicionar exemplares</Button>
          </div>
        </div>
        {copies.loading ? <Spinner /> : sorted.length === 0 ? (
          <Empty icon={<CopyIcon className="size-8" />} title="Nenhum exemplar cadastrado">Adicione os volumes deste título para poder emprestá-los.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>Código</th><th>Acervo</th><th>Prateleira</th><th>Situação</th><th>Etiqueta</th><th>Obs.</th><th className="text-right">Ações</th></tr></thead>
              <tbody>
                {sorted.map((c) => {
                  const s = c.shelfId ? shelvesById.get(c.shelfId) : null
                  return (
                    <tr key={c.id} className={cx(c.status === 'baixado' && 'opacity-50')}>
                      <td className="whitespace-nowrap">
                        <CodeTag code={c.code || c.legacyCode} legacy={!c.code} />
                        {c.code && c.legacyCode && <div className="text-[0.65rem] text-slate-400">antigo {c.legacyCode}</div>}
                      </td>
                      <td><AcervoBadge acervo={c.acervo} /></td>
                      <td className="text-slate-600">{s ? `${s.code} · ${s.name}` : <span className="text-slate-400">—</span>}</td>
                      <td><CopyStatusBadge status={c.status} /></td>
                      <td>{c.code ? (c.labelPrinted ? <Badge tone="green">Impressa</Badge> : <Badge tone="gold">Pendente</Badge>) : <span className="text-xs text-slate-400">—</span>}</td>
                      <td className="max-w-[12rem] truncate text-xs text-slate-500">{c.notes}</td>
                      <td>
                        <div className="flex justify-end gap-1">
                          {!c.code && !c.legacyCode && <Button size="sm" variant="outline" onClick={() => setLegacyFor(c)}>Código antigo</Button>}
                          {!c.code && (
                            <Button size="sm" variant="outline" icon={<Wand2 className="size-3.5" />} onClick={() => (c.legacyCode ? void relabel(c) : void assignNewCode(c.id, settings).catch(toast.fail))}>
                              {c.legacyCode ? 'Reetiquetar' : 'Gerar código'}
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => setEditCopy(c)}>Editar</Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-pearl-200 px-4 py-3"><h2 className="font-semibold">Últimas movimentações</h2></div>
        {history.length === 0 ? <Empty title="Este título ainda não foi emprestado" /> : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>Leitor</th><th>Exemplar</th><th>Retirada</th><th>Devolução</th><th>Situação</th></tr></thead>
              <tbody>
                {history.map((l) => (
                  <tr key={l.id}>
                    <td><Link to={`/admin/leitores/${l.memberId}`} className="hover:underline">{l.memberName}</Link></td>
                    <td>{l.copyCode ? <CodeTag code={l.copyCode} legacy={l.acervo === 'antigo'} /> : '—'}</td>
                    <td>{fmtDate(l.checkoutAt)}</td>
                    <td>{fmtDate(l.returnedAt)}</td>
                    <td><LoanStatusBadge status={l.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <TitleFormModal open={editing} onClose={() => setEditing(false)} title={title} />
      <AddCopiesModal open={adding} onClose={() => setAdding(false)} titleId={id} />
      <EditCopyModal copy={editCopy} onClose={() => setEditCopy(null)} />
      <LegacyCodeModal copy={legacyFor} onClose={() => setLegacyFor(null)} />
    </div>
  )
}

function AddCopiesModal({ open, onClose, titleId }: { open: boolean; onClose: () => void; titleId: string }) {
  const { titlesById, shelves, settings } = useLibrary()
  const [acervo, setAcervo] = useState<Acervo>('novo')
  const [qty, setQty] = useState(1)
  const [codes, setCodes] = useState('')
  const [shelfId, setShelfId] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const title = titlesById.get(titleId)

  const submit = async () => {
    if (!title) return
    setBusy(true)
    try {
      const created = await addCopies(
        { title, acervo, quantity: qty, legacyCodes: codes.split(/[\s,;]+/).filter(Boolean), shelfId: shelfId || null },
        settings,
      )
      toast.success(`${created.length} exemplar(es) adicionado(s): ${created.join(', ')}`)
      setCodes('')
      setQty(1)
      onClose()
    } catch (e) {
      toast.fail(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Adicionar exemplares"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={submit} loading={busy}>Adicionar</Button></>}>
      <div className="space-y-4">
        <Field label="Acervo">
          <select className="input" value={acervo} onChange={(e) => setAcervo(e.target.value as Acervo)}>
            <option value="novo">Acervo novo — gerar códigos ({settings.codePrefix}…)</option>
            <option value="antigo">Acervo antigo — informar códigos legados</option>
          </select>
        </Field>
        {acervo === 'novo' ? (
          <Field label="Quantidade de volumes" hint="Cada volume recebe um código único automaticamente.">
            <input className="input" type="number" min={1} max={50} value={qty} onChange={(e) => setQty(Number(e.target.value))} />
          </Field>
        ) : (
          <Field label="Códigos legados" hint="Um por exemplar, separados por vírgula, espaço ou linha. Dá para ler com o leitor de código, um após o outro.">
            <textarea className="input font-mono" rows={3} value={codes} onChange={(e) => setCodes(e.target.value)} />
          </Field>
        )}
        <Field label="Prateleira">
          <select className="input" value={shelfId} onChange={(e) => setShelfId(e.target.value)}>
            <option value="">— Definir depois —</option>
            {shelves.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
          </select>
        </Field>
      </div>
    </Modal>
  )
}

function EditCopyModal({ copy, onClose }: { copy: Copy | null; onClose: () => void }) {
  const { shelves } = useLibrary()
  const [form, setForm] = useState<{ shelfId: string; status: CopyStatus; notes: string }>({ shelfId: '', status: 'disponivel', notes: '' })
  const [lastId, setLastId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  if ((copy?.id ?? null) !== lastId) {
    setLastId(copy?.id ?? null)
    if (copy) setForm({ shelfId: copy.shelfId ?? '', status: copy.status, notes: copy.notes ?? '' })
  }
  const locked = !!copy?.currentLoanId

  const save = async () => {
    if (!copy) return
    setBusy(true)
    try {
      await updateCopy(copy.id, { shelfId: form.shelfId || null, status: form.status, notes: form.notes })
      toast.success('Exemplar atualizado.')
      onClose()
    } catch (e) {
      toast.fail(e)
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    if (!copy || !confirm('Excluir este exemplar definitivamente? Prefira "Baixado" para manter o histórico.')) return
    try {
      await deleteCopy(copy.id)
      toast.success('Exemplar excluído.')
      onClose()
    } catch (e) {
      toast.fail(e)
    }
  }

  const editable: CopyStatus[] = ['disponivel', 'manutencao', 'extraviado', 'baixado']
  return (
    <Modal open={!!copy} onClose={onClose} title={<>Exemplar <span className="font-mono">{copy?.code || copy?.legacyCode}</span></>}
      footer={<>
        <Button variant="ghost" className="mr-auto text-red-600" onClick={remove} disabled={locked}>Excluir</Button>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button onClick={save} loading={busy}>Salvar</Button>
      </>}>
      <div className="space-y-4">
        <Field label="Prateleira">
          <select className="input" value={form.shelfId} onChange={(e) => setForm({ ...form, shelfId: e.target.value })}>
            <option value="">— Nenhuma —</option>
            {shelves.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
          </select>
        </Field>
        <Field label="Situação" hint={locked ? 'Exemplar com empréstimo/reserva ativo: a situação muda pelo atendimento.' : undefined}>
          <select className="input" value={form.status} disabled={locked} onChange={(e) => setForm({ ...form, status: e.target.value as CopyStatus })}>
            {(locked ? [form.status] : editable).map((s) => <option key={s} value={s}>{COPY_STATUS_LABEL[s]}</option>)}
          </select>
        </Field>
        <Field label="Observações (estado físico, doação, etc.)">
          <textarea className="input" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </Field>
      </div>
    </Modal>
  )
}
