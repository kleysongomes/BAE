import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { MapPin, Plus, Rows3 } from 'lucide-react'
import { useLibrary, useStaffData } from '../../lib/library'
import { saveShelf, type ShelfInput } from '../../lib/db'
import type { Copy, Shelf } from '../../lib/types'
import { Button, Card, Empty, Field, Modal, PageHeader } from '../../components/ui'
import { useToast } from '../../components/toast'

export const SHELF_COLORS = ['#2b5986', '#e2a72e', '#3b6e5a', '#8a3b2b', '#5b3a6e', '#2f4858', '#c98d1c', '#4f7fb3', '#7c5512', '#6b7280']

/** Lombadas coloridas representando os livros de uma prateleira. */
export function ShelfSpines({ copies, max = 40 }: { copies: Copy[]; max?: number }) {
  return (
    <div className="flex h-20 items-end gap-[3px] overflow-hidden rounded-t-md border-b-[6px] border-[#8b6a43] bg-gradient-to-b from-pearl-100 to-pearl-200 px-2 pt-2">
      {copies.slice(0, max).map((c) => {
        let h = 0
        for (const ch of c.titleName) h = (h * 31 + ch.charCodeAt(0)) >>> 0
        const color = SHELF_COLORS[h % SHELF_COLORS.length]
        const height = 60 + (h % 35)
        return (
          <div
            key={c.id}
            title={c.titleName}
            className="w-3 shrink-0 rounded-t-[2px] shadow-[inset_-2px_0_0_rgba(0,0,0,.15)]"
            style={{ background: color, height: `${height}%`, opacity: c.status === 'disponivel' ? 1 : 0.35 }}
          />
        )
      })}
      {copies.length > max && <div className="self-center pl-1 text-xs font-semibold text-slate-500">+{copies.length - max}</div>}
    </div>
  )
}

export default function Shelves() {
  const { shelves } = useLibrary()
  const { copies } = useStaffData()
  const [editing, setEditing] = useState<Shelf | 'new' | null>(null)

  const byShelf = useMemo(() => {
    const m = new Map<string, Copy[]>()
    copies.forEach((c) => {
      if (c.status === 'baixado') return
      const k = c.shelfId ?? '-'
      m.set(k, [...(m.get(k) ?? []), c])
    })
    m.forEach((arr) => arr.sort((a, b) => a.titleName.localeCompare(b.titleName)))
    return m
  }, [copies])

  const unassigned = byShelf.get('-') ?? []

  return (
    <div>
      <PageHeader
        title="Prateleiras"
        subtitle="Cadastre as estantes da biblioteca e vincule os livros para encontrá-los rapidamente."
        actions={<Button variant="gold" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>Nova prateleira</Button>}
      />
      {shelves.length === 0 ? (
        <Card>
          <Empty icon={<Rows3 className="size-8" />} title="Nenhuma prateleira cadastrada">
            Crie as prateleiras (ex.: A1 — Espírito de Profecia) e depois use o modo “Organizar” para ler os livros que estão nela.
          </Empty>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shelves.map((s) => {
            const list = byShelf.get(s.id) ?? []
            const avail = list.filter((c) => c.status === 'disponivel').length
            return (
              <Link key={s.id} to={`/admin/prateleiras/${s.id}`} className="card group overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md">
                <div className="flex items-start gap-3 p-4">
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-bold text-white" style={{ background: s.color }}>
                    {s.code}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-800 group-hover:text-brand-600">{s.name}</div>
                    {s.location && <div className="flex items-center gap-1 text-xs text-slate-500"><MapPin className="size-3" />{s.location}</div>}
                    <div className="mt-1 text-xs text-slate-500">{list.length} livro(s) · {avail} disponível(is)</div>
                  </div>
                </div>
                <ShelfSpines copies={list} />
              </Link>
            )
          })}
        </div>
      )}
      {unassigned.length > 0 && (
        <p className="mt-6 text-sm text-slate-600">
          <strong>{unassigned.length}</strong> exemplar(es) ainda sem prateleira.{' '}
          <Link to="/admin/acervo?f=pendencias" className="font-medium text-brand-600 underline">Ver pendências</Link>
        </p>
      )}
      <ShelfFormModal shelf={editing} onClose={() => setEditing(null)} nextOrder={shelves.length + 1} />
    </div>
  )
}

export function ShelfFormModal({ shelf, onClose, nextOrder }: { shelf: Shelf | 'new' | null; onClose: () => void; nextOrder: number }) {
  const [form, setForm] = useState<ShelfInput>({ code: '', name: '', description: '', location: '', color: SHELF_COLORS[0], order: 1 })
  const [last, setLast] = useState<Shelf | 'new' | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  if (shelf !== last) {
    setLast(shelf)
    if (shelf === 'new') setForm({ code: '', name: '', description: '', location: '', color: SHELF_COLORS[(nextOrder - 1) % SHELF_COLORS.length], order: nextOrder })
    else if (shelf) setForm({ code: shelf.code, name: shelf.name, description: shelf.description ?? '', location: shelf.location ?? '', color: shelf.color, order: shelf.order })
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await saveShelf(form, shelf && shelf !== 'new' ? shelf.id : undefined)
      toast.success('Prateleira salva.')
      onClose()
    } catch (err) {
      toast.fail(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={!!shelf} onClose={onClose} title={shelf === 'new' ? 'Nova prateleira' : 'Editar prateleira'}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-[110px_1fr] gap-4">
          <Field label="Código"><input className="input font-mono uppercase" required maxLength={8} placeholder="A1" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
          <Field label="Nome"><input className="input" required placeholder="Espírito de Profecia" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        </div>
        <Field label="Localização"><input className="input" placeholder="Ex.: Estante 1, lado esquerdo, 2ª prateleira" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></Field>
        <Field label="Descrição"><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <div className="grid grid-cols-[1fr_110px] gap-4">
          <Field label="Cor">
            <div className="flex flex-wrap gap-2">
              {SHELF_COLORS.map((c) => (
                <button type="button" key={c} onClick={() => setForm({ ...form, color: c })} className="size-8 rounded-full ring-offset-2 transition" style={{ background: c, boxShadow: form.color === c ? `0 0 0 2px white, 0 0 0 4px ${c}` : undefined }} aria-label={c} />
              ))}
            </div>
          </Field>
          <Field label="Ordem"><input className="input" type="number" value={form.order} onChange={(e) => setForm({ ...form, order: Number(e.target.value) })} /></Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Salvar</Button>
        </div>
      </form>
    </Modal>
  )
}
