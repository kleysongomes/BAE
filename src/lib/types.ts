import type { Timestamp } from 'firebase/firestore'
import { DEFAULT_OPENING_HOURS, type OpeningSlot } from './schedule'

export type Role = 'leitor' | 'bibliotecario' | 'admin'
export type MemberStatus = 'ativo' | 'bloqueado'

/** Acervo antigo = exemplar identificado por código legado; acervo novo = código alfanumérico do sistema. */
export type Acervo = 'novo' | 'antigo'

export type CopyStatus =
  | 'disponivel'
  | 'reservado'
  | 'emprestado'
  | 'manutencao'
  | 'extraviado'
  | 'baixado'

/**
 * Ciclo de um empréstimo:
 * solicitado (leitor pediu) → separado (bibliotecário aprovou e reservou um exemplar)
 * → emprestado (entregue no balcão) → devolvido.
 * Saídas alternativas: cancelado, recusado.
 */
export type LoanStatus =
  | 'solicitado'
  | 'separado'
  | 'emprestado'
  | 'devolvido'
  | 'cancelado'
  | 'recusado'

export interface Category {
  sigla: string
  nome: string
}

export interface Settings {
  libraryName: string
  loanDays: number
  finePerDay: number
  maxActiveLoans: number
  pickupDays: number
  /** Horários de atendimento (os prazos caem sempre num dia de atendimento). */
  openingHours: OpeningSlot[]
  maxRenewals: number
  codePrefix: string
  codeDigits: number
  categories: Category[]
  rulesText: string
}

export interface Title {
  id: string
  title: string
  subtitle?: string
  author: string
  category: string // sigla
  publisher?: string
  year?: number | null
  isbn?: string
  edition?: string
  pages?: number | null
  /** Números dos livros do Biblivre (sistema antigo) que viraram este título na importação do backup. */
  biblivreIds?: number[]
  synopsis?: string
  /** 'google' = busca automática; 'ia' = resposta importada do Gemini (a equipe pode editar). */
  synopsisSource?: 'google' | 'manual' | 'ia'
  /** Quando a busca automática de sinopse já procurou este livro (achando ou não). */
  synopsisCheckedAt?: Timestamp
  coverUrl?: string
  /** Quando a busca automática de capa já procurou este livro (achando ou não). */
  coverCheckedAt?: Timestamp
  searchText: string
  total: number
  available: number
  createdAt?: Timestamp
  updatedAt?: Timestamp
}

export interface Copy {
  id: string
  titleId: string
  titleName: string
  author: string
  /** Código novo (alfanumérico do sistema). Nulo para exemplares do acervo antigo ainda não reetiquetados. */
  code: string | null
  /** Código legado (numeração antiga da biblioteca). */
  legacyCode: string | null
  acervo: Acervo
  shelfId: string | null
  status: CopyStatus
  currentLoanId: string | null
  labelPrinted: boolean
  notes?: string
  createdAt?: Timestamp
  updatedAt?: Timestamp
}

export interface Shelf {
  id: string
  code: string
  name: string
  description?: string
  location?: string
  color: string
  order: number
  createdAt?: Timestamp
}

export interface Member {
  id: string
  uid: string | null
  name: string
  nameSearch: string
  phone: string
  email: string
  role: Role
  status: MemberStatus
  origin: 'cadastro' | 'balcao' | 'importado'
  /** Perfil de equipe definido para quem ainda não tem conta; aplicado ao vincular a conta do site. */
  pendingRole?: Role | null
  /** Telefone (só dígitos) usado para entrar no site, quando a conta foi criada pelo telefone. */
  loginPhone?: string | null
  /** Contas do site que a equipe confirmou NÃO serem a mesma pessoa (some do alerta de duplicados). */
  notDuplicateOf?: string[]
  /** Última senha definida pela equipe (quem e quando). */
  passwordSetBy?: { id: string; name: string }
  passwordSetAt?: Timestamp
  notes?: string
  /** Foto de perfil escolhida (nome do arquivo em src/assets/avatares). */
  avatar?: string | null
  createdAt?: Timestamp
  updatedAt?: Timestamp
}

/**
 * Linha do ranking de leitores (coleção pública para quem está logado: ranking/{memberId}).
 * Conta os livros devolvidos; `years` guarda a contagem por ano da devolução.
 */
