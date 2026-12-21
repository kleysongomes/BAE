import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { limit, orderBy, query } from 'firebase/firestore'
import { ArrowLeftRight, RotateCw, Search, Undo2 } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { useLibrary, useStaffData } from '../../lib/library'
import { useNow, useQuery } from '../../lib/hooks'
import { col, payFine, renewLoan, returnCopy, waiveFine } from '../../lib/db'
import { displayTitle, fmtDate, fmtMoney, isOverdue, lateDays, loanFine, matches, pendingFine, relativeDue, toDate } from '../../lib/format'
import type { Loan } from '../../lib/types'
import { Badge, Button, Card, CodeTag, Empty, LoanStatusBadge, PageHeader, Spinner, Tabs } from '../../components/ui'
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
                              onClick={() => staffRef && void run(l.id + 'r', () => renewLoan(l, settings, staffRef), 'Empréstimo renovado.')}>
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
      {f === 'multas' && <p className="mt-3 text-xs text-slate-500">Multas de livros ainda não devolvidos continuam crescendo e só podem ser recebidas na devolução.</p>}
    </div>
  )
}
