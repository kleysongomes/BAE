import { useEffect, useState, type FormEvent } from 'react'
import { UserRoundPlus } from 'lucide-react'
import { useAuth, useSignOutToHome } from '../auth/AuthContext'
import { completeOwnMember } from '../lib/db'
import { fmtPhone, isPhoneLogin, normalizePhone } from '../lib/format'
import { Button, Card, Field, Spinner } from './ui'
import { useToast } from './toast'

/**
 * A pessoa entrou com uma conta que não tem cadastro (ele foi apagado): pede nome e telefone
 * de novo, em vez de deixar o site sem funcionar.
 */
export function CompleteProfile() {
  const { user } = useAuth()
  const signOutToHome = useSignOutToHome()
  // Conta de telefone: o login já diz qual é o número
  const loginPhone = isPhoneLogin(user?.email) ? (user?.email?.split('@')[0] ?? null) : null
  const [name, setName] = useState(user?.displayName ?? '')
  const [phone, setPhone] = useState(loginPhone ? fmtPhone(loginPhone) : '')
  const [busy, setBusy] = useState(false)
  const [checked, setChecked] = useState(false)
  const toast = useToast()

  // A conta pode ter sido excluída pela equipe (a sessão no navegador ainda vale por um tempo):
  // confere no servidor; se não existe mais, sai em vez de recriar um cadastro solto.
  useEffect(() => {
    if (!user) return
    let alive = true
    user
      .getIdToken(true)
      .then(() => alive && setChecked(true))
      .catch(() => {
        if (!alive) return
        toast.info('Sua conta foi excluída. Se quiser, crie uma nova.')
        signOutToHome()
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!user) return
    if (name.trim().split(/\s+/).length < 2) return toast.error('Informe o nome completo.')
    const digits = normalizePhone(phone)
    if (!digits) return toast.error('Informe um telefone válido com DDD.')
    setBusy(true)
    try {
      await user.getIdToken(true)
      await completeOwnMember(user.uid, name, digits, loginPhone)
      toast.success('Cadastro completo. Bem-vindo(a) de volta!')
    } catch (err) {
      toast.fail(err)
    } finally {
      setBusy(false)
    }
  }

  if (!checked) return <Spinner />

  return (
    <div className="mx-auto max-w-md">
      <Card className="p-6">
        <div className="mb-4 flex items-center gap-3">
          <div className="rounded-full bg-brand-50 p-3 text-brand-600"><UserRoundPlus className="size-6" /></div>
          <div>
            <h1 className="font-serif text-2xl font-semibold">Complete seu cadastro</h1>
            <p className="text-sm text-slate-500">Sua conta está ativa, mas os seus dados não estão mais na biblioteca. Preencha de novo para continuar.</p>
          </div>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Nome completo">
            <input className="input" required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </Field>
          <Field label="Telefone / WhatsApp" hint={loginPhone ? 'É o seu login.' : undefined}>
            <input className="input" type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} disabled={!!loginPhone} />
          </Field>
          <div className="flex justify-between">
            <Button type="button" variant="ghost" onClick={signOutToHome}>Sair</Button>
            <Button type="submit" loading={busy}>Salvar e continuar</Button>
          </div>
        </form>
      </Card>
    </div>
  )
}
