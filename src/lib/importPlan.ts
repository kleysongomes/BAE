/**
 * Lê a planilha "BAE - Controle de Empréstimos.xlsx" e monta o que será gravado no banco.
 *
 * Usado em dois lugares, com a mesma lógica:
 *  - scripts/seed.ts (banco local / emulador)
 *  - botão "Importar planilha" do administrador (produção), direto no navegador
 *
 * Não grava nada: devolve documentos prontos (com ids gerados por `newId`).
 */
import type ExcelJS from 'exceljs'
import { coverKey } from './coverSearch'
import { DEFAULT_OPENING_HOURS } from './schedule'

type Data = Record<string, unknown>
export interface PlannedDoc {
  id: string
  data: Data
}

export interface ImportPlan {
  settings: Data
  titles: PlannedDoc[]
  copies: PlannedDoc[]
  /** codes/{code} → exemplar (registro de unicidade dos códigos) */
  codes: PlannedDoc[]
  members: PlannedDoc[]
  loans: PlannedDoc[]
  stats: { titles: number; copies: number; legacy: number; covers: number; merged: number; duplicatedCodes: number; members: number; loans: number }
  warnings: string[]
}

export interface ImportOptions {
  newId: () => string
  /** Capas já encontradas (scripts/data/capas.json): chave do livro → caminho da imagem */
  covers?: Record<string, { url: string | null }>
  /** Cadastros que já existem no banco (ex.: a conta do administrador): não são duplicados e recebem os empréstimos com o mesmo nome */
  existingMembers?: { id: string; name: string; phone: string }[]
  now?: Date
}

// ───────────── utilidades ─────────────
const normalize = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
const clean = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim()
const normalizeCode = (raw: unknown) => {
  let s = String(raw ?? '').trim().toUpperCase()
  if (/^\d+\.0+$/.test(s)) s = s.replace(/\.0+$/, '')
  return s.replace(/\s+/g, '').replace(/\//g, '-').replace(/[^A-Z0-9\-.]/g, '')
}
function cellValue(v: ExcelJS.CellValue): unknown {
  if (v === null || v === undefined) return null
  if (v instanceof Date) return v
  if (typeof v === 'object') {
    if ('result' in v) return cellValue(v.result as ExcelJS.CellValue)
    if ('richText' in v) return v.richText.map((r) => r.text).join('')
    if ('text' in v) return v.text
    if ('error' in v) return null
  }
  return v
}
function rows(ws: ExcelJS.Worksheet, fromRow: number): unknown[][] {
  const out: unknown[][] = []
  ws.eachRow({ includeEmpty: false }, (row, n) => {
    if (n < fromRow) return
    const vals = (row.values as ExcelJS.CellValue[]).slice(1).map(cellValue)
    if (vals.some((v) => v !== null && v !== '')) out.push(vals)
  })
  return out
}
/** Datas do Excel vêm em UTC à meia-noite; converte para o dia local. */
const localEndOfDay = (d: Date) => new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59)
const localNoon = (d: Date) => new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12, 0, 0)

