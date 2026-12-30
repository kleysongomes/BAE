import { useState, type ReactNode } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router'
import {
  BookOpen,
  ClipboardList,
  Heart,
  LayoutDashboard,
  BookPlus,
  Library,
  LogOut,
  Megaphone,
  Menu,
  ScanBarcode,
  Settings as SettingsIcon,
  Tags,
  UserRound,
  Users,
  X,
  Rows3,
  ArrowLeftRight,
} from 'lucide-react'
import { useAuth, useSignOutToHome } from '../auth/AuthContext'
import { useStaffData } from '../lib/library'
import { useWishlist } from '../lib/wishlist'
import { isOverdue } from '../lib/format'
import { USING_EMULATORS } from '../lib/firebase'
import { Avatar, Spinner, cx } from './ui'
import { useOpeningShort } from './schedule'
import { PropagandaBanner } from './Propaganda'
import { CompleteProfile } from './CompleteProfile'

export function Logo({ compact, light, responsive }: { compact?: boolean; light?: boolean; responsive?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-3">
      <img src="/logo-simbolo.png" alt="" className={compact ? 'h-8' : 'h-10'} />
      <div className="leading-tight">
        <div className={cx('font-serif text-lg font-bold tracking-wide', light ? 'text-white' : 'text-brand-600')}>BAE</div>
        <div className={cx('text-[0.65rem] font-medium tracking-wider uppercase', light ? 'text-brand-100' : 'text-slate-500', responsive && 'sm:whitespace-nowrap lg:hidden xl:block')}>
          Biblioteca Adventista da Esperança
        </div>
      </div>
    </Link>
  )
}

function DevBanner() {
  if (!USING_EMULATORS) return null
  return (
    <div className="no-print bg-gold-100 px-4 py-1 text-center text-xs text-gold-700">
      Versão beta · banco de dados local (Firebase Emulator)
    </div>
  )
}

