import {
  Timestamp,
  arrayUnion,
  addDoc,
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  increment,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
  type Transaction,
} from 'firebase/firestore'
import { auth, db } from './firebase'
import { formatNewCode, normalizeCode } from './codes'
import { pickupDeadline, returnDeadline } from './schedule'
import { borrowBlock, cleanName, fmtPhone, lateDays, loanFine, loanPendency, normalize, round2, toDate } from './format'
import { ROLE_LABEL } from './types'
import { randomAvatar } from './avatars'
import type { Acervo, Copy, CopyStatus, Loan, Member, Role, Settings, Shelf, Title } from './types'

// ───────────────────────── Referências ─────────────────────────

export const col = {
  titles: collection(db, 'titles'),
  copies: collection(db, 'copies'),
  shelves: collection(db, 'shelves'),
  members: collection(db, 'members'),
  loans: collection(db, 'loans'),
  ranking: collection(db, 'ranking'),
}
export const settingsRef = doc(db, 'settings', 'general')
/** Banner de propaganda do site (só o administrador grava). */
export const propagandaRef = doc(db, 'settings', 'propaganda')
/** Resultado da busca automática de sinopse (null = procurado e não encontrado). */
export async function setFoundSynopsis(titleId: string, text: string | null) {
  await updateDoc(doc(col.titles, titleId), {
    ...(text ? { synopsis: text, synopsisSource: 'google' } : {}),
    synopsisCheckedAt: now(),
  })
}

/** Resultado da busca automática de capa (null = procurado e não encontrado). */
export async function setFoundCover(titleId: string, url: string | null) {
  await updateDoc(doc(col.titles, titleId), {
    ...(url ? { coverUrl: url } : {}),
    coverCheckedAt: now(),
  })
}

/** Nomes da equipe (público): a tela "Esqueci a senha" diz a quem procurar. */
export const teamRef = doc(db, 'settings', 'equipe')

/** A equipe define uma nova senha para o leitor (função do servidor em /api/definir-senha). */
/** Chama uma função do servidor como o usuário logado. */
async function callApi<T>(path: string, body: unknown, fallback: string): Promise<T> {
  const token = await auth.currentUser?.getIdToken()
  if (!token) throw new LibraryError('Entre novamente na sua conta.')
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  }).catch(() => null)
  if (!r) throw new LibraryError('Sem conexão com o servidor.')
  const j = (await r.json().catch(() => ({}))) as T & { error?: string }
  if (!r.ok) throw new LibraryError(j.error ?? fallback)
  return j
}

/** Só administrador: exclui o cadastro e a conta de login (função do servidor /api/excluir-conta). */
export function deleteMemberAccount(memberId: string) {
  return callApi<{ authDeleted: boolean; loansKept: number }>('/api/excluir-conta', { memberId }, 'Não foi possível excluir o cadastro.')
}

/** Só administrador: apaga a conta de login que ficou sem cadastro, liberando o telefone. */
export function freePhoneLogin(phone: string) {
  return callApi<{ freed: string[] }>('/api/excluir-conta', { phone }, 'Não foi possível liberar o telefone.')
}

export async function staffSetPassword(uid: string, password: string) {
  const token = await auth.currentUser?.getIdToken()
  if (!token) throw new LibraryError('Entre novamente na sua conta.')
  const r = await fetch('/api/definir-senha', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ uid, password }),
  }).catch(() => null)
  if (!r) throw new LibraryError('Sem conexão com o servidor.')
  const j = (await r.json().catch(() => ({}))) as { error?: string }
  if (!r.ok) throw new LibraryError(j.error ?? 'Não foi possível trocar a senha.')
}
const counterRef = doc(db, 'counters', 'copyCode')
const codeRef = (code: string) => doc(db, 'codes', code)

export interface StaffRef {
  id: string
  name: string
}

export class LibraryError extends Error {}

const now = () => Timestamp.now()

function withId<T>(snap: { id: string; data: () => unknown }): T {
  return { id: snap.id, ...(snap.data() as object) } as T
}

// ───────────────────────── Configurações ─────────────────────────

export async function saveSettings(s: Settings) {
  await setDoc(settingsRef, s, { merge: true })
}

// ───────────────────────── Títulos (obras) ─────────────────────────

export type TitleInput = Pick<
  Title,
  'title' | 'author' | 'category' | 'subtitle' | 'publisher' | 'year' | 'isbn' | 'edition' | 'pages' | 'synopsis' | 'coverUrl'
>

export function titleSearchText(t: Pick<Title, 'title' | 'subtitle' | 'author' | 'publisher' | 'isbn'>) {
  return normalize([t.title, t.subtitle, t.author, t.publisher, t.isbn].filter(Boolean).join(' '))
}

