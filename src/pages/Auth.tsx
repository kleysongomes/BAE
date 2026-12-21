import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { authErrorMessage, useAuth } from '../auth/AuthContext'
import { Alert, Avatar, Button, Field, Spinner } from '../components/ui'
import { OpeningHours } from '../components/schedule'
import { useDocument } from '../lib/hooks'
import { teamRef } from '../lib/db'
import { USING_EMULATORS } from '../lib/firebase'
import { normalizePhone } from '../lib/format'

function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-4xl overflow-hidden rounded-3xl border border-pearl-200 bg-white shadow-sm md:grid-cols-2">
      <div className="hidden flex-col items-center justify-center gap-6 bg-gradient-to-br from-pearl-50 to-brand-50 p-10 md:flex">
        <img src="/logo.png" alt="Biblioteca Adventista da Esperança" className="w-full max-w-xs" />
        <p className="text-center font-serif text-lg text-brand-700 italic">
          “Lâmpada para os meus pés é a tua palavra, e luz para o meu caminho.”
          <span className="mt-1 block text-sm not-italic text-slate-500">Salmos 119:105</span>
        </p>
      </div>
      <div className="p-6 sm:p-10">
        <img src="/logo-simbolo.png" alt="" className="mb-4 h-12 md:hidden" />
        <h1 className="font-serif text-3xl font-semibold">{title}</h1>
        <p className="mt-1 mb-6 text-sm text-slate-500">{subtitle}</p>
        {children}
      </div>
    </div>
  )
}

export function Login() {
  const { signIn, user, isStaff, loading } = useAuth()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from
  const [login, setLogin] = useState('')
  const [byEmail, setByEmail] = useState(false)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // Após o login, o redirecionamento acontece aqui (quando o perfil/papel já carregou)
  if (!loading && user) return <Navigate to={from ?? (isStaff ? '/admin' : '/minha-conta')} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await signIn(login, password)
    } catch (err) {
      setError(authErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell title="Entrar" subtitle="Acesse sua conta para pedir livros e acompanhar seus empréstimos.">
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert tone="red">{error}</Alert>}
        <Field
          label={byEmail ? 'E-mail' : 'Telefone'}
          hint={byEmail ? 'O e-mail cadastrado na sua conta.' : 'O telefone com DDD da sua conta.'}
        >
          <input
            key={byEmail ? 'email' : 'tel'}
            className="input"
            type={byEmail ? 'email' : 'text'}
            inputMode={byEmail ? 'email' : 'tel'}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus={byEmail}
            placeholder={byEmail ? 'seu@email.com' : '(84) 9 9999-9999'}
            required
            value={login}
            onChange={(e) => setLogin(e.target.value)}
          />
        </Field>
        <button
          type="button"
          className="-mt-2 text-sm font-medium text-brand-600 hover:underline"
          onClick={() => { setByEmail(!byEmail); setLogin('') }}
        >
          {byEmail ? 'Entrar com telefone' : 'Entrar com e-mail'}
        </button>
        <Field label="Senha">
          <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Button type="submit" className="w-full" size="lg" loading={busy}>Entrar</Button>
        <div className="flex justify-between text-sm">
          <Link to="/recuperar-senha" className="text-slate-500 hover:text-brand-600">Esqueci a senha</Link>
          <Link to="/cadastro" className="font-medium text-brand-600 hover:underline">Criar conta</Link>
        </div>
        {USING_EMULATORS && (
          <div className="rounded-xl bg-pearl-100 p-3 text-xs text-slate-600">
            <strong>Contas de teste (beta local):</strong>
            <br />Leitor: telefone <code>(84) 9 0000-0001</code>
            <br />Equipe: <code>bibliotecario@bae.local</code> · <code>admin@bae.local</code>
            <br />Senha de todas: <code>bae123</code>
          </div>
        )}
      </form>
    </AuthShell>
  )
}

export function Register() {
  const { signUp, user, loading } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: '', phone: '', email: '', password: '', confirm: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value })

  if (!loading && user && !busy) return <Navigate to="/minha-conta" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (form.name.trim().split(/\s+/).length < 2) return setError('Informe seu nome completo.')
    if (!normalizePhone(form.phone)) return setError('Informe um telefone válido com DDD, ex.: (84) 9 9999-9999.')
    if (form.password !== form.confirm) return setError('As senhas não conferem.')
    setBusy(true)
    try {
      await signUp(form.name, form.phone, form.email, form.password)
      navigate('/minha-conta', { replace: true })
    } catch (err) {
      setError(authErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell title="Criar conta" subtitle="Cadastre-se para solicitar livros e acompanhar prazos e multas.">
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert tone="red">{error}</Alert>}
        <Field label="Nome completo">
          <input className="input" autoComplete="name" required value={form.name} onChange={set('name')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Telefone / WhatsApp" hint="Você vai usar este número para entrar.">
            <input className="input" type="tel" autoComplete="tel" placeholder="(84) 9 9999-9999" required value={form.phone} onChange={set('phone')} />
          </Field>
          <Field label="E-mail (opcional)">
            <input className="input" type="email" autoComplete="email" value={form.email} onChange={set('email')} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Senha">
            <input className="input" type="password" autoComplete="new-password" minLength={6} required value={form.password} onChange={set('password')} />
          </Field>
          <Field label="Confirmar senha">
            <input className="input" type="password" autoComplete="new-password" minLength={6} required value={form.confirm} onChange={set('confirm')} />
          </Field>
        </div>
        <p className="text-xs text-slate-500">
          Seus dados são usados apenas pela biblioteca para controle de empréstimos e contato sobre devoluções.
        </p>
        <Button type="submit" className="w-full" size="lg" loading={busy}>Criar conta</Button>
        <p className="text-center text-sm text-slate-500">
          Já tem conta? <Link to="/entrar" className="font-medium text-brand-600 hover:underline">Entrar</Link>
        </p>
      </form>
    </AuthShell>
  )
}

export function ResetPassword() {
  const team = useDocument<{ names: string[] }>(teamRef)
  const names = team.data?.names ?? []
  return (
    <AuthShell title="Esqueci a senha" subtitle="A equipe da biblioteca cria uma senha nova para você.">
      <div className="space-y-5">
        <Alert tone="blue">
          Procure alguém da equipe da biblioteca nos horários de atendimento. Eles definem uma nova senha na hora
          e você já pode entrar.
        </Alert>
        {team.loading ? <Spinner /> : names.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">Quem pode ajudar:</p>
            <ul className="divide-y divide-pearl-100 rounded-xl border border-pearl-200">
              {names.map((n) => (
                <li key={n} className="flex items-center gap-3 px-3 py-2.5">
                  <Avatar name={n} />
                  <span className="font-medium">{n}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="rounded-xl bg-pearl-100 p-3 text-sm text-slate-600">
          <OpeningHours />
        </div>
        <p className="text-center text-sm"><Link to="/entrar" className="text-brand-600 hover:underline">Voltar para entrar</Link></p>
      </div>
    </AuthShell>
  )
}