/** Layout público / do leitor. */
export function ReaderLayout() {
  const { user, member, isStaff, memberMissing } = useAuth()
  const signOutToHome = useSignOutToHome()
  const [open, setOpen] = useState(false)
  const link = ({ isActive }: { isActive: boolean }) =>
    cx('rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition', isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:text-brand-600')

  return (
    <div className="flex min-h-screen flex-col">
      <DevBanner />
      <header className="no-print sticky top-0 z-30 border-b border-pearl-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Logo responsive />
          <nav className="hidden items-center gap-1 lg:flex">
            <NavLink to="/" end className={link}>Catálogo</NavLink>
            <NavLink to="/livros-pdf" className={link}>Livros em PDF</NavLink>
            {user && <NavLink to="/minha-conta" className={link}>Meus livros</NavLink>}
            {user && <NavLink to="/ranking" className={link}>Ranking</NavLink>}
            {isStaff && (
              <Link to="/admin" className="ml-2 rounded-lg bg-brand-500 px-3 py-2 text-sm font-medium whitespace-nowrap text-white hover:bg-brand-600">
                Área do bibliotecário
              </Link>
            )}
          </nav>
          <div className="flex shrink-0 items-center gap-2">
            {user && <WishlistLink />}
            <div className="hidden items-center gap-2 lg:flex">
              {user ? (
                <>
                  <Link to="/perfil" title="Meu perfil" className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-pearl-100">
                    <Avatar name={member?.name ?? user.email ?? ''} avatar={member?.avatar} className="size-8" />
                    <span className={cx('max-w-[8rem] truncate text-sm font-medium', isStaff && 'sr-only')}>{member?.name.split(' ')[0]}</span>
                  </Link>
                  <button onClick={signOutToHome} className="rounded-lg p-2 text-slate-500 hover:bg-pearl-100" title="Sair">
                    <LogOut className="size-4" />
                  </button>
                </>
              ) : (
                <>
                  <Link to="/entrar" className="rounded-lg px-3 py-2 text-sm font-medium text-brand-600 hover:bg-brand-50">Entrar</Link>
                  <Link to="/cadastro" className="rounded-lg bg-gold-400 px-3 py-2 text-sm font-semibold text-brand-900 hover:bg-gold-300">
                    Criar conta
                  </Link>
                </>
              )}
            </div>
            <button className="rounded-lg p-2 lg:hidden" onClick={() => setOpen(!open)} aria-label="Menu">
              {open ? <X /> : <Menu />}
            </button>
          </div>
        </div>
        {open && (
          <div className="border-t border-pearl-200 px-4 py-3 lg:hidden" onClick={() => setOpen(false)}>
            <nav className="flex flex-col gap-1">
              <NavLink to="/" end className={link}>Catálogo</NavLink>
              <NavLink to="/livros-pdf" className={link}>Livros em PDF</NavLink>
              {user && <NavLink to="/minha-conta" className={link}>Meus livros</NavLink>}
              {user && <NavLink to="/lista-de-desejos" className={link}>Lista de desejos</NavLink>}
              {user && <NavLink to="/ranking" className={link}>Ranking</NavLink>}
              {user && <NavLink to="/perfil" className={link}>Meu perfil</NavLink>}
              {isStaff && <NavLink to="/admin" className={link}>Área do bibliotecário</NavLink>}
              {user ? (
                <button onClick={signOutToHome} className="rounded-lg px-3 py-2 text-left text-sm text-slate-600">Sair</button>
              ) : (
                <>
                  <NavLink to="/entrar" className={link}>Entrar</NavLink>
                  <NavLink to="/cadastro" className={link}>Criar conta</NavLink>
                </>
              )}
            </nav>
          </div>
        )}
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:py-8">
        {memberMissing ? <CompleteProfile /> : <Outlet />}
      </main>
      <footer className="no-print border-t border-pearl-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-slate-500 sm:flex-row">
          <span>Biblioteca Adventista da Esperança · IASD Cidade da Esperança</span>
          <FooterHours />
          <span>“Lâmpada para os meus pés é a tua palavra.” Sl 119:105</span>
        </div>
      </footer>
      <PropagandaBanner />
    </div>
  )
}

function WishlistLink() {
  const { titles } = useWishlist()
  const count = titles.length
  return (
    <NavLink
      to="/lista-de-desejos"
      title="Lista de desejos"
      aria-label={`Lista de desejos (${count} ${count === 1 ? 'livro' : 'livros'})`}
      className={({ isActive }) => cx('relative rounded-lg p-2 transition', isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-pearl-100')}
    >
      <Heart className="size-5" />
      {count > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-gold-400 px-1 text-center text-[0.65rem] leading-4 font-bold text-brand-900">{count}</span>
      )}
    </NavLink>
  )
}

interface NavItem {
  to: string
  label: string
  icon: ReactNode
  badge?: number
  badgeTone?: 'gold' | 'red'
  end?: boolean
}

/** Layout da área do bibliotecário. */
export function StaffLayout() {
  const { member, isStaff, loading } = useAuth()
  const signOutToHome = useSignOutToHome()
  const { openLoans, duplicates } = useStaffData()
  const [open, setOpen] = useState(false)
  const location = useLocation()

  if (loading) return <Spinner />
  if (!isStaff) return <Navigate to="/entrar" state={{ from: location.pathname }} replace />

  const pending = openLoans.filter((l) => l.status === 'solicitado').length
  const overdue = openLoans.filter((l) => isOverdue(l)).length

  const items: NavItem[] = [
    { to: '/admin', label: 'Painel', icon: <LayoutDashboard className="size-4" />, end: true },
    { to: '/admin/atendimento', label: 'Atendimento', icon: <ScanBarcode className="size-4" /> },
    { to: '/admin/pedidos', label: 'Pedidos', icon: <ClipboardList className="size-4" />, badge: pending, badgeTone: 'gold' },
    { to: '/admin/emprestimos', label: 'Empréstimos', icon: <ArrowLeftRight className="size-4" />, badge: overdue, badgeTone: 'red' },
    { to: '/admin/acervo', label: 'Acervo', icon: <Library className="size-4" /> },
    { to: '/admin/cadastro-rapido', label: 'Cadastro rápido', icon: <BookPlus className="size-4" /> },
    { to: '/admin/prateleiras', label: 'Prateleiras', icon: <Rows3 className="size-4" /> },
    { to: '/admin/etiquetas', label: 'Etiquetas', icon: <Tags className="size-4" /> },
    { to: '/admin/leitores', label: 'Leitores', icon: <Users className="size-4" />, badge: duplicates.length, badgeTone: 'gold' },
  ]
  if (member?.role === 'admin') {
    items.push({ to: '/admin/propaganda', label: 'Propaganda', icon: <Megaphone className="size-4" /> })
    items.push({ to: '/admin/configuracoes', label: 'Configurações', icon: <SettingsIcon className="size-4" /> })
  }

  const nav = (
    <nav className="flex flex-col gap-0.5">
      {items.map((it) => (
        <NavLink
          key={it.to}
          to={it.to}
          end={it.end}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            cx(
              'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition',
              isActive ? 'bg-white/15 text-white' : 'text-brand-100 hover:bg-white/10 hover:text-white',
            )
          }
        >
          {it.icon}
          <span className="flex-1">{it.label}</span>
          {!!it.badge && (
            <span className={cx('rounded-full px-1.5 py-0.5 text-[0.65rem] font-bold', it.badgeTone === 'red' ? 'bg-red-500 text-white' : 'bg-gold-400 text-brand-900')}>
              {it.badge}
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  )

  const sidebar = (
    <div className="flex h-full flex-col gap-6 bg-gradient-to-b from-brand-700 to-brand-900 p-4">
      <div className="rounded-xl bg-white px-3 py-3">
        <Logo compact />
      </div>
      {nav}
      <div className="mt-auto flex flex-col gap-2 border-t border-white/10 pt-4">
        <Link to="/" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-brand-100 hover:bg-white/10 hover:text-white">
          <BookOpen className="size-4" /> Ver catálogo público
        </Link>
        <Link to="/perfil" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-brand-100 hover:bg-white/10 hover:text-white">
          <UserRound className="size-4" /> {member?.name.split(' ')[0]}
        </Link>
        <button onClick={signOutToHome} className="flex items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-brand-100 hover:bg-white/10 hover:text-white">
          <LogOut className="size-4" /> Sair
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen flex-col">
      <DevBanner />
      <div className="flex flex-1">
        <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 lg:block">{sidebar}</aside>
        {open && (
          <div className="no-print fixed inset-0 z-40 lg:hidden" onClick={() => setOpen(false)}>
            <div className="absolute inset-0 bg-brand-900/50" />
            <aside className="absolute inset-y-0 left-0 w-72" onClick={(e) => e.stopPropagation()}>{sidebar}</aside>
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-pearl-200 bg-white/90 px-4 py-2.5 backdrop-blur lg:hidden">
            <button onClick={() => setOpen(true)} className="rounded-lg p-2 hover:bg-pearl-100" aria-label="Menu">
              <Menu />
            </button>
            <Logo compact />
            <Link to="/admin/atendimento" className="rounded-lg bg-brand-500 p-2 text-white" aria-label="Atendimento">
              <ScanBarcode className="size-5" />
            </Link>
          </header>
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 md:px-8 md:py-8">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  )
}

/** Exige login (qualquer papel). */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <Spinner />
  if (!user) return <Navigate to="/entrar" state={{ from: location.pathname }} replace />
  return <>{children}</>
}


function FooterHours() {
  const hours = useOpeningShort()
  if (!hours) return null
  return <span className="font-medium text-slate-600">Atendimento: {hours}</span>
}
