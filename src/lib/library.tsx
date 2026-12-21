import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { orderBy, query, setDoc, where } from 'firebase/firestore'
import { useAuth } from '../auth/AuthContext'
import { col, settingsRef, teamRef } from './db'
import { useDocument, useQuery } from './hooks'
import { findDuplicates, type DuplicatePair } from './duplicates'
import { DEFAULT_SETTINGS, type Copy, type Loan, type Member, type Settings, type Shelf, type Title } from './types'

interface LibraryValue {
  settings: Settings
  titles: Title[]
  titlesById: Map<string, Title>
  shelves: Shelf[]
  shelvesById: Map<string, Shelf>
  categoryName: (sigla: string) => string
  loadingCatalog: boolean
}

interface StaffValue {
  copies: Copy[]
  copiesById: Map<string, Copy>
  members: Member[]
  membersById: Map<string, Member>
  /** Possíveis cadastros duplicados (balcão × conta do site). */
  duplicates: DuplicatePair[]
  /** Pedidos, reservas e empréstimos em andamento. */
  openLoans: Loan[]
  /** Devolvidos com multa ainda não paga. */
  unpaidLoans: Loan[]
  loading: boolean
}

const LibraryContext = createContext<LibraryValue | null>(null)
const StaffContext = createContext<StaffValue | null>(null)

const byMap = <T extends { id: string }>(arr: T[]) => new Map(arr.map((x) => [x.id, x]))

export function LibraryProvider({ children }: { children: ReactNode }) {
  const settingsDoc = useDocument<Settings>(settingsRef)
  const titles = useQuery<Title>(query(col.titles, orderBy('title')))
  const shelves = useQuery<Shelf>(query(col.shelves, orderBy('order')))

  const value = useMemo<LibraryValue>(() => {
    const settings = { ...DEFAULT_SETTINGS, ...(settingsDoc.data ?? {}) }
    const cats = new Map(settings.categories.map((c) => [c.sigla, c.nome]))
    // Capas antigas servidas pelo próprio site (/capas/...) foram removidas do repositório:
    // esses livros contam como "sem capa" (a busca de capas em lote acha uma nova).
    const list = titles.data.map((t) => (t.coverUrl?.startsWith('/capas/') ? { ...t, coverUrl: '' } : t))
    return {
      settings,
      titles: list,
      titlesById: byMap(list),
      shelves: shelves.data,
      shelvesById: byMap(shelves.data),
      categoryName: (s) => cats.get(s) ?? s ?? '',
      loadingCatalog: titles.loading,
    }
  }, [settingsDoc.data, titles.data, titles.loading, shelves.data])

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>
}

/** Dados operacionais, assinados apenas quando há um bibliotecário logado. */
export function StaffDataProvider({ children }: { children: ReactNode }) {
  const { isStaff, isAdmin } = useAuth()
  const copies = useQuery<Copy>(isStaff ? col.copies : null, [isStaff])
  const members = useQuery<Member>(isStaff ? query(col.members, orderBy('nameSearch')) : null, [isStaff])
  const open = useQuery<Loan>(
    isStaff ? query(col.loans, where('status', 'in', ['solicitado', 'separado', 'emprestado'])) : null,
    [isStaff],
  )
  const unpaid = useQuery<Loan>(
    isStaff ? query(col.loans, where('status', '==', 'devolvido'), where('finePaid', '==', false)) : null,
    [isStaff],
  )

  // Mantém a lista pública de nomes da equipe (tela "Esqueci a senha") igual aos perfis atuais
  const team = useDocument<{ names: string[] }>(isAdmin ? teamRef : null, [isAdmin])
  const teamNames = useMemo(
    () => members.data
      .filter((m) => m.uid && m.status === 'ativo' && (m.role === 'bibliotecario' || m.role === 'admin'))
      .map((m) => m.name.trim())
      .sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [members.data],
  )
  useEffect(() => {
    if (!isAdmin || members.loading || team.loading || !teamNames.length) return
    if (JSON.stringify(team.data?.names ?? []) === JSON.stringify(teamNames)) return
    void setDoc(teamRef, { names: teamNames }).catch(() => {})
  }, [isAdmin, members.loading, team.loading, team.data, teamNames])

  const value = useMemo<StaffValue>(
    () => ({
      copies: copies.data,
      copiesById: byMap(copies.data),
      members: members.data,
      membersById: byMap(members.data),
      duplicates: findDuplicates(members.data),
      openLoans: open.data,
      unpaidLoans: unpaid.data,
      loading: copies.loading || members.loading || open.loading,
    }),
    [copies.data, members.data, open.data, unpaid.data, copies.loading, members.loading, open.loading],
  )
  return <StaffContext.Provider value={value}>{children}</StaffContext.Provider>
}

export function useLibrary() {
  const ctx = useContext(LibraryContext)
  if (!ctx) throw new Error('useLibrary fora do LibraryProvider')
  return ctx
}

export function useStaffData() {
  const ctx = useContext(StaffContext)
  if (!ctx) throw new Error('useStaffData fora do StaffDataProvider')
  return ctx
}
