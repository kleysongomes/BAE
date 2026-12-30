import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { query, where } from 'firebase/firestore'
import { Check, ClipboardList, PackageCheck, X } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { useLibrary, useStaffData } from '../../lib/library'
import { useNow, useQuery } from '../../lib/hooks'
import { approveRequest, cancelLoanByStaff, col, rejectRequest } from '../../lib/db'
import { borrowBlock, displayTitle, fmtDateTime, fmtPhone, toDate } from '../../lib/format'
import type { Copy, Loan } from '../../lib/types'
import { Badge, Button, Card, CodeTag, Empty, Field, Modal, PageHeader, Tabs } from '../../components/ui'
import { WhatsAppButton } from '../../components/staff'
import { useToast } from '../../components/toast'
import { fmtDeadline, pickupDeadline } from '../../lib/schedule'

type Tab = 'pendentes' | 'separados'

export default function Requests() {
  const { openLoans, unpaidLoans, membersById } = useStaffData()
  const { titlesById, settings } = useLibrary()
  const [tab, setTab] = useState<Tab>('pendentes')
  const [approving, setApproving] = useState<Loan | null>(null)
  const [refusing, setRefusing] = useState<{ loan: Loan; kind: 'recusar' | 'cancelar' } | null>(null)

  const pending = useMemo(() => openLoans.filter((l) => l.status === 'solicitado').sort((a, b) => a.requestedAt.toMillis() - b.requestedAt.toMillis()), [openLoans])
  const ready = useMemo(() => openLoans.filter((l) => l.status === 'separado').sort((a, b) => (toDate(a.pickupBy)?.getTime() ?? 0) - (toDate(b.pickupBy)?.getTime() ?? 0)), [openLoans])
  const blocks = useMemo(() => {
    const byMember = new Map<string, Loan[]>()
    for (const l of [...openLoans, ...unpaidLoans]) byMember.set(l.memberId, [...(byMember.get(l.memberId) ?? []), l])
    return new Map([...byMember].map(([id, loans]) => [id, borrowBlock(membersById.get(id)?.status, loans, settings.maxActiveLoans)]))
  }, [openLoans, unpaidLoans, membersById, settings.maxActiveLoans])
  const list = tab === 'pendentes' ? pending : ready

  return (
    <div>
      <PageHeader title="Pedidos" subtitle="Aprove os pedidos feitos pelo site, separe o exemplar e avise o leitor." />
      <div className="mb-4">
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          items={[
            { value: 'pendentes', label: 'Aguardando aprovação', count: pending.length },
            { value: 'separados', label: 'Separados p/ retirada', count: ready.length },
          ]}
        />
      </div>
      <Card className="overflow-hidden">
        {list.length === 0 ? (
          <Empty icon={<ClipboardList className="size-8" />} title={tab === 'pendentes' ? 'Nenhum pedido aguardando' : 'Nenhuma reserva separada'} />
        ) : (
          <ul>
            {list.map((l) => {
              const t = titlesById.get(l.titleId)
              const block = l.status === 'solicitado' ? blocks.get(l.memberId) : ''
              const expired = l.status === 'separado' && (toDate(l.pickupBy)?.getTime() ?? Infinity) < Date.now()
              return (
                <li key={l.id} className="flex flex-wrap items-center gap-4 border-b border-pearl-100 px-4 py-4 last:border-0">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/admin/acervo/${l.titleId}`} className="font-semibold hover:text-brand-600">{displayTitle(l.titleName)}</Link>
                      {l.status === 'solicitado' && (t?.available ? <Badge tone="green">{t.available} disponível(is)</Badge> : <Badge tone="red">Sem exemplar livre</Badge>)}
                      {l.copyCode && <CodeTag code={l.copyCode} legacy={l.acervo === 'antigo'} />}
                      {expired && <Badge tone="red">Prazo de retirada vencido</Badge>}
                    </div>
                    <div className="mt-0.5 text-sm text-slate-600">
                      <Link to={`/admin/leitores/${l.memberId}`} className="hover:underline">{l.memberName}</Link>
                      {l.memberPhone && <> · {fmtPhone(l.memberPhone)}</>}
                    </div>
                    <div className="text-xs text-slate-500">
                      {l.status === 'solicitado' ? `Pedido em ${fmtDateTime(l.requestedAt)}` : `Separado por ${l.attendantName} · retirar até ${fmtDeadline(toDate(l.pickupBy))}`}
                    </div>
                    {block && <div className="mt-1 text-xs font-semibold text-red-600">Bloqueado para empréstimo: {block}</div>}
                    {l.requestNote && <div className="mt-1 rounded-lg bg-gold-50 px-2 py-1 text-xs text-gold-700">“{l.requestNote}”</div>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {l.status === 'solicitado' ? (
                      <>
                        <Button size="sm" variant="ghost" icon={<X className="size-4" />} onClick={() => setRefusing({ loan: l, kind: 'recusar' })}>Recusar</Button>
                        <Button size="sm" icon={<Check className="size-4" />} onClick={() => setApproving(l)} disabled={!t?.available || !!block}>Aprovar e separar</Button>
                      </>
                    ) : (
                      <>
                        <WhatsAppButton loan={l} />
                        <Button size="sm" variant="ghost" onClick={() => setRefusing({ loan: l, kind: 'cancelar' })}>Cancelar reserva</Button>
                        <Link to="/admin/atendimento"><Button size="sm" variant="gold" icon={<PackageCheck className="size-4" />}>Entregar</Button></Link>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
      <ApproveModal loan={approving} onClose={() => setApproving(null)} />
      <RefuseModal data={refusing} onClose={() => setRefusing(null)} />
    </div>
  )
}

function ApproveModal({ loan, onClose }: { loan: Loan | null; onClose: () => void }) {
  const { staffRef } = useAuth()
  const { settings, shelvesById } = useLibrary()
  const now = useNow()
  const copies = useQuery<Copy>(loan ? query(col.copies, where('titleId', '==', loan.titleId), where('status', '==', 'disponivel')) : null, [loan?.id])
  const [copyId, setCopyId] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  const submit = async () => {
    if (!loan || !staffRef) return
    setBusy(true)
    try {
      await approveRequest(loan.id, settings, staffRef, copyId || copies.data[0]?.id)
      toast.success('Pedido aprovado e exemplar reservado. Avise o leitor!')
      setCopyId('')
      onClose()
    } catch (e) {
      toast.fail(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={!!loan}
      onClose={onClose}
      title="Aprovar pedido"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={submit} loading={busy} disabled={!copies.data.length}>Aprovar e reservar</Button></>}
    >
      {loan && (
        <>
          <p className="text-slate-700"><strong>{loan.memberName}</strong> pediu <strong>{displayTitle(loan.titleName)}</strong>.</p>
          <Field label="Exemplar a separar" className="mt-4" hint={`O leitor poderá retirar até ${fmtDeadline(pickupDeadline(now, settings.openingHours, settings.pickupDays))}. O exemplar fica reservado até lá.`}>
            <select className="input" value={copyId || copies.data[0]?.id || ''} onChange={(e) => setCopyId(e.target.value)}>
              {copies.data.map((c) => {
                const s = c.shelfId ? shelvesById.get(c.shelfId) : null
                return (
                  <option key={c.id} value={c.id}>
                    {c.code || c.legacyCode} {c.acervo === 'antigo' ? '(antigo)' : ''} {s ? `— ${s.code} ${s.name}` : '— sem prateleira'}
                  </option>
                )
              })}
            </select>
          </Field>
        </>
      )}
    </Modal>
  )
}

function RefuseModal({ data, onClose }: { data: { loan: Loan; kind: 'recusar' | 'cancelar' } | null; onClose: () => void }) {
  const { staffRef } = useAuth()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const submit = async () => {
    if (!data || !staffRef) return
    setBusy(true)
    try {
      if (data.kind === 'recusar') await rejectRequest(data.loan.id, note, staffRef)
      else await cancelLoanByStaff(data.loan.id, note, staffRef)
      toast.success(data.kind === 'recusar' ? 'Pedido recusado.' : 'Reserva cancelada e exemplar liberado.')
      setNote('')
      onClose()
    } catch (e) {
      toast.fail(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={!!data}
      onClose={onClose}
      title={data?.kind === 'recusar' ? 'Recusar pedido' : 'Cancelar reserva'}
      footer={<><Button variant="ghost" onClick={onClose}>Voltar</Button><Button variant="danger" onClick={submit} loading={busy}>Confirmar</Button></>}
    >
      <Field label="Motivo (o leitor verá esta mensagem)">
        <textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={data?.kind === 'cancelar' ? 'Ex.: não retirado no prazo' : 'Ex.: possui livros em atraso'} />
      </Field>
    </Modal>
  )
}
