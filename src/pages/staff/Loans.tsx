import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { limit, orderBy, query } from 'firebase/firestore'
import { AlertTriangle, ArrowLeftRight, RotateCw, Search, Undo2 } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { useLibrary, useStaffData } from '../../lib/library'
import { useNow, useQuery } from '../../lib/hooks'
import { col, payFine, renewLoan, returnCopy, waiveFine } from '../../lib/db'
import { displayTitle, fmtDate, fmtMoney, isOverdue, lateDays, loanFine, matches, pendingFine, relativeDue, renewalFineText, toDate } from '../../lib/format'
import type { Loan } from '../../lib/types'
import { Alert, Badge, Button, Card, CodeTag, Empty, LoanStatusBadge, Modal, PageHeader, Spinner, Tabs } from '../../components/ui'
import { WhatsAppButton } from '../../components/staff'
import { useToast } from '../../components/toast'

type F = 'andamento' | 'atrasados' | 'multas' | 'historico'

export default function Loans() {
  const [params, setParams] = useSearchParams()
  const f = (params.get('f') as F) || 'andamento'
  const { openLoans, unpaidLoans } = useStaffData()
  const { settings } = useLibrary()
  const { staffRef } = useAuth()
  const now = useNow()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState('')
  const [renewing, setRenewing] = useState<Loan | null>(null)
  const history = useQuery<Loan>(f === 'historico' ? query(col.loans, orderBy('requestedAt', 'desc'), limit(300)) : null, [f])

  const borrowed = useMemo(() => openLoans.filter((l) => l.status === 'emprestado'), [openLoans])
  const overdue = useMemo(() => borrowed.filter((l) => isOverdue(l, now)), [borrowed, now])
  const withFines = useMemo(() => [...overdue, ...unpaidLoans].filter((l) => pendingFine(l, now) > 0), [overdue, unpaidLoans, now])

  const base = f === 'andamento' ? borrowed : f === 'atrasados' ? overdue : f === 'multas' ? withFines : history.data
  const list = base
    .filter((l) => matches(`${l.titleName} ${l.memberName} ${l.copyCode ?? ''}`, q))
    .sort((a, b) =>
      f === 'historico' ? 0 : (toDate(a.dueDate)?.getTime() ?? 0) - (toDate(b.dueDate)?.getTime() ?? 0),
    )

  const run = async (id: string, fn: () => Promise<unknown>, msg: string) => {
    setBusy(id)
    try {
      await fn()
      toast.success(msg)
    } catch (e) {
      toast.fail(e)
    } finally {
      setBusy('')
    }
  }

  const renew = async (l: Loan, lateFine?: 'paga' | 'perdoada') => {
    if (!staffRef) return
    await run(l.id + 'r', () => renewLoan(l, settings, staffRef, lateFine), lateFine ? `Empréstimo renovado. Multa ${lateFine}.` : 'Empréstimo renovado.')
    setRenewing(null)
  }

  const totalFines = withFines.reduce((s, l) => s + pendingFine(l, now), 0)

  return (
    <div>
      <PageHeader title="Empréstimos" subtitle="Acompanhe prazos, renove, registre devoluções e receba multas." />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs<F>
          value={f}
          onChange={(v) => setParams(v === 'andamento' ? {} : { f: v })}
          items={[
            { value: 'andamento', label: 'Em andamento', count: borrowed.length },
            { value: 'atrasados', label: 'Atrasados', count: overdue.length },
            { value: 'multas', label: 'Multas pendentes', count: withFines.length },
            { value: 'historico', label: 'Histórico' },
          ]}
        />
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Buscar livro, leitor ou código" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {f === 'multas' && totalFines > 0 && (
        <p className="mb-3 text-sm text-slate-600">Total a receber: <strong className="text-red-600">{fmtMoney(totalFines)}</strong></p>
      )}

      <Card className="overflow-hidden">
        {f === 'historico' && history.loading ? (
          <Spinner />
        ) : list.length === 0 ? (
          <Empty icon={<ArrowLeftRight className="size-8" />} title="Nada por aqui" />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Livro</th>
                  <th>Leitor</th>
                  <th>Retirada</th>
                  <th>Prazo</th>
                  {(f === 'historico' || f === 'multas') && <th>Devolução</th>}
                  <th>Situação</th>
                  <th className="text-right">Multa</th>
                  <th className="text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {list.map((l) => {
                  const od = isOverdue(l, now)
                  const fine = loanFine(l, now)
                  return (
                    <tr key={l.id}>
                      <td>
                        <div className="font-medium">{displayTitle(l.titleName)}</div>
                        {l.copyCode && <CodeTag code={l.copyCode} legacy={l.acervo === 'antigo'} />}
                      </td>
                      <td><Link to={`/admin/leitores/${l.memberId}`} className="hover:text-brand-600 hover:underline">{l.memberName}</Link></td>
                      <td className="whitespace-nowrap">{fmtDate(l.checkoutAt)}</td>
                      <td className="whitespace-nowrap">
                        {fmtDate(l.dueDate)}
                        {l.status === 'emprestado' && <div className={od ? 'text-xs font-semibold text-red-600' : 'text-xs text-slate-500'}>{relativeDue(l.dueDate, now)}</div>}
                        {l.renewals > 0 && <Badge className="mt-0.5">renovado {l.renewals}x</Badge>}
                        {l.renewalFine && <div className="text-xs whitespace-normal text-slate-500">{renewalFineText(l)}</div>}
                      </td>
                      {(f === 'historico' || f === 'multas') && (
                        <td className="whitespace-nowrap">
                          {l.returnedAt ? (
                            <>
                              {fmtDate(l.returnedAt)}
                              <div className={lateDays(l, now) > 0 ? 'text-xs font-semibold text-red-600' : 'text-xs text-emerald-600'}>
                                {lateDays(l, now) > 0 ? `${lateDays(l, now)} dia(s) de atraso` : 'no prazo'}
                              </div>
                            </>
                          ) : l.closedAt && l.status !== 'emprestado' ? (
                            <span className="text-xs text-slate-400">encerrado {fmtDate(l.closedAt)}</span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      )}
                      <td><LoanStatusBadge status={l.status} overdue={od} /></td>
                      <td className="text-right whitespace-nowrap">
                        {fine > 0 ? (
                          <>
                            <div className={l.finePaid ? 'text-slate-500' : 'font-semibold text-red-600'}>{fmtMoney(fine)}</div>
                            <div className="text-xs text-slate-500">{lateDays(l, now)}d {l.finePaid ? '· paga' : ''}</div>
                          </>
                        ) : '—'}
                      </td>
                      <td>
                        <div className="flex justify-end gap-1.5">
                          {l.status === 'emprestado' && <WhatsAppButton loan={l} />}
                          {l.status === 'emprestado' && l.renewals < settings.maxRenewals && (
                            <Button size="sm" variant="outline" icon={<RotateCw className="size-3.5" />} loading={busy === l.id + 'r'}
                              onClick={() => (fine > 0 ? setRenewing(l) : void renew(l))}>
                              Renovar
                            </Button>
                          )}
                          {l.status === 'emprestado' && l.copyId && (
                            <Button size="sm" variant="outline" icon={<Undo2 className="size-3.5" />} loading={busy === l.id + 'd'}
                              onClick={() => staffRef && void run(l.id + 'd', () => returnCopy(l.copyId!, staffRef), 'Devolução registrada.')}>
                              Devolver
                            </Button>
                          )}
                          {l.status === 'devolvido' && !l.finePaid && l.fineAmount > 0 && (
                            <>
                              <Button size="sm" variant="ghost" loading={busy === l.id + 'i'}
                                onClick={() => staffRef && confirm('Isentar esta multa?') && void run(l.id + 'i', () => waiveFine(l.id, staffRef), 'Multa isentada.')}>
                                Isentar
                              </Button>
                              <Button size="sm" variant="success" loading={busy === l.id + 'p'}
                                onClick={() => staffRef && void run(l.id + 'p', () => payFine(l.id, staffRef), 'Multa recebida.')}>
                                Receber
                              </Button>
                            </>
                          )}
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
      {f === 'multas' && <p className="mt-3 text-xs text-slate-500">Multas de livros ainda não devolvidos continuam crescendo e só podem ser recebidas na devolução ou na renovação.</p>}
      <LateRenewModal loan={renewing} busy={!!busy} onClose={() => setRenewing(null)} onRenew={renew} />
    </div>
  )
}

/** Renovar um livro atrasado zera a multa: o bibliotecário combina com o leitor e decide. */
function LateRenewModal({ loan, busy, onClose, onRenew }: {
  loan: Loan | null
  busy: boolean
  onClose: () => void
  onRenew: (l: Loan, lateFine: 'paga' | 'perdoada') => Promise<void>
}) {
  return (
    <Modal
      open={!!loan}
      onClose={onClose}
      title="Renovar livro em atraso"
      footer={loan && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Não renovar</Button>
          <Button variant="outline" onClick={() => void onRenew(loan, 'perdoada')} disabled={busy}>Perdoar multa e renovar</Button>
          <Button variant="success" onClick={() => void onRenew(loan, 'paga')} disabled={busy}>Multa paga, renovar</Button>
        </div>
      )}
    >
      {loan && (
        <>
          <p className="text-slate-700">
            <strong>{loan.memberName}</strong> está com <strong>{displayTitle(loan.titleName)}</strong> há {lateDays(loan)} dia(s) em atraso.
          </p>
          <div className="mt-3">
            <Alert tone="gold" icon={<AlertTriangle className="size-4" />}>
              Ao renovar, a multa de <strong>{fmtMoney(loanFine(loan))}</strong> será zerada. Se possível, combine antes com o leitor se ele vai pagar.
            </Alert>
          </div>
          <p className="mt-3 text-sm text-slate-600">A decisão fica registrada no empréstimo, com o seu nome.</p>
        </>
      )}
    </Modal>
  )
}