export async function createTitle(input: TitleInput): Promise<string> {
  const data = {
    ...input,
    title: cleanName(input.title),
    author: cleanName(input.author || ''),
    searchText: titleSearchText(input),
    total: 0,
    available: 0,
    createdAt: now(),
    updatedAt: now(),
  }
  const ref = await addDoc(col.titles, data)
  return ref.id
}

export async function updateTitle(id: string, input: TitleInput) {
  const batch = writeBatch(db)
  batch.update(doc(col.titles, id), {
    ...input,
    title: cleanName(input.title),
    author: cleanName(input.author || ''),
    searchText: titleSearchText(input),
    updatedAt: now(),
  })
  // Mantém o nome desnormalizado nos exemplares
  const copies = await getDocs(query(col.copies, where('titleId', '==', id)))
  copies.forEach((c) => batch.update(c.ref, { titleName: cleanName(input.title), author: cleanName(input.author || '') }))
  await batch.commit()
}

/** Completa só os campos vazios do título (ex.: com os dados achados pelo ISBN). Nada é sobrescrito. */
export async function fillEmptyTitleFields(t: Title, data: Partial<TitleInput>) {
  const fills: Partial<TitleInput> = {}
  for (const [k, v] of Object.entries(data) as [keyof TitleInput, TitleInput[keyof TitleInput]][]) {
    const have = t[k]
    if ((have === undefined || have === null || have === '') && v !== undefined && v !== null && v !== '') Object.assign(fills, { [k]: v })
  }
  if (!Object.keys(fills).length) return
  await updateDoc(doc(col.titles, t.id), { ...fills, searchText: titleSearchText({ ...t, ...fills }), updatedAt: now() })
}

export async function deleteTitle(id: string) {
  const copies = await getDocs(query(col.copies, where('titleId', '==', id)))
  if (!copies.empty) throw new LibraryError('Remova ou dê baixa nos exemplares antes de excluir o título.')
  await deleteDoc(doc(col.titles, id))
}

/** Recalcula total/disponíveis do título a partir dos exemplares (autocorretivo). */
export async function recountTitle(titleId: string) {
  const snap = await getDocs(query(col.copies, where('titleId', '==', titleId)))
  let total = 0
  let available = 0
  snap.forEach((d) => {
    const c = d.data() as Copy
    if (c.status === 'baixado') return
    total++
    if (c.status === 'disponivel') available++
  })
  await updateDoc(doc(col.titles, titleId), { total, available })
}

// ───────────────────────── Exemplares ─────────────────────────

async function nextCode(tx: Transaction, settings: Settings): Promise<string> {
  const snap = await tx.get(counterRef)
  let next = snap.exists() ? (snap.data().next as number) : 1
  // Pula códigos já ocupados (ex.: cadastrados manualmente)
  for (let guard = 0; guard < 50; guard++) {
    const code = formatNewCode(settings.codePrefix, next, settings.codeDigits)
    const taken = await tx.get(codeRef(code))
    if (!taken.exists()) {
      tx.set(counterRef, { next: next + 1 })
      return code
    }
    next++
  }
  throw new LibraryError('Não foi possível gerar um código novo. Verifique o contador de códigos.')
}

async function assertCodeFree(tx: Transaction, code: string, exceptCopyId?: string) {
  const snap = await tx.get(codeRef(code))
  if (snap.exists() && snap.data().copyId !== exceptCopyId) {
    throw new LibraryError(`O código ${code} já está em uso por outro exemplar.`)
  }
}

export interface NewCopiesInput {
  title: Pick<Title, 'id' | 'title' | 'author'>
  acervo: Acervo
  /** Para acervo novo: quantidade de exemplares (códigos gerados automaticamente). */
  quantity?: number
  /** Para acervo antigo: um código legado por exemplar. */
  legacyCodes?: string[]
  shelfId: string | null
  notes?: string
}

/** Cadastra exemplares. Retorna os códigos atribuídos. */
export async function addCopies(input: NewCopiesInput, settings: Settings): Promise<string[]> {
  const created: string[] = []
  if (input.acervo === 'antigo') {
    const codes = (input.legacyCodes ?? []).map(normalizeCode).filter(Boolean)
    if (!codes.length) throw new LibraryError('Informe ao menos um código legado.')
    const dup = codes.find((c, i) => codes.indexOf(c) !== i)
    if (dup) throw new LibraryError(`O código ${dup} foi informado duas vezes.`)
    for (const code of codes) {
      await runTransaction(db, async (tx) => {
        await assertCodeFree(tx, code)
        const ref = doc(col.copies)
        tx.set(ref, copyData(input, { code: null, legacyCode: code, acervo: 'antigo', labelPrinted: true }))
        tx.set(codeRef(code), { copyId: ref.id, kind: 'legado' })
      })
      created.push(code)
    }
  } else {
    const qty = Math.max(1, Math.min(50, input.quantity ?? 1))
    for (let i = 0; i < qty; i++) {
      const code = await runTransaction(db, async (tx) => {
        const code = await nextCode(tx, settings)
        const ref = doc(col.copies)
        tx.set(ref, copyData(input, { code, legacyCode: null, acervo: 'novo', labelPrinted: false }))
        tx.set(codeRef(code), { copyId: ref.id, kind: 'novo' })
        return code
      })
      created.push(code)
    }
  }
  await recountTitle(input.title.id)
  return created
}

