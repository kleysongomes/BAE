/**
 * Importação do acervo do Biblivre 3 (sistema antigo da biblioteca, backup de 2013).
 *
 * O arquivo biblivre-acervo.json é gerado do backup fora do sistema (só livros, nenhum dado de leitor).
 * Aqui ele é comparado com o acervo atual:
 *  - livro que já existe → completa só os campos vazios (nada é sobrescrito);
 *  - livro parecido (grafia diferente, volumes) → a equipe confirma se é o mesmo;
 *  - livro que não existe → é cadastrado.
 * Exemplares entram SEM código (pendência "sem código" do acervo). Livro que já existe só ganha
 * exemplares se o Biblivre tinha mais exemplares do que o sistema tem hoje.
 * Cada título guarda os biblivreIds: importar o mesmo arquivo de novo não duplica nada.
 */
import { coverKey } from './coverSearch'
import { titleSearchText } from './db'
import { displayTitle, normalize } from './format'
import type { Title } from './types'

export interface BiblivreBook {
  biblivreId: number
  title: string
  subtitle: string
  author: string
  category: string
  classeBiblivre: string
  publisher: string
  year: number | null
  isbn: string
  edition: string
  pages: number | null
  copies: { tombo: string; aquisicao: string; dataAquisicao: string }[]
}

export interface BiblivreFile {
  origem: string
  livros: BiblivreBook[]
}

export function parseBiblivreFile(text: string): BiblivreFile {
  const data = JSON.parse(text) as Partial<BiblivreFile>
  if (!Array.isArray(data.livros) || !data.livros.every((b) => typeof b?.biblivreId === 'number' && typeof b.title === 'string')) {
    throw new Error('Este arquivo não é o biblivre-acervo.json.')
  }
  return data as BiblivreFile
}

/** Campos que a importação preenche quando estão vazios no sistema. */
const FILL = ['author', 'subtitle', 'publisher', 'year', 'isbn', 'edition', 'pages', 'category'] as const
type FillKey = (typeof FILL)[number]
export const FILL_LABEL: Record<FillKey, string> = {
  author: 'autor',
  subtitle: 'subtítulo',
  publisher: 'editora',
  year: 'ano',
  isbn: 'ISBN',
  edition: 'edição',
  pages: 'páginas',
  category: 'categoria',
}

export interface Match {
  book: BiblivreBook
  title: Title
  /** Campos vazios no sistema que o Biblivre preenche. */
  fills: Partial<Record<FillKey, string | number>>
  /** Exemplares sem código a acrescentar (o Biblivre tinha mais do que o sistema). */
  extraCopies: number
}

export interface Doubt extends Match {
  similarity: number
}

export interface BiblivrePlan {
  /** Já importados antes (mesmo biblivreId): ignorados. */
  already: BiblivreBook[]
  /** Mesmo livro com certeza. */
  matches: Match[]
  /** Parecidos: a equipe decide se é o mesmo livro (se não for, vira livro novo). */
  doubts: Doubt[]
  /** Não existem no sistema. */
  news: BiblivreBook[]
}

const key = (title: string) => coverKey(displayTitle(title), '').split('|')[0]

/** Semelhança entre dois títulos (0–1), pelas palavras em comum, ignorando acentos e palavras pequenas. */
function similarity(a: string, b: string): number {
  const ta = new Set(a.split(' ').filter(Boolean))
  const tb = new Set(b.split(' ').filter(Boolean))
  if (!ta.size || !tb.size) return 0
  const common = [...ta].filter((t) => tb.has(t)).length
  // Dice + bônus quando um título contém o outro inteiro ("Comissão Evangélica" ⊂ "Comissão Evangélica a Supermissão")
  const dice = (2 * common) / (ta.size + tb.size)
  const contained = common === Math.min(ta.size, tb.size) && Math.min(ta.size, tb.size) >= 2 ? 0.85 : 0
  return Math.max(dice, contained)
}

/** Volumes diferentes ("Testemunhos Seletos I" × "II") nunca são o mesmo livro. */
function volume(title: string): string {
  const m = normalize(title).match(/(?:^| )(?:vol(?:ume)?\.? ?)?(i{1,3}|iv|v|vi{0,3}|ix|x|\d{1,2})$/)
  return m ? m[1] : ''
}

function authorsConflict(a: string, b: string): boolean {
  const ta = normalize(a).split(' ').filter((t) => t.length > 2)
  const tb = new Set(normalize(b).split(' ').filter((t) => t.length > 2))
  return ta.length > 0 && tb.size > 0 && !ta.some((t) => tb.has(t))
}

function fillsFor(book: BiblivreBook, t: Title): Match['fills'] {
  const fills: Match['fills'] = {}
  for (const k of FILL) {
    const have = t[k]
    const value = book[k]
    if ((have === undefined || have === null || have === '') && value !== null && value !== '') fills[k] = value
  }
  return fills
}

