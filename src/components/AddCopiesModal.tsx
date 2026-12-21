import { useState } from 'react'
import { addCopies } from '../lib/db'
import { useLibrary } from '../lib/library'
import type { Acervo } from '../lib/types'
import { Button, Field, Modal } from './ui'
import { useToast } from './toast'

/** Adiciona exemplares a um título existente (acervo novo com código gerado, ou códigos legados). */
export function AddCopiesModal({ open, onClose, titleId, initialShelfId = '', onAdded }: {
  open: boolean
  onClose: () => void
  titleId: string
  initialShelfId?: string
  /** Chamado depois de adicionar, com os códigos criados e a prateleira escolhida. */
  onAdded?: (codes: string[], shelfId: string) => void
}) {
  const { titlesById, shelves, settings } = useLibrary()
  const [acervo, setAcervo] = useState<Acervo>('novo')
  const [qty, setQty] = useState(1)
  const [codes, setCodes] = useState('')
  const [shelfId, setShelfId] = useState(initialShelfId)
  const [busy, setBusy] = useState(false)
  const [lastOpen, setLastOpen] = useState(false)
  const toast = useToast()
  const title = titlesById.get(titleId)

  if (open !== lastOpen) {
    setLastOpen(open)
    if (open) setShelfId(initialShelfId)
  }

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
      onAdded?.(created, shelfId)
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