function copyData(
  input: NewCopiesInput,
  extra: Pick<Copy, 'code' | 'legacyCode' | 'acervo' | 'labelPrinted'>,
): Omit<Copy, 'id'> {
  return {
    titleId: input.title.id,
    titleName: input.title.title,
    author: input.title.author,
    shelfId: input.shelfId,
    status: 'disponivel',
    currentLoanId: null,
    notes: input.notes ?? '',
    createdAt: now(),
    updatedAt: now(),
    ...extra,
  }
}

/** Busca um exemplar pelo código lido/digitado (novo ou legado). */
export async function findCopyByCode(raw: string): Promise<Copy | null> {
  const code = normalizeCode(raw)
  if (!code) return null
  const reg = await getDoc(codeRef(code))
  if (reg.exists()) {
    const c = await getDoc(doc(col.copies, reg.data().copyId as string))
    if (c.exists()) return withId<Copy>(c)
  }
  // Tolerância: código legado lido com zeros à esquerda (ex.: 000423 → 423)
  if (/^0+\d+$/.test(code)) return findCopyByCode(code.replace(/^0+/, ''))
  return null
}

/** Gera código novo para um exemplar do acervo antigo (reetiquetagem) ou sem código. */
export async function assignNewCode(copyId: string, settings: Settings): Promise<string> {
  const code = await runTransaction(db, async (tx) => {
    const ref = doc(col.copies, copyId)
    const snap = await tx.get(ref)
    if (!snap.exists()) throw new LibraryError('Exemplar não encontrado.')
    const c = snap.data() as Copy
    if (c.code) return c.code
    const code = await nextCode(tx, settings)
    tx.update(ref, { code, acervo: 'novo', labelPrinted: false, updatedAt: now() })
    tx.set(codeRef(code), { copyId, kind: 'novo' })
    return code
  })
  return code
}

/** Define (ou corrige) o código legado de um exemplar. */
export async function setLegacyCode(copyId: string, raw: string) {
  const code = normalizeCode(raw)
  if (!code) throw new LibraryError('Código inválido.')
  await runTransaction(db, async (tx) => {
    const ref = doc(col.copies, copyId)
    const snap = await tx.get(ref)
    if (!snap.exists()) throw new LibraryError('Exemplar não encontrado.')
    const c = snap.data() as Copy
    await assertCodeFree(tx, code, copyId)
    if (c.legacyCode && c.legacyCode !== code) tx.delete(codeRef(c.legacyCode))
    tx.update(ref, {
      legacyCode: code,
      acervo: c.code ? c.acervo : 'antigo',
      labelPrinted: c.code ? c.labelPrinted : true,
      updatedAt: now(),
    })
    tx.set(codeRef(code), { copyId, kind: 'legado' })
  })
}

export async function updateCopy(copyId: string, data: Partial<Pick<Copy, 'shelfId' | 'status' | 'notes'>>) {
  const ref = doc(col.copies, copyId)
  const snap = await getDoc(ref)
  if (!snap.exists()) throw new LibraryError('Exemplar não encontrado.')
  const c = snap.data() as Copy
  if (data.status && data.status !== c.status && c.currentLoanId) {
    throw new LibraryError('Este exemplar está vinculado a um empréstimo/reserva. Finalize-o antes de mudar a situação.')
  }
  await updateDoc(ref, { ...data, updatedAt: now() })
  if (data.status && data.status !== c.status) await recountTitle(c.titleId)
}

export async function deleteCopy(copyId: string) {
  const ref = doc(col.copies, copyId)
  const snap = await getDoc(ref)
  if (!snap.exists()) return
  const c = snap.data() as Copy
  if (c.currentLoanId) throw new LibraryError('Exemplar com empréstimo/reserva ativo não pode ser excluído.')
  const batch = writeBatch(db)
  batch.delete(ref)
  if (c.code) batch.delete(codeRef(c.code))
  if (c.legacyCode) batch.delete(codeRef(c.legacyCode))
  await batch.commit()
  await recountTitle(c.titleId)
}

export async function assignShelf(copyIds: string[], shelfId: string | null) {
  for (let i = 0; i < copyIds.length; i += 400) {
    const batch = writeBatch(db)
    copyIds.slice(i, i + 400).forEach((id) => batch.update(doc(col.copies, id), { shelfId, updatedAt: now() }))
    await batch.commit()
  }
}

export async function markLabelsPrinted(copyIds: string[]) {
  for (let i = 0; i < copyIds.length; i += 400) {
    const batch = writeBatch(db)
    copyIds.slice(i, i + 400).forEach((id) => batch.update(doc(col.copies, id), { labelPrinted: true }))
    await batch.commit()
  }
}

