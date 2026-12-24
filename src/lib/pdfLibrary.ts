/**
 * Livros em PDF no Firestore:
 *  - members/{uid}/downloads/{chave}: livros que a pessoa baixou (aparecem em "Meus livros").
 *  - blockedBooks/{chave}: livros marcados como impróprios (somem para todos; a equipe pode liberar).
 */
import { collection, deleteDoc, doc, getDoc, increment, orderBy, query, setDoc, Timestamp, writeBatch } from 'firebase/firestore'
import { db } from './firebase'
import { useQuery } from './hooks'
import { bookKey, type FreeBook } from './freeBooks'
import { rankingName } from './db'

export interface DownloadedBook {
  id: string
  source: FreeBook['source']
  bookId: string
  title: string
  author: string
  year: string
  cover: string
  pageUrl: string
  pdfUrl?: string | null
  epubUrl?: string | null
  count?: number
  /** "Tirar da lista" só esconde (o livro continua contando no ranking). */
  hidden?: boolean
  at?: Timestamp
}

export interface BlockedBook {
  id: string
  source: FreeBook['source']
  bookId: string
  title: string
  byId: string
  byName: string
  at?: Timestamp
}

const downloadsCol = (uid: string) => collection(db, 'members', uid, 'downloads')
export const blockedCol = collection(db, 'blockedBooks')

/**
 * Guarda o livro baixado em "Meus livros". Na primeira vez que a pessoa baixa um livro, ele
 * também conta 1 no ranking (as regras só aceitam esse +1 junto com o registro novo).
 */
export async function recordDownload(uid: string, b: FreeBook, pdfUrl: string | null | undefined, member: { name: string; avatar?: string | null }) {
  const key = bookKey(b)
  const ref = doc(downloadsCol(uid), key)
  const data = {
    source: b.source,
    bookId: b.id,
    title: b.title.slice(0, 300),
    author: (b.author ?? '').slice(0, 200),
    year: b.year ?? '',
    cover: b.cover ?? '',
    pageUrl: b.pageUrl ?? '',
    pdfUrl: pdfUrl ?? b.pdfUrl ?? null,
    epubUrl: b.epubUrl ?? null,
    hidden: false,
    count: increment(1),
    at: Timestamp.now(),
  }
  const existing = await getDoc(ref)
  if (existing.exists()) {
    await setDoc(ref, data, { merge: true })
    return
  }
  const batch = writeBatch(db)
  batch.set(ref, data)
  batch.set(doc(db, 'ranking', uid), { pdfs: increment(1), lastPdf: key, name: rankingName(member.name), ...(member.avatar ? { avatar: member.avatar } : {}), updatedAt: Timestamp.now() }, { merge: true })
  await batch.commit()
}

/** Some de "Meus livros" (continua contando no ranking). */
export async function removeDownload(uid: string, id: string) {
  await setDoc(doc(downloadsCol(uid), id), { hidden: true }, { merge: true })
}

export function useDownloads(uid: string | null | undefined) {
  return useQuery<DownloadedBook>(uid ? query(downloadsCol(uid), orderBy('at', 'desc')) : null, [uid])
}

/** Volta um registro de "baixados" para o formato da lista (abre a página do livro). */
export function downloadedToBook(d: DownloadedBook): FreeBook {
  return {
    source: d.source,
    id: d.bookId,
    title: d.title,
    author: d.author,
    year: d.year,
    cover: d.cover,
    pageUrl: d.pageUrl,
    pdfUrl: d.pdfUrl ?? undefined,
    epubUrl: d.epubUrl ?? undefined,
  }
}

/** Marca o livro como impróprio: some da lista para todos. */
export async function markImproper(b: FreeBook, by: { id: string; name: string }) {
  await setDoc(doc(blockedCol, bookKey(b)), {
    source: b.source,
    bookId: b.id,
    title: b.title.slice(0, 300),
    byId: by.id,
    byName: by.name.slice(0, 120),
    at: Timestamp.now(),
  })
}

/** Só a equipe: volta a mostrar um livro marcado como impróprio. */
export async function unblockBook(id: string) {
  await deleteDoc(doc(blockedCol, id))
}

export function useBlockedBooks() {
  const q = useQuery<BlockedBook>(blockedCol)
  return { ...q, keys: new Set(q.data.map((b) => b.id)) }
}