export function buildBiblivrePlan(file: BiblivreFile, titles: Title[]): BiblivrePlan {
  const plan: BiblivrePlan = { already: [], matches: [], doubts: [], news: [] }
  const imported = new Set(titles.flatMap((t) => t.biblivreIds ?? []))
  const byKey = new Map<string, Title[]>()
  for (const t of titles) {
    for (const k of new Set([key(t.title), key(`${t.title} ${t.subtitle ?? ''}`)])) byKey.set(k, [...(byKey.get(k) ?? []), t])
  }
  const keyed = titles.map((t) => ({ t, k: key(t.title), v: volume(t.title) }))
  // Vários livros do Biblivre podem cair no mesmo título do sistema (edições diferentes): os exemplares extras somam
  const copiesClaimed = new Map<string, number>()

  const asMatch = (book: BiblivreBook, title: Title): Match => {
    const claimed = copiesClaimed.get(title.id) ?? title.total
    const extraCopies = Math.max(0, book.copies.length - claimed)
    copiesClaimed.set(title.id, Math.max(0, claimed - book.copies.length))
    return { book, title, fills: fillsFor(book, title), extraCopies }
  }

  for (const book of file.livros) {
    if (imported.has(book.biblivreId)) {
      plan.already.push(book)
      continue
    }
    const k = key(book.title)
    const exact = (byKey.get(k) ?? byKey.get(key(`${book.title} ${book.subtitle}`)) ?? []).filter((t) => volume(t.title) === volume(book.title))
    const sure = exact.find((t) => !authorsConflict(book.author, t.author))
    if (sure) {
      plan.matches.push(asMatch(book, sure))
      continue
    }
    // Parecidos: mesma grafia com autor diferente, ou título bem semelhante
    let best: { t: Title; s: number } | null = exact[0] ? { t: exact[0], s: 1 } : null
    if (!best) {
      const kb = key(`${book.title} ${book.subtitle}`)
      for (const c of keyed) {
        if (c.v !== volume(book.title)) continue
        const s = Math.max(similarity(k, c.k), similarity(kb, c.k))
        if (s >= 0.75 && (!best || s > best.s)) best = { t: c.t, s }
      }
    }
    if (best) plan.doubts.push({ ...asMatch(book, best.t), similarity: best.s })
    else plan.news.push(book)
  }
  return plan
}

/* ───────────────────── documentos a gravar ───────────────────── */

type Data = Record<string, unknown>
export interface BiblivreWrite {
  path: string
  data: Data
  merge?: boolean
}

const NOTE = 'Importado do Biblivre (backup de 2013) sem código — conferir na estante e informar o código.'

function copyDoc(titleId: string, titleName: string, author: string, acq: BiblivreBook['copies'][number] | undefined, now: Date): Data {
  const origin = [acq?.aquisicao, acq?.dataAquisicao && `em ${acq.dataAquisicao.split('-').reverse().join('/')}`].filter(Boolean).join(' ')
  return {
    titleId,
    titleName,
    author,
    code: null,
    legacyCode: null,
    acervo: 'antigo',
    shelfId: null,
    status: 'disponivel',
    currentLoanId: null,
    labelPrinted: false,
    notes: origin ? `${NOTE} Aquisição: ${origin}.` : NOTE,
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * Monta as gravações: livros novos + exemplares, e os campos que completam os livros existentes.
 * `sameBook`: ids (biblivreId) das dúvidas que a equipe confirmou serem o mesmo livro.
 */
export function biblivreWrites(plan: BiblivrePlan, sameBook: Set<number>, newId: () => string, now = new Date()) {
  const writes: BiblivreWrite[] = []
  let newTitles = 0
  let enriched = 0
  let copies = 0

  const merges = [...plan.matches, ...plan.doubts.filter((d) => sameBook.has(d.book.biblivreId))]
  const news = [...plan.news, ...plan.doubts.filter((d) => !sameBook.has(d.book.biblivreId)).map((d) => d.book)]

  // Livros existentes: só campos vazios + exemplares extras
  const perTitle = new Map<string, { title: Title; fills: Data; extra: { book: BiblivreBook; n: number }[]; ids: number[] }>()
  for (const m of merges) {
    const e = perTitle.get(m.title.id) ?? { title: m.title, fills: {}, extra: [], ids: [] }
    for (const [k, v] of Object.entries(m.fills)) if (!(k in e.fills)) e.fills[k] = v
    if (m.extraCopies) e.extra.push({ book: m.book, n: m.extraCopies })
    e.ids.push(m.book.biblivreId)
    perTitle.set(m.title.id, e)
  }
  for (const { title, fills, extra, ids } of perTitle.values()) {
    const added = extra.reduce((n, x) => n + x.n, 0)
    const merged = { ...title, ...fills } as Title
    const data: Data = {
      ...fills,
      biblivreIds: [...new Set([...(title.biblivreIds ?? []), ...ids])],
      searchText: titleSearchText(merged),
      updatedAt: now,
    }
    if (added) {
      data.total = title.total + added
      data.available = title.available + added
    }
    if (Object.keys(fills).length) enriched++
    writes.push({ path: `titles/${title.id}`, data, merge: true })
    for (const x of extra) {
      for (let i = 0; i < x.n; i++) {
        writes.push({ path: `copies/${newId()}`, data: copyDoc(title.id, title.title, merged.author, x.book.copies[x.book.copies.length - 1 - i], now) })
        copies++
      }
    }
  }

  // Livros novos
  for (const b of news) {
    const id = newId()
    const title: Data = {
      title: b.title,
      subtitle: b.subtitle,
      author: b.author,
      category: b.category,
      publisher: b.publisher,
      year: b.year,
      isbn: b.isbn,
      edition: b.edition,
      pages: b.pages,
      synopsis: '',
      coverUrl: '',
      biblivreIds: [b.biblivreId],
      searchText: titleSearchText({ title: b.title, subtitle: b.subtitle, author: b.author, publisher: b.publisher, isbn: b.isbn }),
      total: b.copies.length,
      available: b.copies.length,
      createdAt: now,
      updatedAt: now,
    }
    writes.push({ path: `titles/${id}`, data: title })
    newTitles++
    for (const c of b.copies) {
      writes.push({ path: `copies/${newId()}`, data: copyDoc(id, b.title, b.author, c, now) })
      copies++
    }
  }
  return { writes, stats: { newTitles, enriched, copies, merged: perTitle.size } }
}