// ───────────────────────── Prateleiras ─────────────────────────

export type ShelfInput = Pick<Shelf, 'code' | 'name' | 'description' | 'location' | 'color' | 'order'>

export async function saveShelf(input: ShelfInput, id?: string) {
  const data = { ...input, code: input.code.trim().toUpperCase(), name: cleanName(input.name) }
  if (id) await updateDoc(doc(col.shelves, id), data)
  else await addDoc(col.shelves, { ...data, createdAt: now() })
}

export async function deleteShelf(id: string) {
  const copies = await getDocs(query(col.copies, where('shelfId', '==', id)))
  if (!copies.empty) throw new LibraryError('Esta prateleira tem livros. Mova-os antes de excluir.')
  await deleteDoc(doc(col.shelves, id))
}

// ───────────────────────── Leitores ─────────────────────────

export type MemberInput = Pick<Member, 'name' | 'phone' | 'email' | 'notes'>

export async function createWalkInMember(input: MemberInput): Promise<string> {
  const ref = await addDoc(col.members, {
    uid: null,
    name: cleanName(input.name),
    nameSearch: normalize(input.name),
    phone: input.phone.trim(),
    email: input.email.trim().toLowerCase(),
    notes: input.notes ?? '',
    role: 'leitor',
    status: 'ativo',
    origin: 'balcao',
    avatar: randomAvatar(),
    createdAt: now(),
    updatedAt: now(),
  } satisfies Omit<Member, 'id'>)
  return ref.id
}

export async function updateMember(id: string, data: Partial<Omit<Member, 'id'>>) {
  const patch: Record<string, unknown> = { ...data, updatedAt: now() }
  if (data.name) {
    patch.name = cleanName(data.name)
    patch.nameSearch = normalize(data.name)
  }
  await updateDoc(doc(col.members, id), patch)
}

/**
 * Vincula um cadastro sem conta (balcão/importado) à conta do site da mesma pessoa.
 * Todo o histórico de empréstimos passa para a conta, os dados faltantes são completados,
 * o perfil de equipe pendente é aplicado e o cadastro antigo é removido. Somente administradores.
 */
export async function linkMemberToAccount(walkInId: string, accountId: string, asAdmin: boolean): Promise<{ moved: number; role: Role }> {
  if (walkInId === accountId) throw new LibraryError('Escolha dois cadastros diferentes.')
  const [wSnap, aSnap] = await Promise.all([getDoc(doc(col.members, walkInId)), getDoc(doc(col.members, accountId))])
  if (!wSnap.exists() || !aSnap.exists()) throw new LibraryError('Cadastro não encontrado.')
  const walkIn = withId<Member>(wSnap)
  const account = withId<Member>(aSnap)
  if (walkIn.uid) throw new LibraryError(`${walkIn.name} já tem conta no site.`)
  if (!account.uid) throw new LibraryError(`${account.name} não tem conta no site.`)

  const loans = await getDocs(query(col.loans, where('memberId', '==', walkInId)))
  const rank: Record<Role, number> = { leitor: 0, bibliotecario: 1, admin: 2 }
  const wanted = walkIn.pendingRole ?? 'leitor'
  const role: Role = rank[wanted] > rank[account.role] ? wanted : account.role
  if (role !== account.role && !asAdmin) {
    throw new LibraryError(`O cadastro de balcão tem o perfil ${ROLE_LABEL[wanted]} reservado. Peça a um administrador para juntar as fichas.`)
  }

  const ops: ((b: ReturnType<typeof writeBatch>) => void)[] = loans.docs.map((l) => (b) =>
    b.update(l.ref, { memberId: accountId, memberName: account.name, memberPhone: account.phone || walkIn.phone || '' }),
  )
  ops.push((b) =>
    b.update(doc(col.members, accountId), {
      // só grava papel quando muda (bibliotecários não podem alterar esses campos)
      ...(role !== account.role ? { role } : {}),
      ...(account.pendingRole != null ? { pendingRole: null } : {}),
      phone: account.phone || walkIn.phone || '',
      notes: [account.notes, walkIn.notes].filter(Boolean).join(' · '),
      status: walkIn.status === 'bloqueado' ? 'bloqueado' : account.status,
      linkedFrom: walkInId,
      updatedAt: now(),
    }),
  )
  ops.push((b) => b.delete(doc(col.members, walkInId)))
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db)
    ops.slice(i, i + 400).forEach((op) => op(batch))
    await batch.commit()
  }
  return { moved: loans.size, role }
}

/** A equipe confirmou que o cadastro de balcão e a conta do site são pessoas diferentes. */
export async function markNotDuplicate(walkInId: string, accountId: string) {
  await updateDoc(doc(col.members, walkInId), { notDuplicateOf: arrayUnion(accountId), updatedAt: now() })
}

