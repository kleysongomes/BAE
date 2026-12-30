import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { query, where } from 'firebase/firestore'
import { ArrowLeft, KeyRound, Link2, MessageCircle, ShieldCheck, Trash2 } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { useStaffData } from '../../lib/library'
import { useQuery } from '../../lib/hooks'
import { col, deleteMemberAccount, linkMemberToAccount, payFine, staffSetPassword, updateMember } from '../../lib/db'
import { displayTitle, fmtDate, fmtMoney, fmtPhone, isOverdue, loanFine, matches, normalize, normalizePhone, pendingFine, renewalFineText, whatsappLink } from '../../lib/format'
import { ROLE_LABEL, type Loan, type Member, type MemberStatus, type Role } from '../../lib/types'
import { Alert, Avatar, Badge, Button, Card, CodeTag, Empty, Field, LoanStatusBadge, Modal, Spinner } from '../../components/ui'
import { WhatsAppButton } from '../../components/staff'
import { useToast } from '../../components/toast'
import { DuplicateAlert } from '../../components/duplicates'

export default function MemberDetail() {
  const { id = '' } = useParams()
  const { membersById, loading } = useStaffData()
  const member = membersById.get(id)
  const loans = useQuery<Loan>(query(col.loans, where('memberId', '==', id)), [id])
  if (loading) return <Spinner />
  if (!member) return <Empty title="Leitor não encontrado"><Link to="/admin/leitores" className="text-brand-600 underline">Voltar</Link></Empty>
  return <MemberView key={member.id} member={member} loans={loans.data} loadingLoans={loans.loading} />
}

