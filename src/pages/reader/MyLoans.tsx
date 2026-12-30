import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { query, where } from 'firebase/firestore'
import { AlarmClock, BookCheck, BookOpen, CircleDollarSign, Download, Hourglass, PackageCheck, Trash2 } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { useLibrary } from '../../lib/library'
import { useNow, useQuery } from '../../lib/hooks'
import { cancelOwnRequest, col } from '../../lib/db'
import { daysBetween, displayTitle, fmtDate, fmtMoney, isOverdue, lateDays, loanFine, pendingFine, relativeDue, toDate } from '../../lib/format'
import type { Loan } from '../../lib/types'
import { Alert, BookCover, Button, Card, CodeTag, Empty, LoanStatusBadge, PageHeader, Spinner, StatCard, cx } from '../../components/ui'
import { useToast } from '../../components/toast'
import { OpeningHours, PickupWhen } from '../../components/schedule'
import { fmtDeadline, pickupDeadline } from '../../lib/schedule'
import { downloadedToBook, removeDownload, useDownloads, type DownloadedBook } from '../../lib/pdfLibrary'
import { FreeCover, freeBookPath } from './FreeBooks'

export default function MyLoans() {
  const { user, member } = useAuth()
  const { titlesById, settings } = useLibrary()
  const now = useNow()
  const toast = useToast()
  const [busyId, setBusyId] = useState('')
  const loans = useQuery<Loan>(user ? query(col.loans, where('memberId', '==', user.uid)) : null, [user?.uid])

  const g = useMemo(() => {
    // ordenado aqui (sem orderBy na consulta: dispensa índice composto no Firestore)
    const l = [...loans.data].sort((a, b) => (b.requestedAt?.toMillis() ?? 0) - (a.requestedAt?.toMillis() ?? 0))
    return {
      withMe: l.filter((x) => x.status === 'emprestado').sort((a, b) => (toDate(a.dueDate)?.getTime() ?? 0) - (toDate(b.dueDate)?.getTime() ?? 0)),
      ready: l.filter((x) => x.status === 'separado'),
      waiting: l.filter((x) => x.status === 'solicitado'),
      history: l.filter((x) => ['devolvido', 'cancelado', 'recusado'].includes(x.status)),
      fines: l.reduce((s, x) => s + pendingFine(x, now), 0),
    }
  }, [loans.data, now])

  if (loans.loading) return <Spinner />

  const cancel = async (l: Loan) => {
    setBusyId(l.id)
    try {
      await cancelOwnRequest(l.id)
      toast.success('Pedido cancelado.')
    } catch (e) {
      toast.fail(e)
    } finally {
      setBusyId('')
    }
  }

  const overdueCount = g.withMe.filter((l) => isOverdue(l, now)).length

  return (
    <div>
      <PageHeader title={`Olá, ${member?.name.split(' ')[0] ?? ''}!`} subtitle="Acompanhe seus pedidos, prazos de devolução e multas." />

      {member?.status === 'bloqueado' && <div className="mb-4"><Alert tone="red">Seu cadastro está bloqueado para novos empréstimos. Procure a equipe da biblioteca.</Alert></div>}
      {overdueCount > 0 && (
        <div className="mb-4">
          <Alert tone="red" icon={<AlarmClock className="size-4" />}>
            Você tem {overdueCount} livro(s) em atraso. Devolva o quanto antes — a multa é de {fmtMoney(settings.finePerDay)} por dia. Até regularizar, você não pode pedir outro livro.
          </Alert>
        </div>
      )}
      {overdueCount === 0 && g.fines > 0 && (
        <div className="mb-4">
          <Alert tone="red" icon={<CircleDollarSign className="size-4" />}>
            Você tem multa pendente de {fmtMoney(g.fines)}. Pague na biblioteca para poder pedir outro livro.
          </Alert>
        </div>
      )}

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Comigo" value={g.withMe.length} icon={<BookOpen className="size-5" />} />
        <StatCard label="Prontos p/ retirar" value={g.ready.length} icon={<PackageCheck className="size-5" />} tone="purple" />
        <StatCard label="Aguardando" value={g.waiting.length} icon={<Hourglass className="size-5" />} tone="gold" />
        <StatCard label="Multas pendentes" value={fmtMoney(g.fines)} icon={<CircleDollarSign className="size-5" />} tone={g.fines > 0 ? 'red' : 'green'} />
      </div>

      {loans.data.length === 0 && (
        <Card>
          <Empty icon={<BookCheck className="size-8" />} title="Você ainda não pegou nenhum livro">
            Explore o <Link to="/" className="font-medium text-brand-600 underline">catálogo</Link> e faça seu primeiro pedido.
          </Empty>
        </Card>
      )}

      {g.ready.length > 0 && (
        <Section title="Prontos para retirada">
          {g.ready.map((l) => (
            <LoanCard key={l.id} loan={l} coverUrl={titlesById.get(l.titleId)?.coverUrl}>
              <Alert tone="blue" icon={<PackageCheck className="size-4" />}>
                <span className="block">Separado para você!</span>
                <PickupWhen deadline={l.pickupBy} />
              </Alert>
            </LoanCard>
          ))}
        </Section>
      )}

      {g.withMe.length > 0 && (
        <Section title="Livros comigo">
          {g.withMe.map((l) => {
            const overdue = isOverdue(l, now)
            const start = toDate(l.checkoutAt) ?? now
            const due = toDate(l.dueDate) ?? now
            const total = Math.max(1, daysBetween(start, due))
            const pct = Math.min(100, Math.max(0, (daysBetween(start, now) / total) * 100))
            return (
              <LoanCard key={l.id} loan={l} coverUrl={titlesById.get(l.titleId)?.coverUrl} overdue={overdue}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span className="text-slate-600">Devolver até <strong className="text-slate-800">{fmtDate(l.dueDate)}</strong></span>
                  <span className={cx('font-semibold', overdue ? 'text-red-600' : daysBetween(now, due) <= 2 ? 'text-gold-600' : 'text-emerald-600')}>
                    {relativeDue(l.dueDate, now)}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-pearl-200">
                  <div className={cx('h-full rounded-full', overdue ? 'bg-red-500' : pct > 80 ? 'bg-gold-400' : 'bg-brand-400')} style={{ width: `${overdue ? 100 : pct}%` }} />
                </div>
                {overdue && (
                  <p className="mt-2 text-sm text-red-700">
                    {lateDays(l, now)} dia(s) de atraso · multa até agora: <strong>{fmtMoney(loanFine(l, now))}</strong>
                  </p>
                )}
                {l.renewals > 0 && <p className="mt-1 text-xs text-slate-500">Renovado {l.renewals}x</p>}
              </LoanCard>
            )
          })}
        </Section>
      )}

      {g.waiting.length > 0 && (
        <Section title="Aguardando aprovação">
          {g.waiting.map((l) => (
            <LoanCard key={l.id} loan={l} coverUrl={titlesById.get(l.titleId)?.coverUrl}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
                <span>
                  Pedido em {fmtDate(l.requestedAt)}
                  <span className="block text-xs text-slate-500">Se for aprovado agora, a retirada fica até {fmtDeadline(pickupDeadline(now, settings.openingHours, settings.pickupDays))}.</span>
                </span>
                <Button size="sm" variant="outline" loading={busyId === l.id} onClick={() => void cancel(l)}>Cancelar pedido</Button>
              </div>
            </LoanCard>
          ))}
        </Section>
      )}

      {user && <DownloadedSection uid={user.uid} />}

      {g.history.length > 0 && (
        <Section title="Histórico">
          <Card className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr><th>Livro</th><th>Retirada</th><th>Devolução</th><th>Situação</th><th className="text-right">Multa</th></tr>
              </thead>
              <tbody>
                {g.history.map((l) => (
                  <tr key={l.id}>
                    <td className="font-medium">{displayTitle(l.titleName)}</td>
                    <td>{fmtDate(l.checkoutAt)}</td>
                    <td>{fmtDate(l.returnedAt)}</td>
                    <td>
                      <LoanStatusBadge status={l.status} />
                      {l.decisionNote && <div className="mt-0.5 text-xs text-slate-500">{l.decisionNote}</div>}
                    </td>
                    <td className="text-right">
                      {l.fineAmount > 0 ? (
                        <span className={l.finePaid ? 'text-slate-500' : 'font-semibold text-red-600'}>
                          {fmtMoney(l.fineAmount)} {l.finePaid ? '(paga)' : '(pendente)'}
                        </span>
                      ) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </Section>
      )}

      <Card className="p-5">
        <h2 className="mb-2 font-semibold text-brand-800">Horário de atendimento da biblioteca</h2>
        <OpeningHours />
        <p className="mt-3 text-xs text-slate-500">Retiradas e devoluções são feitas nesses horários. Os prazos sempre caem num dia de atendimento.</p>
      </Card>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 font-serif text-2xl font-semibold">{title}</h2>
      <div className="grid gap-3 md:grid-cols-2">{children}</div>
    </section>
  )
}

function LoanCard({ loan, coverUrl, overdue, children }: { loan: Loan; coverUrl?: string; overdue?: boolean; children?: React.ReactNode }) {
  return (
    <Card className={cx('flex gap-4 p-4', overdue && 'border-red-200 bg-red-50/30')}>
      <Link to={`/livro/${loan.titleId}`} className="shrink-0">
        <BookCover title={loan.titleName} url={coverUrl} className="w-16" />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <Link to={`/livro/${loan.titleId}`} className="font-semibold text-slate-800 hover:text-brand-600">{displayTitle(loan.titleName)}</Link>
          <LoanStatusBadge status={loan.status} overdue={overdue} />
        </div>
        {loan.copyCode && <div className="mt-1"><CodeTag code={loan.copyCode} legacy={loan.acervo === 'antigo'} /></div>}
        <div className="mt-3">{children}</div>
      </div>
    </Card>
  )
}

/** Livros em PDF que a pessoa baixou pela página "Livros em PDF". */
function DownloadedSection({ uid }: { uid: string }) {
  const downloads = useDownloads(uid)
  const [removing, setRemoving] = useState('')
  const toast = useToast()
  const visible = downloads.data.filter((d) => !d.hidden)
  if (downloads.loading || !visible.length) return null

  const remove = async (d: DownloadedBook) => {
    setRemoving(d.id)
    try {
      await removeDownload(uid, d.id)
    } catch (e) {
      toast.fail(e)
    } finally {
      setRemoving('')
    }
  }

  return (
    <section className="mb-8">
      <h2 className="mb-3 font-serif text-2xl font-semibold">Livros em PDF baixados</h2>
      <div className="grid gap-3 md:grid-cols-2">
        {visible.map((d) => {
          const book = downloadedToBook(d)
          return (
            <Card key={d.id} className="flex gap-4 p-4">
              <Link to={freeBookPath(book)} state={{ book }} className="w-16 shrink-0">
                <FreeCover book={book} />
              </Link>
              <div className="min-w-0 flex-1">
                <Link to={freeBookPath(book)} state={{ book }} className="line-clamp-2 font-semibold text-slate-800 hover:text-brand-600">{d.title}</Link>
                {d.author && <div className="line-clamp-1 text-sm text-slate-500">{d.author}</div>}
                <div className="mt-1 text-xs text-slate-500">Baixado em {fmtDate(d.at)}{d.count && d.count > 1 ? ` · ${d.count} vezes` : ''}</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(d.pdfUrl || d.epubUrl) && (
                    <a href={d.pdfUrl || d.epubUrl || ''} target="_blank" rel="noopener noreferrer">
                      <Button size="sm" variant="outline" icon={<Download className="size-3.5" />}>Baixar de novo</Button>
                    </a>
                  )}
                  <Button size="sm" variant="ghost" loading={removing === d.id} icon={<Trash2 className="size-3.5" />} onClick={() => void remove(d)}>Tirar da lista</Button>
                </div>
              </div>
            </Card>
          )
        })}
      </div>
    </section>
  )
}