/** Atualização feita pelo próprio leitor (regras só permitem nome e telefone). */
export async function updateOwnProfile(uid: string, name: string, phone: string) {
  await updateDoc(doc(col.members, uid), {
    name: cleanName(name),
    nameSearch: normalize(name),
    phone: phone.trim(),
    updatedAt: now(),
  })
}

export async function createOwnMember(uid: string, name: string, email: string, phone: string, loginPhone: string | null) {
  await setDoc(doc(col.members, uid), {
    uid,
    name: cleanName(name),
    nameSearch: normalize(name),
    phone: fmtPhone(phone),
    email: email.trim().toLowerCase(),
    loginPhone,
    notes: '',
    role: 'leitor',
    status: 'ativo',
    origin: 'cadastro',
    avatar: randomAvatar(),
    createdAt: now(),
    updatedAt: now(),
  } satisfies Omit<Member, 'id'>)
}

/**
 * Conta de login sem cadastro (o cadastro foi apagado): a pessoa completa os dados de novo.
 * Confere no servidor antes, para nunca sobrescrever um cadastro que exista.
 */
export async function completeOwnMember(uid: string, name: string, phone: string, loginPhone: string | null) {
  const snap = await getDocFromServer(doc(col.members, uid))
  if (snap.exists()) throw new LibraryError('Seu cadastro já existe. Recarregue a página.')
  await createOwnMember(uid, name, '', phone, loginPhone)
}

// ───────────────────────── Empréstimos ─────────────────────────

const ACTIVE: Loan['status'][] = ['solicitado', 'separado', 'emprestado']

export async function memberLoans(memberId: string): Promise<Loan[]> {
  const snap = await getDocs(query(col.loans, where('memberId', '==', memberId)))
  return snap.docs.map((d) => withId<Loan>(d))
}

/**
 * Equipe: recusa novo empréstimo para leitor bloqueado, com pendências ou no limite de livros.
 * `copyId` é o exemplar que está sendo entregue: a reserva dele não conta duas vezes no limite.
 */
async function assertCanBorrow(memberId: string, memberName: string, settings: Settings, copyId?: string) {
  const [member, all] = await Promise.all([getDoc(doc(col.members, memberId)), memberLoans(memberId)])
  const loans = all.filter((l) => !(copyId && l.status === 'separado' && l.copyId === copyId))
  const reason = borrowBlock((member.data() as Member | undefined)?.status, loans, settings.maxActiveLoans)
  if (reason) throw new LibraryError(`Empréstimo bloqueado para ${memberName}: ${reason}.`)
}

function baseLoan(member: Member, title: { id: string; title: string }, settings: Settings) {
  return {
    memberId: member.id,
    memberName: member.name,
    memberPhone: member.phone ?? '',
    titleId: title.id,
    titleName: title.title,
    copyId: null as string | null,
    copyCode: null as string | null,
    acervo: null as Acervo | null,
    renewals: 0,
    finePerDay: settings.finePerDay,
    fineAmount: 0,
    finePaid: false,
    requestedAt: now(),
    updatedAt: now(),
  }
}

/** Pedido feito pelo leitor no portal. */
export async function requestLoan(member: Member, title: Title, settings: Settings, note: string) {
  if (member.status !== 'ativo') throw new LibraryError('Seu cadastro está bloqueado. Procure a biblioteca.')
  const loans = await memberLoans(member.id)
  const pendency = loanPendency(loans)
  if (pendency) throw new LibraryError(`Você tem ${pendency}. Regularize na biblioteca para pedir outro livro.`)
  const active = loans.filter((l) => ACTIVE.includes(l.status))
  if (active.some((l) => l.titleId === title.id)) {
    throw new LibraryError('Você já tem um pedido ou empréstimo deste livro em andamento.')
  }
  if (active.length >= settings.maxActiveLoans) {
    throw new LibraryError(`Limite de ${settings.maxActiveLoans} livros entre pedidos e empréstimos atingido.`)
  }
  await addDoc(col.loans, { ...baseLoan(member, title, settings), status: 'solicitado', requestNote: note.trim() })
}

/** Leitor cancela o próprio pedido (somente enquanto aguarda aprovação). */
export async function cancelOwnRequest(loanId: string) {
  await updateDoc(doc(col.loans, loanId), { status: 'cancelado', closedAt: now(), updatedAt: now() })
}