export function buildImportPlan(wb: ExcelJS.Workbook, opts: ImportOptions): ImportPlan {
  const { newId, covers = {}, existingMembers = [] } = opts
  const now = opts.now ?? new Date()
  const warnings: string[] = []
  const sheet = (name: string) => {
    const ws = wb.worksheets.find((w) => normalize(w.name) === normalize(name))
    if (!ws) throw new Error(`Aba "${name}" não encontrada na planilha.`)
    return ws
  }

  // ───────────── Configurações ─────────────
  let loanDays = 14
  let finePerDay = 0.25
  const categories: { sigla: string; nome: string }[] = []
  for (const r of rows(sheet('Configurações'), 5)) {
    const rule = clean(r[1])
    if (/prazo de devolu/i.test(rule) && typeof r[2] === 'number') loanDays = r[2]
    if (/multa por dia/i.test(rule) && typeof r[2] === 'number') finePerDay = r[2]
    const m = clean(r[7]).match(/^([A-Za-z]+)\s*-\s*(.+)$/)
    if (m) categories.push({ sigla: m[1].toUpperCase(), nome: m[2].trim() })
  }
  const settings = {
    libraryName: 'Biblioteca Adventista da Esperança',
    loanDays,
    finePerDay,
    maxActiveLoans: 3,
    pickupDays: 3,
    maxRenewals: 1,
    codePrefix: 'BAE',
    codeDigits: 5,
    categories,
    openingHours: DEFAULT_OPENING_HOURS,
    rulesText: `Devolva até a data indicada. Em caso de atraso, multa de R$ ${finePerDay.toFixed(2).replace('.', ',')} por dia e por livro. Livro danificado ou extraviado deve ser reposto (mesmo título) ou pago pelo valor definido pela direção.`,
  }

  // ───────────── Acervo ─────────────
  type T = { id: string; title: string; author: string; category: string; codes: (string | null)[]; variants: Map<string, number> }
  const groups = new Map<string, T>()
  const seenCodes = new Set<string>()
  let duplicatedCodes = 0
  for (const r of rows(sheet('Acervo'), 6)) {
    const title = clean(r[1])
    if (!title) continue
    const author = clean(r[2])
    const cat = clean(r[3]).match(/^([A-Za-z]+)\s*-/)?.[1]?.toUpperCase() ?? ''
    let code: string | null = r[0] === null || r[0] === '' ? null : normalizeCode(r[0])
    if (code && seenCodes.has(code)) {
      duplicatedCodes++
      warnings.push(`Código repetido na planilha: ${code} (${title}) — importado sem código.`)
      code = null
    }
    if (code) seenCodes.add(code)
    // "Grande Conflito, O" = "O Grande Conflito"
    const inverted = title.match(/^(.*),\s*(o|a|os|as|um|uma)$/i)
    const natural = inverted ? `${inverted[2][0].toUpperCase()}${inverted[2].slice(1).toLowerCase()} ${inverted[1]}` : title
    // Agrupa ignorando acentos e palavras pequenas: "Caminho a Cristo" = "Caminho para Cristo"
    const key = coverKey(natural, '')
    const t: T = groups.get(key) ?? { id: newId(), title: natural, author, category: cat, codes: [], variants: new Map() }
    if (!t.author && author) t.author = author
    if (!t.category && cat) t.category = cat
    t.codes.push(code)
    t.variants.set(natural, (t.variants.get(natural) ?? 0) + 1)
    groups.set(key, t)
  }
  // Nome exibido: a grafia mais usada; no empate, a mais bem escrita (mais palavras com maiúscula)
  let merged = 0
  const caps = (v: string) => v.split(' ').filter((w) => /^[A-ZÀ-Ý0-9]/.test(w)).length
  for (const t of groups.values()) {
    if (t.variants.size > 1) merged += t.variants.size - 1
    t.title = [...t.variants.entries()].sort((a, b) => b[1] - a[1] || caps(b[0]) - caps(a[0]))[0][0]
  }

  const titles: PlannedDoc[] = []
  const copies: PlannedDoc[] = []
  const codes: PlannedDoc[] = []
  const codeToCopy = new Map<string, { copy: PlannedDoc; title: PlannedDoc }>()
  let coverCount = 0
  for (const t of groups.values()) {
    const coverUrl = [t.title, ...t.variants.keys()].flatMap((v) => [covers[coverKey(v, t.author)]?.url, covers[coverKey(v, '')]?.url]).find(Boolean) ?? ''
    if (coverUrl) coverCount++
    const title: PlannedDoc = {
      id: t.id,
      data: {
        title: t.title,
        author: t.author,
        category: t.category,
        subtitle: '',
        publisher: '',
        year: null,
        isbn: '',
        synopsis: '',
        coverUrl,
        searchText: normalize(`${t.title} ${t.author}`),
        total: t.codes.length,
        available: t.codes.length,
        createdAt: now,
        updatedAt: now,
      },
    }
    titles.push(title)
    for (const code of t.codes) {
      const copy: PlannedDoc = {
        id: newId(),
        data: {
          titleId: t.id,
          titleName: t.title,
          author: t.author,
          code: null,
          legacyCode: code,
          acervo: 'antigo',
          shelfId: null,
          status: 'disponivel',
          currentLoanId: null,
          labelPrinted: true,
          notes: code ? '' : 'Importado da planilha sem código — gerar código novo ou informar o código antigo.',
          createdAt: now,
          updatedAt: now,
        },
      }
      copies.push(copy)
      if (code) {
        codes.push({ id: code, data: { copyId: copy.id, kind: 'legado' } })
        codeToCopy.set(code, { copy, title })
      }
    }
  }

  // ───────────── Leitores ─────────────
  const members: PlannedDoc[] = []
  const memberByName = new Map<string, { id: string; name: string; phone: string }>()
  existingMembers.forEach((m) => memberByName.set(normalize(m.name), m))
  const addMember = (name: string, phone: string, notes: string) => {
    const doc: PlannedDoc = {
      id: newId(),
      data: { uid: null, name, nameSearch: normalize(name), phone, email: '', notes, role: 'leitor', status: 'ativo', origin: 'importado', createdAt: now, updatedAt: now },
    }
    members.push(doc)
    const m = { id: doc.id, name, phone }
    memberByName.set(normalize(name), m)
    return m
  }
  for (const r of rows(sheet('Leitores'), 6)) {
    const name = clean(r[0])
    if (!name || memberByName.has(normalize(name))) continue
    addMember(name, clean(r[1]), clean(r[2]))
  }

  // ───────────── Empréstimos ─────────────
  const loans: PlannedDoc[] = []
  for (const r of rows(sheet('Empréstimos'), 6)) {
    const [, date, rawCode, , readerName, phone, attendant, due, returned, , , , paid, notes] = r
    if (!(date instanceof Date) || !rawCode || !readerName) continue
    const code = normalizeCode(rawCode)
    const found = codeToCopy.get(code)
    if (!found) {
      warnings.push(`Empréstimo ignorado: código ${code} não está no acervo.`)
      continue
    }
    const member = memberByName.get(normalize(clean(readerName))) ?? addMember(clean(readerName), clean(phone), '')
    const checkout = localNoon(date)
    const dueDate = due instanceof Date ? localEndOfDay(due) : new Date(checkout.getTime() + loanDays * 86400000)
    const back = returned instanceof Date ? localNoon(returned) : null
    const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
    const late = back ? Math.max(0, Math.round((day(back) - day(dueDate)) / 86400000)) : 0
    const fine = Math.round(late * finePerDay * 100) / 100
    const loan: PlannedDoc = {
      id: newId(),
      data: {
        memberId: member.id,
        memberName: member.name,
        memberPhone: member.phone || clean(phone),
        titleId: found.title.id,
        titleName: found.title.data.title,
        copyId: found.copy.id,
        copyCode: code,
        acervo: 'antigo',
        status: back ? 'devolvido' : 'emprestado',
        requestedAt: checkout,
        checkoutAt: checkout,
        dueDate,
        returnedAt: back,
        closedAt: back,
        renewals: 0,
        finePerDay,
        fineAmount: fine,
        finePaid: fine === 0 || /sim/i.test(clean(paid)),
        attendantId: null,
        attendantName: clean(attendant),
        returnNote: clean(notes),
        updatedAt: now,
      },
    }
    loans.push(loan)
    if (!back) {
      found.copy.data.status = 'emprestado'
      found.copy.data.currentLoanId = loan.id
      found.title.data.available = Math.max(0, (found.title.data.available as number) - 1)
    }
  }

  return {
    settings,
    titles,
    copies,
    codes,
    members,
    loans,
    stats: {
      titles: titles.length,
      copies: copies.length,
      legacy: codes.length,
      covers: coverCount,
      merged,
      duplicatedCodes,
      members: members.length,
      loans: loans.length,
    },
    warnings,
  }
}
