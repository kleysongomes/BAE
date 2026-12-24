import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { doc } from 'firebase/firestore'
import { Check, RefreshCw } from 'lucide-react'
import { useAuth, useSignOutToHome } from '../../auth/AuthContext'
import { col, setOwnAvatar, setRankingHidden, updateOwnProfile } from '../../lib/db'
import { useDocument } from '../../lib/hooks'
import { AVATAR_STYLES, avatarId, avatarStyleOf, avatarUrl, randomSeeds } from '../../lib/avatars'
import { fmtPhone, initials, normalizePhone } from '../../lib/format'
import { ROLE_LABEL, type RankingEntry } from '../../lib/types'
import { Avatar, Badge, Button, Card, Field, PageHeader, cx } from '../../components/ui'
import { useToast } from '../../components/toast'

export default function Profile() {
  const { user, member } = useAuth()
  const signOutToHome = useSignOutToHome()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  useEffect(() => {
    if (member) {
      setName(member.name)
      setPhone(member.phone)
    }
  }, [member])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!user) return
    if (!normalizePhone(phone)) return toast.error('Informe um telefone válido com DDD.')
    setBusy(true)
    try {
      await updateOwnProfile(user.uid, name, fmtPhone(phone))
      toast.success('Dados atualizados.')
    } catch (err) {
      toast.fail(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Meu perfil" />
      <Card className="p-6">
        <div className="mb-6 flex items-center gap-4">
          <Avatar name={member?.name ?? ''} avatar={member?.avatar} className="size-14 text-base" />
          <div>
            <div className="font-semibold">{member?.name}</div>
            <div className="text-sm text-slate-500">{member?.email || (member?.loginPhone ? `Entra com ${fmtPhone(member.loginPhone)}` : user?.email)}</div>
            {member && <Badge tone={member.role === 'leitor' ? 'slate' : 'gold'} className="mt-1">{ROLE_LABEL[member.role]}</Badge>}
          </div>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Nome completo">
            <input className="input" required value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field
            label="Telefone / WhatsApp"
            hint={member?.loginPhone ? 'É o seu login. Para trocar de número, fale com a equipe da biblioteca.' : 'Usado pela biblioteca para avisar sobre retiradas e devoluções.'}
          >
            <input className="input" type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} disabled={!!member?.loginPhone} />
          </Field>
          <div className="flex justify-between">
            <Button type="button" variant="ghost" onClick={signOutToHome}>Sair da conta</Button>
            <Button type="submit" loading={busy}>Salvar</Button>
          </div>
        </form>
      </Card>
      {user && member && <AvatarPicker uid={user.uid} name={member.name} current={member.avatar ?? null} />}
      {user && member && <RankingOption uid={user.uid} />}
    </div>
  )
}

/** Escolha da foto de perfil: avatares gerados pelo DiceBear, em vários estilos. */
function AvatarPicker({ uid, name, current }: { uid: string; name: string; current: string | null }) {
  const [style, setStyle] = useState(() => avatarStyleOf(current) ?? AVATAR_STYLES[0].id)
  const [seeds, setSeeds] = useState(() => randomSeeds(11))
  const [saving, setSaving] = useState<string | null | undefined>(undefined)
  const toast = useToast()

  const choose = async (id: string | null) => {
    if (id === current) return
    setSaving(id)
    try {
      await setOwnAvatar(uid, id)
      toast.success(id ? 'Foto atualizada.' : 'Foto removida.')
    } catch (err) {
      toast.fail(err)
    } finally {
      setSaving(undefined)
    }
  }

  // A foto atual (se for deste estilo) aparece sempre como primeira opção
  const ids = seeds.map((seed) => avatarId(style, seed))
  if (current && avatarStyleOf(current) === style && !ids.includes(current)) ids.unshift(current)

  const option = (id: string | null, content: ReactNode, label: string) => {
    const selected = (current ?? null) === id
    return (
      <button
        key={id ?? 'none'}
        type="button"
        onClick={() => choose(id)}
        disabled={saving !== undefined}
        aria-label={label}
        aria-pressed={selected}
        title={label}
        className={cx(
          'relative size-16 shrink-0 rounded-full transition sm:size-[4.5rem]',
          selected ? 'ring-4 ring-brand-500 ring-offset-2' : 'ring-1 ring-pearl-200 hover:ring-2 hover:ring-brand-300',
          saving === id && 'animate-pulse',
        )}
      >
        {content}
        {selected && (
          <span className="absolute -right-0.5 -bottom-0.5 flex size-6 items-center justify-center rounded-full bg-brand-500 text-white ring-2 ring-white">
            <Check className="size-3.5" />
          </span>
        )}
      </button>
    )
  }

  return (
    <Card className="mt-6 p-6">
      <h2 className="font-semibold">Foto do perfil</h2>
      <p className="mb-4 text-sm text-slate-500">Escolha um estilo e toque no avatar que mais combina com você. Ele aparece no seu perfil e no ranking.</p>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {AVATAR_STYLES.map((st) => (
          <button
            key={st.id}
            type="button"
            onClick={() => setStyle(st.id)}
            className={cx(
              'rounded-full border px-3 py-1 text-xs font-medium transition',
              style === st.id ? 'border-brand-500 bg-brand-500 text-white' : 'border-pearl-300 bg-white text-slate-600 hover:border-brand-300',
            )}
          >
            {st.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        {option(
          null,
          <span className="flex size-full items-center justify-center rounded-full bg-brand-100 text-base font-bold text-brand-700">{initials(name) || '?'}</span>,
          'Sem foto (iniciais do nome)',
        )}
        {ids.map((id) => option(id, <img src={avatarUrl(id)} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full rounded-full bg-brand-50 object-cover" />, 'Escolher este avatar'))}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" icon={<RefreshCw className="size-3.5" />} onClick={() => setSeeds(randomSeeds(11))}>
          Ver outros
        </Button>
        <a href="https://www.dicebear.com/licenses/" target="_blank" rel="noopener noreferrer" className="text-xs text-slate-400 hover:underline">
          Avatares: DiceBear e seus artistas
        </a>
      </div>
    </Card>
  )
}

/** A pessoa decide se aparece no ranking de leitores. */
function RankingOption({ uid }: { uid: string }) {
  const entry = useDocument<RankingEntry>(doc(col.ranking, uid), [uid])
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const hidden = !!entry.data?.hidden

  const toggle = async () => {
    setBusy(true)
    try {
      await setRankingHidden(uid, !hidden)
      toast.success(hidden ? 'Você voltou a aparecer no ranking.' : 'Você não aparece mais no ranking.')
    } catch (err) {
      toast.fail(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="mt-6 flex flex-wrap items-center justify-between gap-3 p-6">
      <div>
        <h2 className="font-semibold">Ranking de leitores</h2>
        <p className="text-sm text-slate-500">
          {hidden ? 'Você está fora do ranking.' : 'Você aparece no ranking com o primeiro nome e a inicial do sobrenome.'}
        </p>
      </div>
      <Button type="button" variant="outline" loading={busy || entry.loading} onClick={toggle}>
        {hidden ? 'Aparecer no ranking' : 'Não aparecer no ranking'}
      </Button>
    </Card>
  )
}