/** Aprova um pedido reservando um exemplar (o informado ou o primeiro disponível). */
export async function approveRequest(loanId: string, settings: Settings, staff: StaffRef, copyId?: string) {
  const loanRef = doc(col.loans, loanId)
  const loanSnap = await getDoc(loanRef)
  if (!loanSnap.exists()) throw new LibraryError('Pedido não encontrado.')
  const loan = withId<Loan>(loanSnap)
  await assertCanBorrow(loan.memberId, loan.memberName, settings)
  let chosen = copyId
  if (!chosen) {
    const avail = await getDocs(
      query(col.copies, where('titleId', '==', loan.titleId), where('status', '==', 'disponivel')),
    )
    if (avail.empty) throw new LibraryError('Não há exemplar disponível deste título no momento.')
    chosen = avail.docs[0].id
  }
  const copyRef = doc(col.copies, chosen)
  await runTransaction(db, async (tx) => {
    const [l, c] = await Promise.all([tx.get(loanRef), tx.get(copyRef)])
    if (!l.exists() || (l.data() as Loan).status !== 'solicitado') throw new LibraryError('Este pedido já foi tratado.')
    if (!c.exists()) throw new LibraryError('Exemplar não encontrado.')
    const copy = c.data() as Copy
    if (copy.status !== 'disponivel') throw new LibraryError('O exemplar escolhido não está disponível.')
    tx.update(copyRef, { status: 'reservado', currentLoanId: loanId, updatedAt: now() })
    tx.update(loanRef, {
      status: 'separado',
      copyId: chosen,
      copyCode: copy.code || copy.legacyCode,
      acervo: copy.acervo,
      separatedAt: now(),
      pickupBy: Timestamp.fromDate(pickupDeadline(new Date(), settings.openingHours, settings.pickupDays)),
      attendantId: staff.id,
      attendantName: staff.name,
      updatedAt: now(),
    })
  })
  await recountTitle(loan.titleId)
}

export async function rejectRequest(loanId: string, note: string, staff: StaffRef) {
  await updateDoc(doc(col.loans, loanId), {
    status: 'recusado',
    decisionNote: note.trim(),
    attendantId: staff.id,
    attendantName: staff.name,
    closedAt: now(),
    updatedAt: now(),
  })
}

/** Bibliotecário cancela pedido/reserva, liberando o exemplar reservado. */
export async function cancelLoanByStaff(loanId: string, note: string, staff: StaffRef) {
  let titleId = ''
  await runTransaction(db, async (tx) => {
    const loanRef = doc(col.loans, loanId)
    const l = await tx.get(loanRef)
    if (!l.exists()) throw new LibraryError('Registro não encontrado.')
    const loan = l.data() as Loan
    titleId = loan.titleId
    if (!['solicitado', 'separado'].includes(loan.status)) throw new LibraryError('Só é possível cancelar pedidos e reservas.')
    let copyRef: DocumentReference | null = null
    if (loan.copyId) {
      copyRef = doc(col.copies, loan.copyId)
      const c = await tx.get(copyRef)
      if (c.exists() && (c.data() as Copy).currentLoanId === loanId) {
        tx.update(copyRef, { status: 'disponivel', currentLoanId: null, updatedAt: now() })
      }
    }
    tx.update(loanRef, {
      status: 'cancelado',
      decisionNote: note.trim(),
      attendantId: staff.id,
      attendantName: staff.name,
      closedAt: now(),
      updatedAt: now(),
    })
  })
  if (titleId) await recountTitle(titleId)
}

export type CheckoutResult = { ok: true; loan: Loan } | { ok: false; code: string; error: string }

/**
 * Empréstimo no balcão: entrega um exemplar ao leitor.
 * Se o exemplar estiver reservado para esse mesmo leitor, converte a reserva em empréstimo.
 */
export async function checkoutCopy(member: Member, copyId: string, settings: Settings, staff: StaffRef): Promise<Loan> {
  await assertCanBorrow(member.id, member.name, settings, copyId)
  const copyRef = doc(col.copies, copyId)
  const loan = await runTransaction(db, async (tx) => {
    const c = await tx.get(copyRef)
    if (!c.exists()) throw new LibraryError('Exemplar não encontrado.')
    const copy = withId<Copy>(c)
    const code = copy.code || copy.legacyCode || ''
    const due = Timestamp.fromDate(returnDeadline(new Date(), settings.loanDays, settings.openingHours))
    const common = {
      status: 'emprestado' as const,
      checkoutAt: now(),
      dueDate: due,
      attendantId: staff.id,
      attendantName: staff.name,
      updatedAt: now(),
    }

    if (copy.status === 'reservado' && copy.currentLoanId) {
      const resRef = doc(col.loans, copy.currentLoanId)
      const r = await tx.get(resRef)
      const res = r.exists() ? withId<Loan>(r) : null
      if (res && res.memberId === member.id && res.status === 'separado') {
        tx.update(resRef, common)
        tx.update(copyRef, { status: 'emprestado', updatedAt: now() })
        return { ...res, ...common } as Loan
      }
      throw new LibraryError(`O exemplar ${code} está reservado para ${res?.memberName ?? 'outro leitor'}.`)
    }
    if (copy.status !== 'disponivel') {
      throw new LibraryError(`O exemplar ${code} não está disponível (situação: ${copy.status}).`)
    }
    const loanRef = doc(col.loans)
    const data = {
      ...baseLoan(member, { id: copy.titleId, title: copy.titleName }, settings),
      ...common,
      copyId,
      copyCode: code,
      acervo: copy.acervo,
    }
    tx.set(loanRef, data)
    tx.update(copyRef, { status: 'emprestado', currentLoanId: loanRef.id, updatedAt: now() })
    return { id: loanRef.id, ...data } as Loan
  })
  await recountTitle(loan.titleId)
  return loan
}

