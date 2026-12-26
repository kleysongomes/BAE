import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  updateProfile,
  type User,
} from 'firebase/auth'
import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore'
import { useNavigate } from 'react-router'
import { auth, db } from '../lib/firebase'
import { createOwnMember, type StaffRef } from '../lib/db'
import type { Member } from '../lib/types'
import { normalizePhone, phoneLoginEmail, PHONE_LOGIN_DOMAIN } from '../lib/format'

/** Converte o que a pessoa digitou no login (telefone ou e-mail) no identificador do Firebase Auth. */
/**
 * E-mails de login a tentar, em ordem. Para telefone de celular tenta também a forma
 * antiga sem o 9 (contas que tenham sido criadas assim continuam entrando).
 */
function loginToAuthEmails(login: string): string[] {
  const v = login.trim()
  if (v.includes('@')) return [v.toLowerCase()]
  const digits = normalizePhone(v)
  if (!digits) throw Object.assign(new Error('Informe o telefone com DDD (ou o e-mail).'), { code: 'bae/invalid-login' })
  const out = [phoneLoginEmail(digits)]
  if (digits.length === 11 && digits[2] === '9' && /[6-9]/.test(digits[3])) out.push(phoneLoginEmail(digits.slice(0, 2) + digits.slice(3)))
  return out
}

const NOT_FOUND = new Set(['auth/invalid-credential', 'auth/user-not-found', 'auth/wrong-password', 'auth/invalid-login-credentials'])

