import { useEffect, useState, type FormEvent } from 'react'
import { useAuth, useSignOutToHome } from '../../auth/AuthContext'
import { updateOwnProfile } from '../../lib/db'
import { fmtPhone, normalizePhone } from '../../lib/format'
import { ROLE_LABEL } from '../../lib/types'
import { Avatar, Badge, Button, Card, Field, PageHeader } from '../../components/ui'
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
          <Avatar name={member?.name ?? ''} className="size-14 text-base" />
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
    </div>
  )
}