/** Entrega uma reserva já separada (sem precisar ler o código). */
export async function deliverReserved(loan: Loan, member: Member, settings: Settings, staff: StaffRef) {
  if (!loan.copyId) throw new LibraryError('Reserva sem exemplar vinculado.')
  return checkoutCopy(member, loan.copyId, settings, staff)
}

export interface ReturnResult {
  loan: Loan
  lateDays: number
  fine: number
}

/** Devolução pelo código do exemplar. */
export async function returnCopy(copyId: string, staff: StaffRef, note = ''): Promise<ReturnResult> {
  const copyRef = doc(col.copies, copyId)
  const result = await runTransaction(db, async (tx) => {
    const c = await tx.get(copyRef)
    if (!c.exists()) throw new LibraryError('Exemplar não encontrado.')
    const copy = c.data() as Copy
    if (copy.status !== 'emprestado' || !copy.currentLoanId) {
      throw new LibraryError(`O exemplar ${copy.code || copy.legacyCode} não consta como emprestado.`)
    }
    const loanRef = doc(col.loans, copy.currentLoanId)
    const l = await tx.get(loanRef)
    if (!l.exists()) throw new LibraryError('Empréstimo não encontrado.')
    const loan = withId<Loan>(l)
    const returnedAt = now()
    const days = lateDays({ ...loan, status: 'devolvido', returnedAt })
    const fine = round2(days * (loan.finePerDay || 0))
    const patch = {
      status: 'devolvido' as const,
      returnedAt,
      closedAt: returnedAt,
      fineAmount: fine,
      finePaid: fine === 0,
      returnNote: note.trim(),
      returnedById: staff.id,
      returnedByName: staff.name,
      updatedAt: now(),
    }
    tx.update(loanRef, patch)
    tx.update(copyRef, { status: 'disponivel', currentLoanId: null, updatedAt: now() })
    return { loan: { ...loan, ...patch }, lateDays: days, fine }
  })
  await recountTitle(result.loan.titleId)
  void countForRanking(result.loan)
  return result
}

/** Ranking de leitores: cada devolução conta um livro lido (no total e no ano). Sem rede ou sem
 * permissão, não atrapalha a devolução; o botão "Recalcular ranking" acerta depois. */
async function countForRanking(loan: Loan) {
  const year = String((toDate(loan.returnedAt ?? null) ?? new Date()).getFullYear())
  try {
    await setDoc(
      doc(col.ranking, loan.memberId),
      { name: rankingName(loan.memberName), count: increment(1), years: { [year]: increment(1) }, updatedAt: now() },
      { merge: true },
    )
  } catch (e) {
    console.warn('Ranking não atualizado', e)
  }
}

/**
 * Renova o empréstimo. Com atraso, o novo prazo zera a multa: por isso é preciso informar
 * o que o bibliotecário decidiu (`lateFine`), e o valor fica registrado no empréstimo.
 */
export async function renewLoan(loan: Loan, settings: Settings, staff: StaffRef, lateFine?: 'paga' | 'perdoada') {
  if (loan.status !== 'emprestado') throw new LibraryError('Só é possível renovar empréstimos em andamento.')
  if (loan.renewals >= settings.maxRenewals) {
    throw new LibraryError(`Limite de ${settings.maxRenewals} renovação(ões) atingido.`)
  }
  const fine = loanFine(loan)
  if (fine > 0 && !lateFine) throw new LibraryError('Livro em atraso: informe se a multa foi paga ou perdoada antes de renovar.')
  const base = new Date()
  const due = toDate(loan.dueDate)
  // Renova a partir de hoje ou do vencimento, o que for maior (não prejudica quem renova adiantado)
  const from = due && due > base ? due : base
  await updateDoc(doc(col.loans, loan.id), {
    dueDate: Timestamp.fromDate(returnDeadline(from, settings.loanDays, settings.openingHours)),
    renewals: loan.renewals + 1,
    lastRenewedBy: staff.name,
    ...(fine > 0 ? { renewalFine: { amount: fine, paid: lateFine === 'paga', byName: staff.name, at: now() } } : {}),
    updatedAt: now(),
  })
}

export async function payFine(loanId: string, staff: StaffRef) {
  await updateDoc(doc(col.loans, loanId), {
    finePaid: true,
    finePaidAt: now(),
    finePaidTo: staff.name,
    updatedAt: now(),
  })
}

export async function waiveFine(loanId: string, staff: StaffRef) {
  await updateDoc(doc(col.loans, loanId), {
    finePaid: true,
    fineWaived: true,
    finePaidAt: now(),
    finePaidTo: staff.name,
    updatedAt: now(),
  })
}