export interface RankingEntry {
  id: string
  /** Nome curto (primeiro nome + inicial do último), nunca o nome completo. */
  name: string
  avatar?: string | null
  /** Livros da biblioteca devolvidos. */
  count: number
  years?: Record<string, number>
  /** Livros em PDF diferentes que a pessoa baixou pelo site. */
  pdfs?: number
  /** A pessoa pediu para não aparecer no ranking. */
  hidden?: boolean
}

/** Banner de propaganda no rodapé do site (settings/propaganda). */
export interface Propaganda {
  active: boolean
  /** Imagem comprimida no navegador, gravada como data URL. */
  image: string
  text: string
  linkUrl: string
  /** Texto exibido no lugar do endereço do link. */
  linkLabel: string
  /** Depois de fechado, volta a aparecer para quem está logado após estes minutos. */
  reopenMinutes: number
  /** Muda a cada publicação: um banner novo aparece mesmo para quem fechou o anterior. */
  version: number
  updatedAt?: Timestamp
}

export interface Loan {
  id: string
  memberId: string
  memberName: string
  memberPhone: string
  titleId: string
  titleName: string
  copyId: string | null
  copyCode: string | null
  acervo: Acervo | null
  status: LoanStatus
  requestNote?: string
  decisionNote?: string
  requestedAt: Timestamp
  separatedAt?: Timestamp | null
  pickupBy?: Timestamp | null
  checkoutAt?: Timestamp | null
  dueDate?: Timestamp | null
  returnedAt?: Timestamp | null
  closedAt?: Timestamp | null
  renewals: number
  /** Multa que havia ao renovar um livro atrasado: o bibliotecário decidiu receber ou perdoar. */
  renewalFine?: { amount: number; paid: boolean; byName: string; at: Timestamp }
  finePerDay: number
  fineAmount: number
  finePaid: boolean
  finePaidAt?: Timestamp | null
  attendantId?: string | null
  attendantName?: string | null
  returnNote?: string
  updatedAt?: Timestamp
}

export const DEFAULT_SETTINGS: Settings = {
  libraryName: 'Biblioteca Adventista da Esperança',
  loanDays: 14,
  finePerDay: 0.25,
  maxActiveLoans: 3,
  pickupDays: 3,
  openingHours: DEFAULT_OPENING_HOURS,
  maxRenewals: 1,
  codePrefix: 'BAE',
  codeDigits: 5,
  categories: [
    { sigla: 'BIB', nome: 'Bíblias' },
    { sigla: 'EP', nome: 'Espírito de Profecia' },
    { sigla: 'SA', nome: 'Saúde' },
    { sigla: 'PF', nome: 'Profecia' },
    { sigla: 'FT', nome: 'Fim dos Tempos' },
    { sigla: 'BI', nome: 'Biografias' },
    { sigla: 'GM', nome: 'Guias e Manuais' },
    { sigla: 'VC', nome: 'Vida Cristã' },
    { sigla: 'IN', nome: 'Infantil' },
    { sigla: 'MOR', nome: 'Mordomia Cristã' },
    { sigla: 'DE', nome: 'Devocionais' },
    { sigla: 'JU', nome: 'Juvenil' },
    { sigla: 'JO', nome: 'Jovens' },
    { sigla: 'EV', nome: 'Evangelismo' },
    { sigla: 'MOT', nome: 'Motivacional' },
    { sigla: 'FR', nome: 'Família e Relacionamento' },
  ],
  rulesText:
    'Devolva até a data indicada. Em caso de atraso, multa de R$ 0,25 por dia e por livro. Livro danificado ou extraviado deve ser reposto (mesmo título) ou pago pelo valor definido pela direção.',
}

export const COPY_STATUS_LABEL: Record<CopyStatus, string> = {
  disponivel: 'Disponível',
  reservado: 'Reservado',
  emprestado: 'Emprestado',
  manutencao: 'Em manutenção',
  extraviado: 'Extraviado',
  baixado: 'Baixado',
}

export const LOAN_STATUS_LABEL: Record<LoanStatus, string> = {
  solicitado: 'Aguardando aprovação',
  separado: 'Pronto para retirada',
  emprestado: 'Emprestado',
  devolvido: 'Devolvido',
  cancelado: 'Cancelado',
  recusado: 'Recusado',
}

export const ROLE_LABEL: Record<Role, string> = {
  leitor: 'Leitor',
  bibliotecario: 'Bibliotecário',
  admin: 'Administrador',
}
