import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router'
import { AlarmClock, ArrowLeftRight, FileSpreadsheet, UsersRound, BookPlus, CircleDollarSign, ClipboardList, Library, PackageCheck, ScanBarcode, Users } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { useLibrary, useStaffData } from '../../lib/library'
import { useNow } from '../../lib/hooks'
import { daysBetween, displayTitle, fmtDate, fmtMoney, isOverdue, lateDays, loanFine, pendingFine, toDate } from '../../lib/format'
import { Alert, Button, Card, Empty, PageHeader, Spinner, StatCard } from '../../components/ui'
import { WhatsAppButton } from '../../components/staff'

export default function Dashboard() {
  const { member, isAdmin } = useAuth()
  const { titles } = useLibrary()
  const { openLoans, unpaidLoans, copies, members, duplicates, loading } = useStaffData()
  const now = useNow()
  const navigate = useNavigate()

  const s = useMemo(() => {
    const borrowed = openLoans.filter((l) => l.status === 'emprestado')
    const overdue = borrowed.filter((l) => isOverdue(l, now)).sort((a, b) => lateDays(b, now) - lateDays(a, now))
    const dueSoon = borrowed
      .filter((l) => !isOverdue(l, now) && daysBetween(now, toDate(l.dueDate)!) <= 3)
      .sort((a, b) => toDate(a.dueDate)!.getTime() - toDate(b.dueDate)!.getTime())
    const requests = openLoans.filter((l) => l.status === 'solicitado').sort((a, b) => a.requestedAt.toMillis() - b.requestedAt.toMillis())
    const ready = openLoans.filter((l) => l.status === 'separado')
    const fines = [...openLoans, ...unpaidLoans].reduce((sum, l) => sum + pendingFine(l, now), 0)
    const legacy = copies.filter((c) => c.acervo === 'antigo' && c.status !== 'baixado').length
    const active = copies.filter((c) => c.status !== 'baixado').length
    const noCode = copies.filter((c) => !c.code && !c.legacyCode).length
    const noShelf = copies.filter((c) => !c.shelfId && c.status !== 'baixado').length
    const pendingCopies = copies.filter((c) => c.status !== 'baixado' && ((!c.code && !c.legacyCode) || !c.shelfId)).length
    return { borrowed, overdue, dueSoon, requests, ready, fines, legacy, active, noCode, noShelf, pendingCopies }
  }, [openLoans, unpaidLoans, copies, now])

  if (loading) return <Spinner />

  const hour = now.getHours()
  const greet = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite'

  return (
    <div>
      <PageHeader
        title={`${greet}, ${member?.name.split(' ')[0]}!`}
        subtitle={now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        actions={
          <>
            <Link to="/admin/acervo?novo=1"><Button variant="outline" icon={<BookPlus className="size-4" />}>Cadastrar livro</Button></Link>
            <Link to="/admin/atendimento"><Button variant="gold" icon={<ScanBarcode className="size-4" />}>Atendimento</Button></Link>
          </>
        }
      />
      {isAdmin && titles.length === 0 && (
        <div className="mb-6">
          <Alert tone="blue" icon={<FileSpreadsheet className="size-4" />}>
            <span className="font-semibold">O acervo está vazio.</span> Faça a carga inicial a partir da planilha da biblioteca.{' '}
            <Link to="/admin/importar" className="font-semibold underline">Importar planilha</Link>
          </Alert>
        </div>
      )}
      {duplicates.length > 0 && (
        <div className="mb-6">
          <Alert tone="gold" icon={<UsersRound className="size-4" />}>
            <span className="font-semibold">{duplicates.length === 1 ? '1 possível cadastro duplicado' : `${duplicates.length} possíveis cadastros duplicados`}</span>
            {' '}— leitores que se cadastraram no site e já tinham ficha no balcão.{' '}
            <Link to="/admin/leitores?f=duplicados" className="font-semibold underline">Revisar e juntar</Link>
          </Alert>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Emprestados agora" value={s.borrowed.length} icon={<ArrowLeftRight className="size-5" />} onClick={() => navigate('/admin/emprestimos')} />
        <StatCard label="Em atraso" value={s.overdue.length} icon={<AlarmClock className="size-5" />} tone="red" onClick={() => navigate('/admin/emprestimos?f=atrasados')} />
        <StatCard label="Pedidos pendentes" value={s.requests.length} icon={<ClipboardList className="size-5" />} tone="gold" hint={s.ready.length ? `${s.ready.length} aguardando retirada` : undefined} onClick={() => navigate('/admin/pedidos')} />
        <StatCard label="Multas a receber" value={fmtMoney(s.fines)} icon={<CircleDollarSign className="size-5" />} tone="purple" onClick={() => navigate('/admin/emprestimos?f=multas')} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Títulos" value={titles.length} icon={<Library className="size-5" />} tone="green" onClick={() => navigate('/admin/acervo')} />
        <StatCard label="Exemplares" value={s.active} icon={<Library className="size-5" />} tone="green" hint={`${s.legacy} no acervo antigo · ${s.active - s.legacy} no novo`} />
        <StatCard label="Leitores" value={members.length} icon={<Users className="size-5" />} tone="blue" onClick={() => navigate('/admin/leitores')} />
        <StatCard
          label="Pendências do acervo"
          value={s.pendingCopies}
          icon={<PackageCheck className="size-5" />}
          tone="gold"
          hint={`exemplares · ${s.noCode} sem código · ${s.noShelf} sem prateleira`}
          onClick={() => navigate('/admin/acervo?f=pendencias')}
        />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-pearl-200 px-4 py-3">
            <h2 className="font-semibold">Em atraso</h2>
            <Link to="/admin/emprestimos?f=atrasados" className="text-sm text-brand-600 hover:underline">Ver todos</Link>
          </div>
          {s.overdue.length === 0 ? (
            <Empty title="Nenhum atraso 🎉">Todos os livros estão dentro do prazo.</Empty>
          ) : (
            <ul>
              {s.overdue.slice(0, 6).map((l) => (
                <li key={l.id} className="flex items-center gap-3 border-b border-pearl-100 px-4 py-3 last:border-0">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{displayTitle(l.titleName)}</div>
                    <div className="text-xs text-slate-500">
                      {l.memberName} · venceu {fmtDate(l.dueDate)} · <span className="font-semibold text-red-600">{lateDays(l, now)}d · {fmtMoney(loanFine(l, now))}</span>
                    </div>
                  </div>
                  <WhatsAppButton loan={l} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-pearl-200 px-4 py-3">
            <h2 className="font-semibold">Pedidos aguardando aprovação</h2>
            <Link to="/admin/pedidos" className="text-sm text-brand-600 hover:underline">Abrir pedidos</Link>
          </div>
          {s.requests.length === 0 ? (
            <Empty title="Nenhum pedido pendente" />
          ) : (
            <ul>
              {s.requests.slice(0, 6).map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-3 border-b border-pearl-100 px-4 py-3 last:border-0">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{displayTitle(l.titleName)}</div>
                    <div className="text-xs text-slate-500">{l.memberName} · {fmtDate(l.requestedAt)}</div>
                  </div>
                  <Link to="/admin/pedidos"><Button size="sm" variant="outline">Tratar</Button></Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="overflow-hidden lg:col-span-2">
          <div className="border-b border-pearl-200 px-4 py-3">
            <h2 className="font-semibold">Vencem nos próximos 3 dias</h2>
          </div>
          {s.dueSoon.length === 0 ? (
            <Empty title="Nada vencendo nos próximos dias" />
          ) : (
            <ul className="grid md:grid-cols-2">
              {s.dueSoon.map((l) => (
                <li key={l.id} className="flex items-center gap-3 border-b border-pearl-100 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{displayTitle(l.titleName)}</div>
                    <div className="text-xs text-slate-500">{l.memberName} · vence {fmtDate(l.dueDate)}</div>
                  </div>
                  <WhatsAppButton loan={l} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}
