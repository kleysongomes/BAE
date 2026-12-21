import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft, MapPin, Pencil, Printer, ScanBarcode, Tags, Trash2, X } from 'lucide-react'
import { useLibrary, useStaffData } from '../../lib/library'
import { assignShelf, deleteShelf, findCopyByCode } from '../../lib/db'
import { displayTitle, matches } from '../../lib/format'
import { AcervoBadge, Button, Card, CodeTag, CopyStatusBadge, Empty, PageHeader, PrintPortal, Spinner } from '../../components/ui'
import { ScanInput } from '../../components/Barcode'
import { ShelfFormModal, ShelfSpines } from './Shelves'
import { useToast } from '../../components/toast'

export default function ShelfDetail() {
  const { id = '' } = useParams()
  const { shelvesById, shelves } = useLibrary()
  const { copies, loading } = useStaffData()
  const [organizing, setOrganizing] = useState(false)
  const [editing, setEditing] = useState(false)
  const [q, setQ] = useState('')
  const [recent, setRecent] = useState<string[]>([])
  const toast = useToast()
  const navigate = useNavigate()
  const shelf = shelvesById.get(id)

  const list = useMemo(
    () => copies.filter((c) => c.shelfId === id && c.status !== 'baixado').sort((a, b) => displayTitle(a.titleName).localeCompare(displayTitle(b.titleName), 'pt-BR')),
    [copies, id],
  )
  if (loading) return <Spinner />
  if (!shelf) return <Empty title="Prateleira não encontrada"><Link to="/admin/prateleiras" className="text-brand-600 underline">Voltar</Link></Empty>

  const onScan = async (code: string) => {
    const copy = await findCopyByCode(code)
    if (!copy) return toast.error(`Código ${code} não encontrado.`)
    if (copy.shelfId === id) return toast.info(`“${displayTitle(copy.titleName)}” já está nesta prateleira.`)
    const from = copy.shelfId ? shelvesById.get(copy.shelfId) : null
    await assignShelf([copy.id], id)
    setRecent((r) => [copy.id, ...r])
    toast.success(<>“{displayTitle(copy.titleName)}” → <strong>{shelf.code}</strong>{from ? ` (antes em ${from.code})` : ''}</>)
  }

  const remove = async (copyId: string) => {
    await assignShelf([copyId], null)
    toast.info('Livro removido da prateleira.')
  }

  const removeShelf = async () => {
    if (!confirm('Excluir esta prateleira?')) return
    try {
      await deleteShelf(id)
      toast.success('Prateleira excluída.')
      navigate('/admin/prateleiras')
    } catch (e) {
      toast.fail(e)
    }
  }

  const shown = list.filter((c) => matches(`${c.titleName} ${c.author} ${c.code ?? ''} ${c.legacyCode ?? ''}`, q))

  return (
    <div>
      <Link to="/admin/prateleiras" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand-600">
        <ArrowLeft className="size-4" /> Prateleiras
      </Link>
      <PageHeader
        title={`${shelf.code} · ${shelf.name}`}
        subtitle={<span className="inline-flex items-center gap-1">{shelf.location && <><MapPin className="size-3.5" /> {shelf.location} · </>}{list.length} livro(s)</span>}
        actions={
          <>
            <Button variant="ghost" size="sm" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Editar</Button>
            <Button variant="ghost" size="sm" icon={<Printer className="size-4" />} onClick={() => window.print()}>Placa da prateleira</Button>
            {list.length > 0 && (
              <Link to={`/admin/etiquetas?ids=${list.map((c) => c.id).join(',')}`}><Button variant="outline" size="sm" icon={<Tags className="size-4" />}>Etiquetas dos livros</Button></Link>
            )}
            <Button variant={organizing ? 'primary' : 'gold'} icon={organizing ? <X className="size-4" /> : <ScanBarcode className="size-4" />} onClick={() => setOrganizing(!organizing)}>
              {organizing ? 'Concluir organização' : 'Organizar (ler livros)'}
            </Button>
          </>
        }
      />

      <Card className="mb-4 overflow-hidden"><ShelfSpines copies={list} max={80} /></Card>

      {organizing && (
        <Card className="mb-4 border-gold-200 bg-gold-50/50 p-5">
          <div className="mb-2 font-semibold text-brand-800">Leia o código de cada livro que está fisicamente nesta prateleira</div>
          <ScanInput onScan={onScan} placeholder="Leia o código do livro para colocá-lo nesta prateleira" />
          {recent.length > 0 && <p className="mt-2 text-sm text-slate-600">{recent.length} livro(s) vinculado(s) nesta sessão.</p>}
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="border-b border-pearl-200 p-3">
          <input className="input" placeholder="Filtrar livros desta prateleira" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {shown.length === 0 ? (
          <Empty title={list.length ? 'Nenhum livro com esse filtro' : 'Prateleira vazia'}>{!list.length && 'Use “Organizar” para ler os livros que estão nesta prateleira.'}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>Código</th><th>Título</th><th>Acervo</th><th>Situação</th><th></th></tr></thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.id} className={recent.includes(c.id) ? 'bg-gold-50' : ''}>
                    <td><CodeTag code={c.code || c.legacyCode} legacy={!c.code} /></td>
                    <td><Link to={`/admin/acervo/${c.titleId}`} className="font-medium hover:text-brand-600">{displayTitle(c.titleName)}</Link><div className="text-xs text-slate-500">{c.author}</div></td>
                    <td><AcervoBadge acervo={c.acervo} /></td>
                    <td><CopyStatusBadge status={c.status} /></td>
                    <td className="text-right">
                      <button onClick={() => void remove(c.id)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Tirar da prateleira">
                        <X className="size-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {list.length === 0 && (
        <div className="mt-4 text-right">
          <Button variant="ghost" size="sm" className="text-red-600" icon={<Trash2 className="size-4" />} onClick={removeShelf}>Excluir prateleira</Button>
        </div>
      )}

      <ShelfFormModal shelf={editing ? shelf : null} onClose={() => setEditing(false)} nextOrder={shelves.length + 1} />

      <PrintPortal>
        <div className="flex flex-col items-center justify-center gap-6 rounded-2xl border-4 p-12 text-center" style={{ borderColor: shelf.color }}>
          <img src="/logo.png" alt="" className="h-24" />
          <div className="font-mono text-8xl font-bold" style={{ color: shelf.color }}>{shelf.code}</div>
          <div className="font-serif text-4xl font-semibold text-brand-800">{shelf.name}</div>
          {shelf.location && <div className="text-lg text-slate-600">{shelf.location}</div>}
        </div>
      </PrintPortal>
    </div>
  )
}
