import { useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Merge, UsersRound } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { useStaffData } from '../lib/library'
import { linkMemberToAccount, markNotDuplicate } from '../lib/db'
import { fmtPhone } from '../lib/format'
import { REASON_LABEL, type DuplicatePair } from '../lib/duplicates'
import { ROLE_LABEL, type Member } from '../lib/types'
import { Alert, Avatar, Badge, Button, Modal, cx } from './ui'
import { useToast } from './toast'

/** Pares de possíveis duplicados que envolvem este cadastro. */
export function useDuplicatesOf(memberId: string | null | undefined): DuplicatePair[] {
  const { duplicates } = useStaffData()
  if (!memberId) return []
  return duplicates.filter((p) => p.walkIn.id === memberId || p.account.id === memberId)
}

function PersonBox({ m, kind, stats }: { m: Member; kind: 'balcao' | 'conta'; stats?: { open: number } }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3 rounded-xl border border-pearl-200 bg-white p-3">
      <Avatar name={m.name} avatar={m.avatar} />
      <div className="min-w-0">
        <Link to={`/admin/leitores/${m.id}`} className="block truncate font-medium hover:text-brand-600">{m.name}</Link>
        <div className="truncate text-xs text-slate-500">{[fmtPhone(m.phone), m.email].filter(Boolean).join(' · ') || 'sem contato'}</div>
        <div className="mt-1 flex flex-wrap gap-1">
          {kind === 'conta' ? <Badge tone="blue">Conta no site</Badge> : <Badge>Cadastro de balcão</Badge>}
          {stats && stats.open > 0 && <Badge tone="gold">{stats.open} em andamento</Badge>}
          {m.pendingRole && <Badge tone="amber">{ROLE_LABEL[m.pendingRole]} reservado</Badge>}
        </div>
      </div>
    </div>
  )
}

/** Confirmação para juntar o cadastro de balcão com a conta do site. */
export function MergeModal({ pair, onClose, onMerged }: { pair: DuplicatePair | null; onClose: () => void; onMerged?: (accountId: string) => void }) {
  const { isAdmin } = useAuth()
  const { openLoans } = useStaffData()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const count = (id: string) => ({ open: openLoans.filter((l) => l.memberId === id).length })
  const needsAdmin = !!pair?.walkIn.pendingRole && pair.walkIn.pendingRole !== 'leitor' && !isAdmin

  const submit = async () => {
    if (!pair) return
    setBusy(true)
    try {
      const r = await linkMemberToAccount(pair.walkIn.id, pair.account.id, isAdmin)
      toast.success(`Fichas unidas: ${r.moved} empréstimo(s) transferido(s) para a conta de ${pair.account.name.split(' ')[0]}.`)
      onMerged?.(pair.account.id)
      onClose()
    } catch (e) {
      toast.fail(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={!!pair}
      onClose={onClose}
      size="lg"
      title="Juntar fichas da mesma pessoa"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button icon={<Merge className="size-4" />} onClick={submit} loading={busy} disabled={needsAdmin}>Juntar fichas</Button></>}
    >
      {pair && (
        <>
          <p className="mb-4 text-sm text-slate-600">
            Confira se é a mesma pessoa ({pair.reasons.map((r) => REASON_LABEL[r]).join(', ')}). Todo o histórico, os empréstimos e as multas
            do cadastro de balcão passam para a conta do site, e o cadastro de balcão deixa de existir.
          </p>
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
            <PersonBox m={pair.walkIn} kind="balcao" stats={count(pair.walkIn.id)} />
            <ArrowRight className="mx-auto size-5 shrink-0 rotate-90 text-slate-400 sm:rotate-0" />
            <PersonBox m={pair.account} kind="conta" stats={count(pair.account.id)} />
          </div>
          {needsAdmin && (
            <div className="mt-4"><Alert tone="gold">O cadastro de balcão tem o perfil {ROLE_LABEL[pair.walkIn.pendingRole!]} reservado. Só um administrador pode juntar estas fichas.</Alert></div>
          )}
        </>
      )}
    </Modal>
  )
}

/** Linha de um par, com as ações. */
export function DuplicateRow({ pair, onMerge, focus }: { pair: DuplicatePair; onMerge: (p: DuplicatePair) => void; focus?: string }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const other = focus === pair.walkIn.id ? pair.account : focus === pair.account.id ? pair.walkIn : null
  const dismiss = async () => {
    setBusy(true)
    try {
      await markNotDuplicate(pair.walkIn.id, pair.account.id)
      toast.info('Marcado como pessoas diferentes.')
    } catch (e) {
      toast.fail(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="min-w-0 flex-1 text-sm">
        {other ? (
          <>
            <Link to={`/admin/leitores/${other.id}`} className="font-semibold underline-offset-2 hover:underline">{other.name}</Link>{' '}
            <span className="opacity-80">({other.uid ? 'conta no site' : 'cadastro de balcão'}{other.phone ? ` · ${fmtPhone(other.phone)}` : ''})</span>
          </>
        ) : (
          <>
            <Link to={`/admin/leitores/${pair.walkIn.id}`} className="font-semibold hover:underline">{pair.walkIn.name}</Link>
            <span className="text-slate-500"> (balcão) e </span>
            <Link to={`/admin/leitores/${pair.account.id}`} className="font-semibold hover:underline">{pair.account.name}</Link>
            <span className="text-slate-500"> (site)</span>
          </>
        )}
        <span className="ml-1.5 inline-flex flex-wrap gap-1 align-middle">
          {pair.reasons.map((r) => <Badge key={r} tone={r === 'nome' ? 'slate' : 'green'}>{REASON_LABEL[r]}</Badge>)}
        </span>
      </span>
      <div className="flex gap-2">
        <Button size="sm" icon={<Merge className="size-4" />} onClick={() => onMerge(pair)}>Juntar fichas</Button>
        <Button size="sm" variant="ghost" loading={busy} onClick={() => void dismiss()}>Não é a mesma pessoa</Button>
      </div>
    </div>
  )
}

/** Aviso de possível duplicado para um cadastro (ficha do leitor e atendimento). */
export function DuplicateAlert({ member, onMerged, className }: { member: Member; onMerged?: (accountId: string) => void; className?: string }) {
  const pairs = useDuplicatesOf(member.id)
  const [merging, setMerging] = useState<DuplicatePair | null>(null)
  if (!pairs.length) return null
  return (
    <div className={cx('rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900', className)}>
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <UsersRound className="size-4" /> Possível cadastro duplicado
      </div>
      <p className="mb-2 text-xs opacity-90">
        {member.uid
          ? 'Esta pessoa parece ter também uma ficha de balcão. Junte as fichas para o histórico, o limite de livros e as multas ficarem num lugar só.'
          : 'Esta pessoa parece já ter conta no site. Junte as fichas para o histórico, o limite de livros e as multas ficarem num lugar só.'}
      </p>
      <div className="space-y-2">
        {pairs.map((p) => <DuplicateRow key={p.walkIn.id + p.account.id} pair={p} focus={member.id} onMerge={setMerging} />)}
      </div>
      <MergeModal pair={merging} onClose={() => setMerging(null)} onMerged={onMerged} />
    </div>
  )
}
