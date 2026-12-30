import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { doc, getDoc } from 'firebase/firestore'
import {
  AlertTriangle, ArrowDownToLine, ArrowUpFromLine, BookCheck, CircleDollarSign, MapPin, PackageCheck, Printer, Search, Trash2, UserRound, X,
} from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { useLibrary, useStaffData } from '../../lib/library'
import { checkoutCopy, col, findCopyByCode, payFine, returnCopy, type ReturnResult } from '../../lib/db'
import { db } from '../../lib/firebase'
import { useNow } from '../../lib/hooks'
import { borrowBlock, displayTitle, fmtDate, fmtMoney, fmtPhone, heldLoans, isOverdue, loanFine, pendingFine, toDate } from '../../lib/format'
import type { Copy, Loan, Member } from '../../lib/types'
import { ScanInput, type ScanInputHandle } from '../../components/Barcode'
import { MemberPicker, Receipt, WhatsAppButton } from '../../components/staff'
import {
  AcervoBadge, Alert, Avatar, Badge, Button, Card, CodeTag, CopyStatusBadge, Empty, LoanStatusBadge, PageHeader, PrintPortal, Tabs,
} from '../../components/ui'
import { useToast } from '../../components/toast'
import { DuplicateAlert } from '../../components/duplicates'
import { fmtDeadline, returnDeadline } from '../../lib/schedule'

type Mode = 'emprestimo' | 'devolucao' | 'consulta'

export default function Circulation() {
  const [mode, setMode] = useState<Mode>('emprestimo')
  return (
    <div>
      <PageHeader title="Atendimento" subtitle="Use o leitor de código de barras, a câmera ou digite o código (novo ou antigo)." />
      <div className="mb-6">
        <Tabs<Mode>
          value={mode}
          onChange={setMode}
          items={[
            { value: 'emprestimo', label: <><ArrowUpFromLine className="size-4" /> Empréstimo</> },
            { value: 'devolucao', label: <><ArrowDownToLine className="size-4" /> Devolução</> },
            { value: 'consulta', label: <><Search className="size-4" /> Consultar livro</> },
          ]}
        />
      </div>
      {mode === 'emprestimo' && <CheckoutPanel />}
      {mode === 'devolucao' && <ReturnPanel />}
      {mode === 'consulta' && <LookupPanel />}
    </div>
  )
}

// ───────────────────────── Empréstimo ─────────────────────────