function MemberView({ member, loans, loadingLoans }: { member: Member; loans: Loan[]; loadingLoans: boolean }) {
  const { isAdmin, staffRef, member: me } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: member.name, phone: member.phone, email: member.email, notes: member.notes ?? '', status: member.status, role: (member.uid ? member.role : member.pendingRole ?? 'leitor') as Role })
  const [linking, setLinking] = useState(false)
  const [settingPassword, setSettingPassword] = useState(false)
  const [deleting, setDeleting] = useState(false)
  // Bibliotecário troca senha de leitor; administrador, de qualquer conta
  const canSetPassword = !!member.uid && member.id !== me?.id && (isAdmin || member.role === 'leitor')
  const [busy, setBusy] = useState(false)

  const sorted = [...loans].sort((a, b) => b.requestedAt.toMillis() - a.requestedAt.toMillis())
  const fines = loans.reduce((s, l) => s + pendingFine(l), 0)
  const withMe = loans.filter((l) => l.status === 'emprestado')

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!normalizePhone(form.phone)) return toast.error('Informe um telefone válido com DDD.')
    setBusy(true)
    try {
      const patch: Partial<Member> = { name: form.name, phone: fmtPhone(form.phone), email: form.email, notes: form.notes, status: form.status as MemberStatus }
      if (isAdmin) {
        if (member.uid && form.role !== member.role) patch.role = form.role
        if (!member.uid && form.role !== (member.pendingRole ?? 'leitor')) patch.pendingRole = form.role === 'leitor' ? null : form.role
      }
      await updateMember(member.id, patch)
      toast.success('Cadastro atualizado.')
    } catch (err) {
      toast.fail(err)
    } finally {
      setBusy(false)
    }
  }

  const pay = async (l: Loan) => {
    if (!staffRef) return
    try {
      await payFine(l.id, staffRef)
      toast.success('Multa recebida.')
    } catch (e) {
      toast.fail(e)
    }
  }

  const wa = whatsappLink(member.phone, `Olá, ${member.name.split(' ')[0]}! Aqui é da Biblioteca Adventista da Esperança.`)

  return (
    <div>
      <Link to="/admin/leitores" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand-600"><ArrowLeft className="size-4" /> Leitores</Link>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <Avatar name={member.name} avatar={member.avatar} className="size-16 text-lg" />
        <div className="flex-1">
          <h1 className="font-serif text-3xl font-semibold">{member.name}</h1>
          <div className="mt-1 flex flex-wrap gap-2">
            <Badge tone={member.role === 'leitor' ? 'slate' : 'gold'}>{ROLE_LABEL[member.role]}</Badge>
            {member.pendingRole && <Badge tone="gold">{ROLE_LABEL[member.pendingRole]} (aguardando conta)</Badge>}
            {member.status === 'bloqueado' && <Badge tone="red">Bloqueado</Badge>}
            {member.uid ? <Badge tone="blue">Conta no site</Badge> : <Badge>Cadastro de balcão</Badge>}
            {withMe.length > 0 && <Badge tone="blue">{withMe.length} livro(s) com o leitor</Badge>}
            {fines > 0 && <Badge tone="red">Multas {fmtMoney(fines)}</Badge>}
          </div>
        </div>
        {member.id !== me?.id && (
          <Button variant="outline" icon={<Link2 className="size-4" />} onClick={() => setLinking(true)}>
            {member.uid ? 'Unir com cadastro de balcão' : 'Vincular conta do site'}
          </Button>
        )}
        {canSetPassword && (
          <Button variant="outline" icon={<KeyRound className="size-4" />} onClick={() => setSettingPassword(true)}>Definir nova senha</Button>
        )}
        {wa && <a href={wa} target="_blank" rel="noreferrer"><Button variant="outline" icon={<MessageCircle className="size-4" />}>WhatsApp</Button></a>}
      </div>

      <DuplicateAlert member={member} className="mb-6" onMerged={(accountId) => navigate(`/admin/leitores/${accountId}`, { replace: true })} />

      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <Card className="h-fit p-5">
          <form onSubmit={save} className="space-y-4">
            <Field label="Nome"><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Telefone / WhatsApp" hint={member.loginPhone ? `Entra no site com ${fmtPhone(member.loginPhone)} (o login não muda por aqui).` : undefined}>
              <input className="input" type="tel" required placeholder="(84) 9 9999-9999" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field label="E-mail (opcional)"><input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Observações"><textarea className="input" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Situação">
                <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as MemberStatus })} disabled={member.id === me?.id}>
                  <option value="ativo">Ativo</option>
                  <option value="bloqueado">Bloqueado</option>
                </select>
              </Field>
              <Field label="Perfil">
                <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })} disabled={!isAdmin || member.id === me?.id}>
                  {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
            </div>
            {isAdmin && !member.uid && form.role !== 'leitor' && (
              <Alert tone="gold" icon={<ShieldCheck className="size-4" />}>
                {member.name.split(' ')[0]} ainda não tem conta no site. O perfil <strong>{ROLE_LABEL[form.role]}</strong> fica
                reservado: peça para a pessoa criar a conta{member.email ? <> com o e-mail <strong>{member.email}</strong></> : ''} e depois clique em
                <strong> Vincular conta do site</strong>.
              </Alert>
            )}
            <Button type="submit" className="w-full" loading={busy}>Salvar</Button>
          </form>
          {isAdmin && member.id !== me?.id && (
            <div className="mt-5 border-t border-pearl-200 pt-4">
              <Button type="button" variant="ghost" size="sm" className="w-full text-red-600 hover:bg-red-50" icon={<Trash2 className="size-3.5" />} onClick={() => setDeleting(true)}>
                Excluir cadastro
              </Button>
            </div>
          )}
        </Card>

        <DeleteMemberModal
          open={deleting}
          onClose={() => setDeleting(false)}
          member={member}
          openLoans={loans.filter((l) => ['solicitado', 'separado', 'emprestado'].includes(l.status)).length}
          unpaidFines={loans.filter((l) => l.status === 'devolvido' && !l.finePaid).length}
          totalLoans={loans.length}
          onDeleted={() => navigate('/admin/leitores', { replace: true })}
        />

        <LinkAccountModal open={linking} onClose={() => setLinking(false)} member={member} />
        <SetPasswordModal open={settingPassword} onClose={() => setSettingPassword(false)} member={member} />
        <Card className="overflow-hidden">
          <div className="border-b border-pearl-200 px-4 py-3 font-semibold">Histórico de empréstimos</div>
          {loadingLoans ? <Spinner /> : sorted.length === 0 ? <Empty title="Nenhum empréstimo ainda" /> : (
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead><tr><th>Livro</th><th>Retirada</th><th>Prazo</th><th>Devolução</th><th>Situação</th><th className="text-right">Multa</th></tr></thead>
                <tbody>
                  {sorted.map((l) => {
                    const fine = loanFine(l)
                    return (
                      <tr key={l.id}>
                        <td>
                          <div className="font-medium">{displayTitle(l.titleName)}</div>
                          {l.copyCode && <CodeTag code={l.copyCode} legacy={l.acervo === 'antigo'} />}
                        </td>
                        <td>{fmtDate(l.checkoutAt)}</td>
                        <td>{fmtDate(l.dueDate)}{l.renewalFine && <div className="text-xs text-slate-500">{renewalFineText(l)}</div>}</td>
                        <td>{fmtDate(l.returnedAt)}</td>
                        <td><LoanStatusBadge status={l.status} overdue={isOverdue(l)} />{l.status === 'emprestado' && <div className="mt-1"><WhatsAppButton loan={l} /></div>}</td>
                        <td className="text-right whitespace-nowrap">
                          {fine > 0 ? (
                            <div>
                              <span className={l.finePaid ? 'text-slate-500' : 'font-semibold text-red-600'}>{fmtMoney(fine)}</span>
                              {l.status === 'devolvido' && !l.finePaid && <Button size="sm" variant="success" className="ml-2" onClick={() => void pay(l)}>Receber</Button>}
                              {l.finePaid && <div className="text-xs text-slate-400">paga</div>}
                            </div>
                          ) : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}

/** Une o cadastro de balcão/importado com a conta do site da mesma pessoa (nos dois sentidos). */
function LinkAccountModal({ open, onClose, member }: { open: boolean; onClose: () => void; member: Member }) {
  const { members } = useStaffData()
  const { isAdmin } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [pick, setPick] = useState<Member | null>(null)
  const [busy, setBusy] = useState(false)
  const wantAccount = !member.uid

  // Sugere primeiro quem tem nome, e-mail ou telefone parecido
  const score = (m: Member) => {
    const a = new Set(normalize(member.name).split(' ').filter((w) => w.length > 2))
    let sc = normalize(m.name).split(' ').filter((w) => a.has(w)).length
    const d1 = member.phone.replace(/\D/g, '').slice(-8)
    if (d1.length >= 8 && m.phone.replace(/\D/g, '').endsWith(d1)) sc += 5
    if (member.email && m.email && member.email === m.email) sc += 10
    return sc
  }
  const candidates = members
    .filter((m) => m.id !== member.id && (wantAccount ? !!m.uid : !m.uid))
    .filter((m) => matches(`${m.name} ${m.email} ${m.phone}`, q))
    .map((m) => ({ m, sc: score(m) }))
    .sort((x, y) => y.sc - x.sc || x.m.name.localeCompare(y.m.name))
    .slice(0, 12)

  const walkIn = wantAccount ? member : pick
  const account = wantAccount ? pick : member

  const submit = async () => {
    if (!walkIn || !account) return
    setBusy(true)
    try {
      const r = await linkMemberToAccount(walkIn.id, account.id, isAdmin)
      toast.success(`Cadastros unidos: ${r.moved} empréstimo(s) transferido(s). Perfil: ${ROLE_LABEL[r.role]}.`)
      onClose()
      navigate(`/admin/leitores/${account.id}`, { replace: true })
    } catch (e) {
      toast.fail(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={wantAccount ? 'Vincular conta do site' : 'Unir com cadastro de balcão'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={submit} loading={busy} disabled={!pick}>Unir cadastros</Button></>}
    >
      <p className="mb-3 text-sm text-slate-600">
        {wantAccount
          ? <>Escolha a conta que <strong>{member.name}</strong> criou no site. O histórico de empréstimos vai para a conta{member.pendingRole ? <> e ela recebe o perfil <strong>{ROLE_LABEL[member.pendingRole]}</strong></> : ''}. Este cadastro de balcão deixa de existir.</>
          : <>Escolha o cadastro antigo (balcão/planilha) de <strong>{member.name}</strong>. O histórico dele vem para esta conta e o cadastro antigo deixa de existir.</>}
      </p>
      <input className="input mb-3" placeholder="Buscar por nome, e-mail ou telefone" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      {candidates.length === 0 ? (
        <Empty title={wantAccount ? 'Nenhuma conta encontrada' : 'Nenhum cadastro de balcão encontrado'}>
          {wantAccount && 'Peça para a pessoa criar a conta em “Criar conta” no site e tente de novo.'}
        </Empty>
      ) : (
        <div className="max-h-80 overflow-y-auto rounded-xl border border-pearl-200">
          {candidates.map(({ m, sc }) => (
            <button
              key={m.id}
              onClick={() => setPick(m)}
              className={`flex w-full items-center gap-3 border-b border-pearl-100 px-3 py-2.5 text-left last:border-0 ${pick?.id === m.id ? 'bg-brand-50 ring-2 ring-brand-300 ring-inset' : 'hover:bg-pearl-50'}`}
            >
              <Avatar name={m.name} avatar={m.avatar} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{m.name}</div>
                <div className="truncate text-xs text-slate-500">{[m.email, fmtPhone(m.phone)].filter(Boolean).join(' · ') || 'sem contato'}</div>
              </div>
              {sc >= 2 && <Badge tone="green">Provável</Badge>}
              {m.role !== 'leitor' && <Badge tone="gold">{ROLE_LABEL[m.role]}</Badge>}
            </button>
          ))}
        </div>
      )}
    </Modal>
  )
}

/** Leitor esqueceu a senha: a equipe define uma nova e conta para ele. */
function SetPasswordModal({ open, onClose, member }: { open: boolean; onClose: () => void; member: Member }) {
  const toast = useToast()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const login = member.loginPhone ? fmtPhone(member.loginPhone) : member.email

  const close = () => {
    setPassword('')
    setError('')
    onClose()
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (password.length < 6) return setError('A senha precisa ter pelo menos 6 caracteres.')
    setBusy(true)
    setError('')
    try {
      await staffSetPassword(member.id, password)
      toast.success(`Senha de ${member.name.split(' ')[0]} alterada. Informe a nova senha a ele(a).`)
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível trocar a senha.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Definir nova senha"
      footer={<><Button variant="ghost" onClick={close}>Cancelar</Button><Button type="submit" form="set-password" loading={busy}>Salvar senha</Button></>}
    >
      <form id="set-password" onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600">
          Confira que é mesmo <strong>{member.name}</strong>. Depois de salvar, informe a nova senha.
          {login && <> Para entrar: <strong>{login}</strong>.</>}
        </p>
        {error && <Alert tone="red">{error}</Alert>}
        <Field label="Nova senha" hint="Pelo menos 6 caracteres. A pessoa pode continuar usando essa senha.">
          <input className="input" type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} minLength={6} required autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {member.passwordSetAt && member.passwordSetBy && (
          <p className="text-xs text-slate-400">Última troca pela equipe: {fmtDate(member.passwordSetAt)}, por {member.passwordSetBy.name}.</p>
        )}
      </form>
    </Modal>
  )
}

/** Só administrador: exclui o cadastro e a conta de login da pessoa. */
function DeleteMemberModal({ open, onClose, member, openLoans, unpaidFines, totalLoans, onDeleted }: {
  open: boolean
  onClose: () => void
  member: Member
  openLoans: number
  unpaidFines: number
  totalLoans: number
  onDeleted: () => void
}) {
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const blocked = openLoans > 0 || unpaidFines > 0

  const run = async () => {
    setBusy(true)
    try {
      await deleteMemberAccount(member.id)
      toast.success(`Cadastro de ${member.name.split(' ')[0]} excluído.`)
      onClose()
      onDeleted()
    } catch (e) {
      toast.fail(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Excluir cadastro"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button variant="danger" loading={busy} disabled={blocked} onClick={run}>Excluir de vez</Button>
        </>
      }
    >
      <div className="space-y-3 text-sm text-slate-600">
        <p>
          Excluir <strong>{member.name}</strong>
          {member.uid ? ' apaga o cadastro e a conta de login do site (o telefone fica livre para um novo cadastro).' : ' apaga este cadastro de balcão.'}
          {' '}Também saem o registro no ranking e os livros em PDF baixados. Não dá para desfazer.
        </p>
        {totalLoans > 0 && !blocked && (
          <p>O histórico de {totalLoans} empréstimo(s) continua registrado, com o nome da pessoa.</p>
        )}
        {blocked && (
          <Alert tone="red">
            Não dá para excluir agora:
            {openLoans > 0 && <> {openLoans} pedido(s) ou empréstimo(s) em andamento.</>}
            {unpaidFines > 0 && <> {unpaidFines} multa(s) pendente(s).</>}
            {' '}Resolva isso antes.
          </Alert>
        )}
        {member.role !== 'leitor' && <Alert tone="gold">Esta pessoa é da equipe ({ROLE_LABEL[member.role]}).</Alert>}
      </div>
    </Modal>
  )
}