/** sha256 (hex minúsculo) do e-mail normalizado: id do apontamento em loginAliases. */
async function emailHash(email: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Login (e-mail interno) de uma conta de telefone que tenha esse e-mail no cadastro. */
async function aliasFor(email: string): Promise<string | null> {
  try {
    const snap = await getDoc(doc(db, 'loginAliases', await emailHash(email)))
    return snap.exists() ? (snap.data().authEmail as string) : null
  } catch {
    return null
  }
}

interface AuthValue {
  user: User | null
  member: Member | null
  loading: boolean
  isStaff: boolean
  isAdmin: boolean
  /** Entrou, mas a conta não tem cadastro (apagado no banco): o site pede para completar. */
  memberMissing: boolean
  staffRef: StaffRef | null
  /** Entra com telefone (padrão) ou e-mail. */
  signIn: (login: string, password: string) => Promise<void>
  /** Cria conta: telefone obrigatório (é o login); e-mail opcional, só para contato. */
  signUp: (name: string, phone: string, email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [member, setMember] = useState<Member | null>(null)
  const [authReady, setAuthReady] = useState(false)
  // uid para o qual o perfil (members/{uid}) já foi carregado; evita a janela em que
  // o usuário já entrou mas o papel ainda não chegou
  const [memberFor, setMemberFor] = useState<string | null | undefined>(undefined)
  // uid cuja conta o servidor confirmou NÃO ter cadastro (members/{uid} não existe)
  const [missingFor, setMissingFor] = useState<string | null>(null)

  useEffect(() => onAuthStateChanged(auth, (u) => {
    setUser(u)
    setAuthReady(true)
  }), [])

  useEffect(() => {
    if (!user) {
      setMember(null)
      setMemberFor(null)
      return
    }
    // O cache offline pode entregar primeiro um perfil desatualizado (ex.: papel antigo).
    // Espera a confirmação do servidor; sem internet, aceita o cache após 3 s.
    const fallback = setTimeout(() => setMemberFor(user.uid), 3000)
    const unsub = onSnapshot(
      doc(db, 'members', user.uid),
      { includeMetadataChanges: true },
      (snap) => {
        setMember(snap.exists() ? ({ id: snap.id, ...snap.data() } as Member) : null)
        if (!snap.metadata.fromCache) setMissingFor(snap.exists() ? null : user.uid)
        if (!snap.metadata.fromCache) {
          clearTimeout(fallback)
          setMemberFor(user.uid)
        }
      },
      () => setMemberFor(user.uid),
    )
    return () => {
      clearTimeout(fallback)
      unsub()
    }
  }, [user])

  // Contas de telefone com e-mail no cadastro: registra o apontamento para também entrar pelo e-mail.
  const aliasEmail = member?.email?.trim().toLowerCase() ?? ''
  useEffect(() => {
    if (!user?.email?.endsWith('@' + PHONE_LOGIN_DOMAIN) || !aliasEmail.includes('@') || member?.id !== user.uid) return
    void emailHash(aliasEmail)
      .then((h) => setDoc(doc(db, 'loginAliases', h), { email: aliasEmail, authEmail: user.email, uid: user.uid }))
      .catch(() => {}) // e-mail já usado por outra conta, ou sem rede: o login por telefone continua valendo
  }, [user, aliasEmail, member?.id])

  const value = useMemo<AuthValue>(() => {
    const memberLoading = user ? memberFor !== user.uid : memberFor === undefined
    const active = member?.status === 'ativo'
    const isStaff = !!member && active && (member.role === 'bibliotecario' || member.role === 'admin')
    return {
      user,
      member,
      loading: !authReady || memberLoading,
      isStaff,
      isAdmin: !!member && active && member.role === 'admin',
      memberMissing: !!user && !member && missingFor === user.uid,
      staffRef: isStaff && member ? { id: member.id, name: member.name } : null,
      signIn: async (login, password) => {
        const emails = loginToAuthEmails(login)
        for (let i = 0; i < emails.length; i++) {
          try {
            await signInWithEmailAndPassword(auth, emails[i], password)
            return
          } catch (e) {
            const code = (e as { code?: string }).code ?? ''
            if (!NOT_FOUND.has(code)) throw e
            if (i < emails.length - 1) continue
            // E-mail que não é login: pode ser o e-mail de contato de uma conta criada por telefone
            const alias = login.includes('@') ? await aliasFor(emails[0]) : null
            if (!alias) throw e
            await signInWithEmailAndPassword(auth, alias, password)
            return
          }
        }
      },
      signUp: async (name, phone, email, password) => {
        const digits = normalizePhone(phone)
        if (!digits) throw new Error('Informe um telefone válido com DDD, ex.: (84) 9 9999-9999.')
        const cred = await createUserWithEmailAndPassword(auth, phoneLoginEmail(digits), password)
        await updateProfile(cred.user, { displayName: name })
        await createOwnMember(cred.user.uid, name, email, digits, digits)
      },
      signOut: () => fbSignOut(auth),
    }
  }, [user, member, authReady, memberFor, missingFor])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth fora do AuthProvider')
  return ctx
}

/** Traduz erros do Firebase Auth para mensagens amigáveis. */
export function authErrorMessage(e: unknown): string {
  const code = (e as { code?: string })?.code ?? ''
  const map: Record<string, string> = {
    'auth/invalid-credential': 'Telefone/e-mail ou senha incorretos.',
    'bae/invalid-login': 'Informe o telefone com DDD (ou o e-mail).',
    'auth/invalid-email': 'E-mail inválido.',
    'auth/user-not-found': 'Telefone/e-mail ou senha incorretos.',
    'auth/wrong-password': 'Telefone/e-mail ou senha incorretos.',
    'auth/email-already-in-use': 'Já existe uma conta com esse telefone. Tente entrar.',
    'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
    'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
    'auth/network-request-failed': 'Sem conexão com o servidor. Verifique a internet.',
  }
  return map[code] ?? (e instanceof Error ? e.message : 'Ocorreu um erro inesperado.')
}

/**
 * Sair da conta indo para o catálogo. Navega antes de sair para que as páginas protegidas
 * não guardem "de onde veio" e a pessoa, ao entrar de novo, não volte para a tela anterior.
 */
export function useSignOutToHome() {
  const { signOut } = useAuth()
  const navigate = useNavigate()
  return () => {
    navigate('/', { replace: true })
    void signOut()
  }
}