function CheckoutPanel() {
  const now = useNow()
  const { staffRef } = useAuth()
  const { settings, shelvesById } = useLibrary()
  const { openLoans, unpaidLoans, membersById } = useStaffData()
  const toast = useToast()
  const scanRef = useRef<ScanInputHandle>(null)
  const [memberId, setMemberId] = useState<string | null>(null)
  const [cart, setCart] = useState<Copy[]>([])
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ loans: Loan[]; member: Member } | null>(null)
  const member = memberId ? membersById.get(memberId) ?? null : null

  const status = useMemo(() => {
    if (!member) return null
    const mine = openLoans.filter((l) => l.memberId === member.id)
    const withMe = mine.filter((l) => l.status === 'emprestado')
    const ready = mine.filter((l) => l.status === 'separado')
    const overdue = withMe.filter((l) => isOverdue(l))
    const all = [...mine, ...unpaidLoans.filter((l) => l.memberId === member.id)]
    const fines = all.reduce((s, l) => s + pendingFine(l), 0)
    return { withMe, ready, overdue, fines, block: borrowBlock(member.status, all), held: heldLoans(mine) }
  }, [member, openLoans, unpaidLoans])

  const pick = (m: Member) => {
    setMemberId(m.id)
    setCart([])
    setDone(null)
    setTimeout(() => scanRef.current?.focus(), 50)
  }

  const onScan = async (code: string) => {
    if (!member) return
    const copy = await findCopyByCode(code)
    if (!copy) return toast.error(`Código ${code} não encontrado no acervo.`)
    if (cart.some((c) => c.id === copy.id)) return toast.info('Este exemplar já está na lista.')
    if (copy.status === 'reservado') {
      const reservedForMe = status?.ready.some((l) => l.copyId === copy.id)
      if (!reservedForMe) return toast.error(`“${displayTitle(copy.titleName)}” está reservado para outro leitor.`)
    } else if (copy.status !== 'disponivel') {
      return toast.error(`“${displayTitle(copy.titleName)}” não está disponível (${copy.status}).`)
    }
    setCart((c) => [...c, copy])
  }

  const deliverReserved = (l: Loan) => {
    const copyId = l.copyId
    if (!copyId || cart.some((c) => c.id === copyId)) return
    void getDoc(doc(col.copies, copyId)).then((s) => s.exists() && setCart((c) => [...c, { id: s.id, ...s.data() } as Copy]))
  }

  const confirm = async () => {
    if (!member || !staffRef || !cart.length) return
    setBusy(true)
    const ok: Loan[] = []
    for (const copy of cart) {
      try {
        ok.push(await checkoutCopy(member, copy.id, settings, staffRef))
      } catch (e) {
        toast.fail(e)
      }
    }
    setBusy(false)
    if (ok.length) {
      toast.success(`${ok.length} empréstimo(s) registrado(s).`)
      setDone({ loans: ok, member })
      setCart([])
    }
  }

  if (done) {
    return (
      <Card className="mx-auto max-w-2xl p-6 text-center">
        <div className="mx-auto mb-3 flex size-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
          <BookCheck className="size-7" />
        </div>
        <h2 className="font-serif text-2xl font-semibold">Empréstimo registrado!</h2>
        <p className="mt-1 text-slate-600">
          {done.loans.length} livro(s) para <strong>{done.member.name}</strong> · devolver até <strong>{fmtDate(done.loans[0].dueDate)}</strong>
        </p>
        <ul className="mx-auto mt-4 max-w-md space-y-1 text-left text-sm">
          {done.loans.map((l) => (
            <li key={l.id} className="flex items-center gap-2 rounded-lg bg-pearl-50 px-3 py-2">
              <CodeTag code={l.copyCode} legacy={l.acervo === 'antigo'} /> {displayTitle(l.titleName)}
            </li>
          ))}
        </ul>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button variant="outline" icon={<Printer className="size-4" />} onClick={() => window.print()}>Imprimir comprovante</Button>
          <WhatsAppButton loan={done.loans[0]} size="md" />
          <Button onClick={() => { setDone(null); setMemberId(null) }}>Novo atendimento</Button>
        </div>
        <PrintPortal>
          <Receipt loans={done.loans} member={done.member} attendant={staffRef?.name ?? ''} />
        </PrintPortal>
      </Card>
    )
  }

  if (!member || !status) {
    return (
      <Card className="mx-auto max-w-2xl p-6">
        <div className="mb-3 flex items-center gap-2 font-semibold text-brand-800">
          <UserRound className="size-5 text-gold-500" /> 1. Quem vai levar o livro?
        </div>
        <MemberPicker onPick={pick} autoFocus />
      </Card>
    )
  }

  // Reserva deste leitor já está na contagem: só os outros livros da lista somam
  const extra = cart.filter((c) => !status.ready.some((l) => l.copyId === c.id)).length
  const overLimit = status.held.length + extra > settings.maxActiveLoans

  return (
    <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
      <Card className="h-fit p-5">
        <div className="flex items-start gap-3">
          <Avatar name={member.name} avatar={member.avatar} className="size-12 text-sm" />
          <div className="min-w-0 flex-1">
            <Link to={`/admin/leitores/${member.id}`} className="font-semibold hover:text-brand-600">{member.name}</Link>
            <div className="text-sm text-slate-500">{fmtPhone(member.phone) || 'sem telefone'}</div>
          </div>
          <button onClick={() => setMemberId(null)} className="rounded-lg p-1 text-slate-400 hover:bg-pearl-100" title="Trocar leitor">
            <X className="size-4" />
          </button>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <Mini label="Com ele(a)" value={status.withMe.length} />
          <Mini label="Atrasados" value={status.overdue.length} danger={status.overdue.length > 0} />
          <Mini label="Multas" value={fmtMoney(status.fines)} danger={status.fines > 0} />
        </div>
        <DuplicateAlert member={member} className="mt-4" onMerged={(accountId) => setMemberId(accountId)} />
        <div className="mt-4 space-y-2">
          {member.status === 'bloqueado' && <Alert tone="red" icon={<AlertTriangle className="size-4" />}>Leitor bloqueado.</Alert>}
          {status.overdue.length > 0 && <Alert tone="red" icon={<AlertTriangle className="size-4" />}>Possui livro(s) em atraso.</Alert>}
          {status.fines > 0 && <Alert tone="gold" icon={<CircleDollarSign className="size-4" />}>Multa pendente de {fmtMoney(status.fines)}.</Alert>}
        </div>
        {status.withMe.length > 0 && (
          <div className="mt-4">
            <div className="label">Livros com o leitor</div>
            <ul className="space-y-1 text-sm">
              {status.withMe.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">{displayTitle(l.titleName)}</span>
                  <span className={isOverdue(l) ? 'shrink-0 font-semibold text-red-600' : 'shrink-0 text-slate-500'}>{fmtDate(l.dueDate)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      <div className="space-y-4">
        {status.block && (
          <Alert tone="red" icon={<AlertTriangle className="size-4" />}>
            <strong>Empréstimo bloqueado:</strong> {status.block}. Regularize antes de emprestar outro livro.{' '}
            <Link to={`/admin/leitores/${member.id}`} className="font-semibold underline">Abrir ficha do leitor</Link>
          </Alert>
        )}
        {status.ready.length > 0 && (
          <Card className="border-violet-200 bg-violet-50/40 p-4">
            <div className="mb-2 flex items-center gap-2 font-semibold text-violet-800">
              <PackageCheck className="size-5" /> Reservas separadas para este leitor
            </div>
            {status.ready.map((l) => (
              <div key={l.id} className="flex items-center justify-between gap-2 py-1 text-sm">
                <span><CodeTag code={l.copyCode} legacy={l.acervo === 'antigo'} /> {displayTitle(l.titleName)}</span>
                <Button size="sm" variant="outline" onClick={() => deliverReserved(l)} disabled={cart.some((c) => c.id === l.copyId)}>
                  Adicionar à entrega
                </Button>
              </div>
            ))}
          </Card>
        )}

        <Card className="p-5">
          <div className="mb-3 font-semibold text-brand-800">2. Leia o código de cada livro</div>
          <ScanInput ref={scanRef} onScan={onScan} />
        </Card>

        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-pearl-200 px-4 py-3">
            <span className="font-semibold text-brand-800">Livros a emprestar ({cart.length})</span>
            <span className="text-sm text-slate-500">Devolução até {fmtDeadline(returnDeadline(now, settings.loanDays, settings.openingHours))}</span>
          </div>
          {cart.length === 0 ? (
            <Empty title="Nenhum livro lido ainda">Os livros aparecem aqui conforme você lê os códigos.</Empty>
          ) : (
            <ul>
              {cart.map((c) => {
                const shelf = c.shelfId ? shelvesById.get(c.shelfId) : null
                return (
                  <li key={c.id} className="flex items-center gap-3 border-b border-pearl-100 px-4 py-3 last:border-0">
                    <CodeTag code={c.code || c.legacyCode} legacy={!c.code} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{displayTitle(c.titleName)}</div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <AcervoBadge acervo={c.acervo} />
                        {c.status === 'reservado' && <Badge tone="purple">Reserva</Badge>}
                        {shelf && <span>{shelf.code} · {shelf.name}</span>}
                      </div>
                    </div>
                    <button onClick={() => setCart((x) => x.filter((y) => y.id !== c.id))} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Remover">
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {cart.length > 0 && (
            <div className="space-y-3 border-t border-pearl-200 bg-pearl-50 px-4 py-3">
              {overLimit && (
                <Alert tone="red" icon={<AlertTriangle className="size-4" />}>
                  O limite é de {settings.maxActiveLoans} livros por leitor, contando as reservas separadas, e este leitor já tem {status.held.length}. Tire livros da lista ou receba uma devolução.
                </Alert>
              )}
              <div className="flex justify-end">
                <Button size="lg" variant="gold" loading={busy} disabled={!!status.block || overLimit} onClick={confirm} icon={<BookCheck className="size-5" />}>
                  Registrar empréstimo
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}

function Mini({ label, value, danger }: { label: string; value: React.ReactNode; danger?: boolean }) {
  return (
    <div className={danger ? 'rounded-lg bg-red-50 px-2 py-2 text-red-700' : 'rounded-lg bg-pearl-50 px-2 py-2'}>
      <div className="text-base font-bold">{value}</div>
      <div className="text-[0.65rem] tracking-wide uppercase opacity-70">{label}</div>
    </div>
  )
}

// ───────────────────────── Devolução ─────────────────────────

interface Returned extends ReturnResult {
  paid: boolean
  waiting: number
}

function ReturnPanel() {
  const { staffRef } = useAuth()
  const { openLoans } = useStaffData()
  const toast = useToast()
  const [items, setItems] = useState<Returned[]>([])
  const [busy, setBusy] = useState(false)

  const onScan = async (code: string) => {
    if (!staffRef) return
    setBusy(true)
    try {
      const copy = await findCopyByCode(code)
      if (!copy) return toast.error(`Código ${code} não encontrado no acervo.`)
      const r = await returnCopy(copy.id, staffRef)
      const waiting = openLoans.filter((l) => l.status === 'solicitado' && l.titleId === copy.titleId).length
      setItems((s) => [{ ...r, paid: r.fine === 0, waiting }, ...s])
      if (r.fine > 0) toast.info(`Devolvido com ${r.lateDays} dia(s) de atraso — multa de ${fmtMoney(r.fine)}.`)
      else toast.success(`“${displayTitle(r.loan.titleName)}” devolvido no prazo.`)
    } catch (e) {
      toast.fail(e)
    } finally {
      setBusy(false)
    }
  }

  const receive = async (i: number) => {
    if (!staffRef) return
    try {
      await payFine(items[i].loan.id, staffRef)
      setItems((s) => s.map((x, j) => (j === i ? { ...x, paid: true } : x)))
      toast.success('Multa recebida.')
    } catch (e) {
      toast.fail(e)
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Card className="p-5">
        <div className="mb-3 font-semibold text-brand-800">Leia o código do livro devolvido</div>
        <ScanInput onScan={onScan} busy={busy} />
        <p className="mt-2 text-xs text-slate-500">Confira o estado físico do livro. Se estiver danificado, registre nas observações do exemplar no Acervo.</p>
      </Card>
      {items.length > 0 && (
        <Card className="overflow-hidden">
          <div className="border-b border-pearl-200 px-4 py-3 font-semibold text-brand-800">Devolvidos agora ({items.length})</div>
          <ul>
            {items.map((r, i) => (
              <li key={r.loan.id} className="flex flex-wrap items-center gap-3 border-b border-pearl-100 px-4 py-3 last:border-0">
                <CodeTag code={r.loan.copyCode} legacy={r.loan.acervo === 'antigo'} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{displayTitle(r.loan.titleName)}</div>
                  <div className="text-xs text-slate-500">
                    {r.loan.memberName} · prazo {fmtDate(r.loan.dueDate)}
                    {r.waiting > 0 && <span className="ml-2 font-semibold text-gold-600">· {r.waiting} pedido(s) aguardando este título</span>}
                  </div>
                </div>
                {r.fine > 0 ? (
                  r.paid ? (
                    <Badge tone="green">Multa {fmtMoney(r.fine)} paga</Badge>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Badge tone="red">{r.lateDays}d atraso · {fmtMoney(r.fine)}</Badge>
                      <Button size="sm" variant="success" onClick={() => void receive(i)}>Receber</Button>
                    </div>
                  )
                ) : (
                  <Badge tone="green">No prazo</Badge>
                )}
              </li>
            ))}
          </ul>
          {items.some((r) => r.waiting > 0) && (
            <div className="border-t border-pearl-200 bg-gold-50 px-4 py-2 text-sm text-gold-700">
              Há leitores esperando por livros devolvidos. <Link to="/admin/pedidos" className="font-semibold underline">Ver pedidos</Link>
            </div>
          )}
        </Card>
      )}
    </div>
  )
}

// ───────────────────────── Consulta ─────────────────────────

function LookupPanel() {
  const { shelvesById, categoryName, titlesById } = useLibrary()
  const toast = useToast()
  const [copy, setCopy] = useState<Copy | null>(null)
  const [loan, setLoan] = useState<Loan | null>(null)

  const onScan = async (code: string) => {
    const c = await findCopyByCode(code)
    if (!c) {
      setCopy(null)
      return toast.error(`Código ${code} não encontrado.`)
    }
    setCopy(c)
    setLoan(null)
    if (c.currentLoanId) {
      const s = await getDoc(doc(db, 'loans', c.currentLoanId))
      if (s.exists()) setLoan({ id: s.id, ...s.data() } as Loan)
    }
  }

  const shelf = copy?.shelfId ? shelvesById.get(copy.shelfId) : null
  const title = copy ? titlesById.get(copy.titleId) : null

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Card className="p-5">
        <ScanInput onScan={onScan} />
      </Card>
      {copy && (
        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <CodeTag code={copy.code || copy.legacyCode} legacy={!copy.code} />
                {copy.code && copy.legacyCode && <span className="text-xs text-slate-500">antigo: {copy.legacyCode}</span>}
                <AcervoBadge acervo={copy.acervo} />
                <CopyStatusBadge status={copy.status} />
              </div>
              <h2 className="mt-2 font-serif text-2xl font-semibold">{displayTitle(copy.titleName)}</h2>
              <p className="text-slate-600">{copy.author}{title?.category ? ` · ${categoryName(title.category)}` : ''}</p>
            </div>
            <Link to={`/admin/acervo/${copy.titleId}`}><Button variant="outline" size="sm">Abrir no acervo</Button></Link>
          </div>
          <div className="mt-4 flex items-center gap-2 text-sm">
            <MapPin className="size-4 text-gold-500" />
            {shelf ? <span><strong>{shelf.code}</strong> · {shelf.name}{shelf.location ? ` — ${shelf.location}` : ''}</span> : <span className="text-slate-500">Sem prateleira definida</span>}
          </div>
          {copy.notes && <p className="mt-2 text-sm text-slate-600">Obs.: {copy.notes}</p>}
          {loan && (
            <div className="mt-4 rounded-xl bg-pearl-50 p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">{loan.memberName}</span>
                <LoanStatusBadge status={loan.status} overdue={isOverdue(loan)} />
              </div>
              <div className="mt-1 text-slate-600">
                {loan.status === 'separado' ? <>Retirar até {fmtDeadline(toDate(loan.pickupBy))}</> : <>Emprestado em {fmtDate(loan.checkoutAt)} · devolver até {fmtDate(loan.dueDate)}</>}
                {isOverdue(loan) && <span className="ml-1 font-semibold text-red-600">· multa {fmtMoney(loanFine(loan))}</span>}
              </div>
              <div className="mt-2"><WhatsAppButton loan={loan} /></div>
            </div>
          )}
        </Card>
      )}
    </div>
  )
}
