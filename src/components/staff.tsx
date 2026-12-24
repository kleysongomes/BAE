import { useMemo, useState, type FormEvent } from 'react'
import { MessageCircle, Search, UserPlus } from 'lucide-react'
import { useStaffData, useLibrary } from '../lib/library'
import { createWalkInMember } from '../lib/db'
import { displayTitle, fmtDate, fmtMoney, fmtPhone, matches, normalizePhone, whatsappLink, isOverdue, loanFine, lateDays } from '../lib/format'
import type { Loan, Member } from '../lib/types'
import { Avatar, Badge, Button, Field, Modal } from './ui'
import { useToast } from './toast'
import { usePickupText } from './schedule'

/** Busca de leitor por nome ou telefone, com cadastro rápido de balcão. */
export function MemberPicker({ onPick, autoFocus }: { onPick: (m: Member) => void; autoFocus?: boolean }) {
  const { members } = useStaffData()
  const [q, setQ] = useState('')
  const [creating, setCreating] = useState(false)
  const results = useMemo(() => {
    if (!q.trim()) return []
    const digits = q.replace(/\D/g, '')
    return members
      .filter((m) => matches(`${m.name} ${m.email}`, q) || (digits.length >= 3 && m.phone.replace(/\D/g, '').includes(digits)))
      .slice(0, 8)
  }, [members, q])

  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-400" />
        <input
          className="input py-3 pl-10 text-base"
          placeholder="Nome ou telefone do leitor"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus={autoFocus}
          onKeyDown={(e) => e.key === 'Enter' && results.length === 1 && onPick(results[0])}
        />
      </div>
      {q.trim() && (
        <div className="mt-2 overflow-hidden rounded-xl border border-pearl-200 bg-white">
          {results.map((m) => (
            <button key={m.id} onClick={() => onPick(m)} className="flex w-full items-center gap-3 border-b border-pearl-100 px-3 py-2.5 text-left last:border-0 hover:bg-brand-50">
              <Avatar name={m.name} avatar={m.avatar} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{m.name}</div>
                <div className="text-xs text-slate-500">{fmtPhone(m.phone) || m.email || 'sem contato'}</div>
              </div>
              {m.status === 'bloqueado' && <Badge tone="red">Bloqueado</Badge>}
              {!m.uid && <Badge>Sem conta</Badge>}
            </button>
          ))}
          <button onClick={() => setCreating(true)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-medium text-brand-600 hover:bg-brand-50">
            <UserPlus className="size-4" /> Cadastrar novo leitor{q.trim() && !/\d/.test(q) ? ` “${q.trim()}”` : ''}
          </button>
        </div>
      )}
      <NewMemberModal
        open={creating}
        initialName={/\d/.test(q) ? '' : q}
        initialPhone={/\d/.test(q) ? q : ''}
        onClose={() => setCreating(false)}
        onCreated={(m) => {
          setCreating(false)
          setQ('')
          onPick(m)
        }}
      />
    </div>
  )
}