export const copyStatusOrder: CopyStatus[] = ['disponivel', 'reservado', 'emprestado', 'manutencao', 'extraviado', 'baixado']

// ───────────────────────── Ranking e perfil ─────────────────────────

/** Nome mostrado no ranking: primeiro nome + inicial do último ("Maria S."). */
export function rankingName(full: string): string {
  const parts = cleanName(full || '').split(/\s+/).filter(Boolean)
  if (!parts.length) return 'Leitor'
  if (parts.length === 1) return parts[0]
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`
}

/** Foto de perfil escolhida pela própria pessoa (também aparece no ranking). */
export async function setOwnAvatar(uid: string, avatar: string | null) {
  const batch = writeBatch(db)
  batch.update(doc(col.members, uid), { avatar, updatedAt: now() })
  batch.set(doc(col.ranking, uid), { avatar }, { merge: true })
  await batch.commit()
}

/** A pessoa escolhe se aparece ou não no ranking de leitores. */
export async function setRankingHidden(uid: string, hidden: boolean) {
  await setDoc(doc(col.ranking, uid), { hidden }, { merge: true })
}

/**
 * Refaz o ranking a partir de todos os empréstimos devolvidos (corrige contagens antigas,
 * fichas juntadas etc.). Mantém foto e a opção "não aparecer" de cada leitor.
 */
export async function recalcRanking(membersById: Map<string, Member>): Promise<number> {
  const [loans, current, downloads] = await Promise.all([
    getDocs(query(col.loans, where('status', '==', 'devolvido'))),
    getDocs(col.ranking),
    getDocs(collectionGroup(db, 'downloads')),
  ])
  // Livros em PDF diferentes baixados por leitor (members/{id}/downloads/{livro})
  const pdfs = new Map<string, number>()
  for (const d of downloads.docs) {
    const memberId = d.ref.parent.parent?.id
    if (memberId) pdfs.set(memberId, (pdfs.get(memberId) ?? 0) + 1)
  }
  const stats = new Map<string, { name: string; count: number; years: Record<string, number> }>()
  for (const d of loans.docs) {
    const l = d.data() as Loan
    const when = toDate(l.returnedAt ?? l.closedAt ?? null)
    const s = stats.get(l.memberId) ?? { name: membersById.get(l.memberId)?.name ?? l.memberName, count: 0, years: {} }
    s.count++
    if (when) {
      const y = String(when.getFullYear())
      s.years[y] = (s.years[y] ?? 0) + 1
    }
    stats.set(l.memberId, s)
  }
  const writes: [string, Record<string, unknown>][] = []
  for (const [id, s] of stats) {
    const m = membersById.get(id)
    writes.push([id, { name: rankingName(s.name), count: s.count, years: s.years, pdfs: pdfs.get(id) ?? 0, updatedAt: now(), ...(m?.avatar ? { avatar: m.avatar } : {}) }])
  }
  for (const [id, n] of pdfs) {
    if (stats.has(id)) continue
    const m = membersById.get(id)
    writes.push([id, { name: rankingName(m?.name ?? ''), count: 0, years: {}, pdfs: n, updatedAt: now(), ...(m?.avatar ? { avatar: m.avatar } : {}) }])
  }
  for (const d of current.docs) {
    if (!stats.has(d.id) && !pdfs.has(d.id) && (d.data().count || d.data().pdfs)) writes.push([d.id, { count: 0, years: {}, pdfs: 0, updatedAt: now() }])
  }
  for (let i = 0; i < writes.length; i += 400) {
    const batch = writeBatch(db)
    for (const [id, data] of writes.slice(i, i + 400)) batch.set(doc(col.ranking, id), data, { mergeFields: Object.keys(data) })
    await batch.commit()
  }
  return new Set([...stats.keys(), ...pdfs.keys()]).size
}

/**
 * Dá uma foto aleatória a todos os cadastros que ainda não têm (só o administrador).
 * Quem já está no ranking recebe a mesma foto lá.
 */
export async function giveAvatarsToAll(members: Member[]): Promise<number> {
  const missing = members.filter((m) => !m.avatar)
  if (!missing.length) return 0
  const ranked = new Set((await getDocs(col.ranking)).docs.map((d) => d.id))
  const writes: [DocumentReference, Record<string, unknown>][] = []
  for (const m of missing) {
    const avatar = randomAvatar()
    writes.push([doc(col.members, m.id), { avatar, updatedAt: now() }])
    if (ranked.has(m.id)) writes.push([doc(col.ranking, m.id), { avatar }])
  }
  for (let i = 0; i < writes.length; i += 400) {
    const batch = writeBatch(db)
    for (const [ref, data] of writes.slice(i, i + 400)) batch.update(ref, data)
    await batch.commit()
  }
  return missing.length
}
