import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Search, UserPlus, Users } from 'lucide-react'
import { useStaffData } from '../../lib/library'
import { fmtMoney, fmtPhone, isOverdue, matches, pendingFine } from '../../lib/format'
import { ROLE_LABEL } from '../../lib/types'
import { Avatar, Badge, Button, Card, Empty, PageHeader, Tabs } from '../../components/ui'
import { NewMemberModal } from '../../components/staff'
import { DuplicateRow, MergeModal } from '../../components/duplicates'
import type { DuplicatePair } from '../../lib/duplicates'

type F = 'todos' | 'pendencias' | 'semconta' | 'equipe' | 'bloqueados' | 'duplicados'

export default function Members() {
  const { members, openLoans, unpaidLoans, duplicates } = useStaffData()
  const [params] = useSearchParams()
  const [q, setQ] = useState('')
  const [f, setF] = useState<F>(params.get('f') === 'duplicados' ? 'duplicados' : 'todos')
  const [merging, setMerging] = useState<DuplicatePair | null>(null)
  const [creating, setCreating] = useState(false)
  const navigate = useNavigate()

  const stats = useMemo(() => {
    const m = new Map<string, { withMe: number; overdue: number; fines: number }>()
    const get = (id: string) => m.get(id) ?? (m.set(id, { withMe: 0, overdue: 0, fines: 0 }), m.get(id)!)
    openLoans.forEach((l) => {
      const s = get(l.memberId)
      if (l.status === 'emprestado') s.withMe++
      if (isOverdue(l)) s.overdue++
      s.fines += pendingFine(l)
    })
    unpaidLoans.forEach((l) => (get(l.memberId).fines += pendingFine(l)))
    return m
  }, [openLoans, unpaidLoans])

  const list = members
    .filter((m) => {
      const s = stats.get(m.id)
      if (f === 'pendencias') return !!s && (s.overdue > 0 || s.fines > 0)
      if (f === 'semconta') return !m.uid
      if (f === 'equipe') return m.role !== 'leitor' || !!m.pendingRole
      if (f === 'bloqueados') return m.status === 'bloqueado'
      return true
    })
    .filter((m) => matches(`${m.name} ${m.email} ${m.phone}`, q) || (q.replace(/\D/g, '').length >= 3 && m.phone.replace(/\D/g, '').includes(q.replace(/\D/g, ''))))

  return (
    <div>
      <PageHeader
        title="Leitores"
        subtitle={`${members.length} cadastrados · ${members.filter((m) => m.uid).length} com conta no site`}
        actions={<Button variant="gold" icon={<UserPlus className="size-4" />} onClick={() => setCreating(true)}>Novo leitor</Button>}
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs<F>
          value={f}
          onChange={setF}
          items={[
            { value: 'todos', label: 'Todos' },
            { value: 'pendencias', label: 'Com pendências' },
            { value: 'semconta', label: 'Sem conta no site' },
            { value: 'equipe', label: 'Equipe' },
            { value: 'bloqueados', label: 'Bloqueados' },
            { value: 'duplicados', label: `Possíveis duplicados${duplicates.length ? ` (${duplicates.length})` : ''}` },
          ]}
        />
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Nome, e-mail ou telefone" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {f === 'duplicados' ? (
        <Card className="p-4">
          <p className="mb-4 text-sm text-slate-600">
            Cadastros de balcão que parecem ser a mesma pessoa de uma conta do site (mesmo telefone, e-mail ou nome parecido).
            Ao juntar, o histórico, os empréstimos e as multas vão para a conta do site.
          </p>
          {duplicates.length === 0 ? <Empty icon={<Users className="size-8" />} title="Nenhum possível duplicado">Tudo certo por aqui.</Empty> : (
            <div className="divide-y divide-pearl-100">
              {duplicates.filter((p) => matches(`${p.walkIn.name} ${p.account.name} ${p.walkIn.phone} ${p.account.phone}`, q)).map((p) => (
                <div key={p.walkIn.id + p.account.id} className="py-3"><DuplicateRow pair={p} onMerge={setMerging} /></div>
              ))}
            </div>
          )}
          <MergeModal pair={merging} onClose={() => setMerging(null)} />
        </Card>
      ) : (
      <Card className="overflow-hidden">
        {list.length === 0 ? <Empty icon={<Users className="size-8" />} title="Nenhum leitor encontrado" /> : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>Leitor</th><th>Contato</th><th className="text-center">Com ele(a)</th><th className="text-center">Atrasos</th><th className="text-right">Multas</th><th>Perfil</th></tr></thead>
              <tbody>
                {list.map((m) => {
                  const s = stats.get(m.id)
                  return (
                    <tr key={m.id} className="cursor-pointer" onClick={() => navigate(`/admin/leitores/${m.id}`)}>
                      <td>
                        <div className="flex items-center gap-3">
                          <Avatar name={m.name} avatar={m.avatar} />
                          <div>
                            <div className="font-medium">{m.name}</div>
                            {!m.uid && <div className="text-xs text-slate-400">sem conta no site</div>}
                          </div>
                        </div>
                      </td>
                      <td className="text-slate-600">
                        <div>{fmtPhone(m.phone) || '—'}</div>
                        {m.email && <div className="text-xs text-slate-400">{m.email}</div>}
                      </td>
                      <td className="text-center">{s?.withMe || '—'}</td>
                      <td className="text-center">{s?.overdue ? <Badge tone="red">{s.overdue}</Badge> : '—'}</td>
                      <td className="text-right">{s?.fines ? <span className="font-semibold text-red-600">{fmtMoney(s.fines)}</span> : '—'}</td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          {m.role !== 'leitor' && <Badge tone="gold">{ROLE_LABEL[m.role]}</Badge>}
                          {m.pendingRole && <Badge tone="amber">{ROLE_LABEL[m.pendingRole]} · aguardando conta</Badge>}
                          {m.status === 'bloqueado' && <Badge tone="red">Bloqueado</Badge>}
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
      )}
      <NewMemberModal open={creating} onClose={() => setCreating(false)} onCreated={(m) => { setCreating(false); navigate(`/admin/leitores/${m.id}`) }} />
    </div>
  )
}
