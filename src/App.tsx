import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AuthProvider } from './auth/AuthContext'
import { LibraryProvider, StaffDataProvider } from './lib/library'
import { WishlistProvider } from './lib/wishlist'
import { ToastProvider } from './components/toast'
import { Spinner } from './components/ui'
import { ReaderLayout, RequireAuth, StaffLayout } from './components/Layout'
import { Login, Register, ResetPassword } from './pages/Auth'
import Catalog from './pages/reader/Catalog'
import TitleDetail from './pages/reader/TitleDetail'
import MyLoans from './pages/reader/MyLoans'
import Wishlist from './pages/reader/Wishlist'
import Profile from './pages/reader/Profile'
const Ranking = lazy(() => import('./pages/reader/Ranking'))
const FreeBooks = lazy(() => import('./pages/reader/FreeBooks'))
const FreeBookDetail = lazy(() => import('./pages/reader/FreeBookDetail'))
const Dashboard = lazy(() => import('./pages/staff/Dashboard'))
const Circulation = lazy(() => import('./pages/staff/Circulation'))
const Requests = lazy(() => import('./pages/staff/Requests'))
const Loans = lazy(() => import('./pages/staff/Loans'))
const Collection = lazy(() => import('./pages/staff/Collection'))
const TitleAdmin = lazy(() => import('./pages/staff/TitleAdmin'))
const Shelves = lazy(() => import('./pages/staff/Shelves'))
const ShelfDetail = lazy(() => import('./pages/staff/ShelfDetail'))
const Labels = lazy(() => import('./pages/staff/Labels'))
const Members = lazy(() => import('./pages/staff/Members'))
const MemberDetail = lazy(() => import('./pages/staff/MemberDetail'))
const SettingsPage = lazy(() => import('./pages/staff/Settings'))
const ImportPage = lazy(() => import('./pages/staff/Import'))
const ImportBiblivrePage = lazy(() => import('./pages/staff/ImportBiblivre'))
const QuickAddPage = lazy(() => import('./pages/staff/QuickAdd'))
const PropagandaPage = lazy(() => import('./pages/staff/PropagandaAdmin'))
import NotFound from './pages/NotFound'

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <LibraryProvider>
          <WishlistProvider>
            <StaffDataProvider>
              <BrowserRouter>
                <Suspense fallback={<Spinner />}>
                <Routes>
                  <Route element={<ReaderLayout />}>
                    <Route index element={<Catalog />} />
                    <Route path="livro/:id" element={<TitleDetail />} />
                    <Route path="entrar" element={<Login />} />
                    <Route path="cadastro" element={<Register />} />
                    <Route path="recuperar-senha" element={<ResetPassword />} />
                    <Route path="minha-conta" element={<RequireAuth><MyLoans /></RequireAuth>} />
                    <Route path="lista-de-desejos" element={<RequireAuth><Wishlist /></RequireAuth>} />
                    <Route path="perfil" element={<RequireAuth><Profile /></RequireAuth>} />
                    <Route path="ranking" element={<RequireAuth><Ranking /></RequireAuth>} />
                    <Route path="livros-pdf" element={<FreeBooks />} />
                    <Route path="livros-pdf/google/:id" element={<FreeBookDetail google />} />
                    <Route path="livros-pdf/:id" element={<FreeBookDetail />} />
                    <Route path="livros-gratis" element={<Navigate to="/livros-pdf" replace />} />
                    <Route path="*" element={<NotFound />} />
                  </Route>
                  <Route path="admin" element={<StaffLayout />}>
                    <Route index element={<Dashboard />} />
                    <Route path="atendimento" element={<Circulation />} />
                    <Route path="pedidos" element={<Requests />} />
                    <Route path="emprestimos" element={<Loans />} />
                    <Route path="acervo" element={<Collection />} />
                    <Route path="acervo/:id" element={<TitleAdmin />} />
                    <Route path="cadastro-rapido" element={<QuickAddPage />} />
                    <Route path="prateleiras" element={<Shelves />} />
                    <Route path="prateleiras/:id" element={<ShelfDetail />} />
                    <Route path="etiquetas" element={<Labels />} />
                    <Route path="leitores" element={<Members />} />
                    <Route path="leitores/:id" element={<MemberDetail />} />
                    <Route path="configuracoes" element={<SettingsPage />} />
                    <Route path="propaganda" element={<PropagandaPage />} />
                    <Route path="importar" element={<ImportPage />} />
                    <Route path="importar-biblivre" element={<ImportBiblivrePage />} />
                  </Route>
                </Routes>
                </Suspense>
              </BrowserRouter>
            </StaffDataProvider>
          </WishlistProvider>
        </LibraryProvider>
      </AuthProvider>
    </ToastProvider>
  )
}