export function NewMemberModal({ open, onClose, onCreated, initialName = '', initialPhone = '' }: {
  open: boolean
  onClose: () => void
  onCreated: (m: Member) => void
  initialName?: string
  initialPhone?: string
}) {
  const [form, setForm] = useState({ name: '', phone: '', email: '', notes: '' })
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const [lastOpen, setLastOpen] = useState(false)
  if (open !== lastOpen) {
    setLastOpen(open)
    if (open) setForm({ name: initialName.trim(), phone: initialPhone.trim(), email: '', notes: '' })
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!normalizePhone(form.phone)) return toast.error('Informe um telefone válido com DDD.')
    setBusy(true)
    try {
      const id = await createWalkInMember({ ...form, phone: fmtPhone(form.phone) })
      toast.success('Leitor cadastrado.')
      onCreated({
        id, uid: null, name: form.name.trim(), nameSearch: '', phone: form.phone, email: form.email,
        role: 'leitor', status: 'ativo', origin: 'balcao', notes: form.notes,
      })
    } catch (err) {
      toast.fail(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Novo leitor (balcão)">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nome completo">
          <input className="input" required autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Telefone / WhatsApp">
            <input className="input" type="tel" required placeholder="(84) 9 9999-9999" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label="E-mail (opcional)">
            <input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
        </div>
        <Field label="Observações">
          <input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </Field>
        <p className="text-xs text-slate-500">O leitor pode criar uma conta depois, pelo site, para acompanhar os empréstimos.</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Cadastrar</Button>
        </div>
      </form>
    </Modal>
  )
}

/** Botão de WhatsApp com mensagem pronta conforme a situação do empréstimo. */
export function WhatsAppButton({ loan, size = 'sm' }: { loan: Loan; size?: 'sm' | 'md' }) {
  const { settings } = useLibrary()
  const pickupText = usePickupText()
  const first = loan.memberName.split(' ')[0]
  const t = displayTitle(loan.titleName)
  let text = `Olá, ${first}! Aqui é da ${settings.libraryName}. `
  if (loan.status === 'separado') text += `O livro "${t}" está separado para você. Pode retirar na biblioteca ${pickupText(loan.pickupBy)}. 📚`
  else if (isOverdue(loan)) text += `O prazo do livro "${t}" venceu em ${fmtDate(loan.dueDate)} (${lateDays(loan)} dia(s) de atraso, multa atual de ${fmtMoney(loanFine(loan))}). Poderia devolvê-lo o quanto antes? Obrigado!`
  else if (loan.status === 'emprestado') text += `Lembrete: o livro "${t}" deve ser devolvido até ${fmtDate(loan.dueDate)}. Boa leitura! 📖`
  else text += `Sobre o livro "${t}".`
  const href = whatsappLink(loan.memberPhone, text)
  if (!href) return null
  return (
    <a href={href} target="_blank" rel="noreferrer" title="Enviar mensagem no WhatsApp">
      <Button size={size} variant="outline" className="border-emerald-200 text-emerald-700 hover:border-emerald-300 hover:bg-emerald-50" icon={<MessageCircle className="size-4" />}>
        WhatsApp
      </Button>
    </a>
  )
}

/** Comprovante de empréstimo para impressão (duas vias, como na planilha). */
export function Receipt({ loans, member, attendant }: { loans: Loan[]; member: Member; attendant: string }) {
  const { settings } = useLibrary()
  const via = (label: string) => (
    <div className="rounded-xl border border-pearl-300 p-5 text-sm break-inside-avoid">
      <div className="flex items-center justify-between gap-4 border-b border-pearl-200 pb-3">
        <img src="/logo.png" alt="" className="h-14" />
        <div className="text-right">
          <div className="font-serif text-lg font-semibold text-brand-800">Comprovante de empréstimo</div>
          <div className="text-xs text-slate-500">{label}</div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1">
        <div><span className="text-slate-500">Leitor:</span> <strong>{member.name}</strong></div>
        <div><span className="text-slate-500">Telefone:</span> {fmtPhone(member.phone) || '—'}</div>
        <div><span className="text-slate-500">Data:</span> {fmtDate(loans[0]?.checkoutAt)}</div>
        <div><span className="text-slate-500">Atendente:</span> {attendant}</div>
      </div>
      <table className="mt-3 w-full text-left text-sm">
        <thead>
          <tr className="border-b border-pearl-300 text-xs text-slate-500 uppercase"><th className="py-1">Nº</th><th>Código</th><th>Título</th><th className="text-right">Devolver até</th></tr>
        </thead>
        <tbody>
          {loans.map((l, i) => (
            <tr key={l.id} className="border-b border-pearl-100">
              <td className="py-1">{i + 1}</td>
              <td className="font-mono">{l.copyCode}</td>
              <td>{displayTitle(l.titleName)}</td>
              <td className="text-right font-semibold">{fmtDate(l.dueDate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs leading-relaxed text-slate-600">
        Declaro ter recebido o(s) livro(s) acima em bom estado e estar ciente das regras da biblioteca: {settings.rulesText}
      </p>
      <div className="mt-8 grid grid-cols-2 gap-8 text-center text-xs text-slate-500">
        <div className="border-t border-slate-400 pt-1">Assinatura do leitor</div>
        <div className="border-t border-slate-400 pt-1">Atendente: {attendant}</div>
      </div>
    </div>
  )
  return (
    <div className="print-area space-y-6">
      {via('Via do leitor')}
      <div className="border-t border-dashed border-slate-300" />
      {via('Via da biblioteca')}
    </div>
  )
}
