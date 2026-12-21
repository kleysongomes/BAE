/**
 * Importa a planilha "BAE - Controle de Empréstimos.xlsx" para o Firebase Emulator.
 *
 * Uso (com os emuladores rodando — `npm run emulators` ou `npm start`):
 *   npm run seed -- "C:\caminho\BAE - Controle de Empréstimos.xlsx"
 *   npm run seed -- "<arquivo>" --reset      (apaga tudo antes de importar)
 *
 * Cria também três contas de teste (senha bae123):
 *   admin@bae.local · bibliotecario@bae.local · leitor pelo telefone (84) 9 0000-0001
 *
 * Segurança: este script só fala com o EMULADOR. Na produção, a importação é feita
 * pelo botão "Importar planilha" do administrador (mesma lógica: src/lib/importPlan.ts).
 */
import ExcelJS from 'exceljs'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { buildImportPlan, type PlannedDoc } from '../src/lib/importPlan'
import { loadCoverCache } from './capas-cache'

const PROJECT = 'demo-bae'
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'
process.env.FIRESTORE_EMULATOR_HOST = FS_HOST
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST

const args = process.argv.slice(2)
const reset = args.includes('--reset')
const file = args.find((a) => !a.startsWith('--')) ?? join(homedir(), 'Downloads', 'BAE - Controle de Empréstimos.xlsx')

const normalize = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()

async function clearEmulator() {
  const fs = await fetch(`http://${FS_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' })
  const au = await fetch(`http://${AUTH_HOST}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' })
  if (!fs.ok || !au.ok) throw new Error('Falha ao limpar o emulador.')
}

async function main() {
  // Confere que o emulador está no ar (e que não estamos falando com produção)
  try {
    await fetch(`http://${FS_HOST}/`)
  } catch {
    console.error(`\n✖ Emulador do Firestore não encontrado em ${FS_HOST}. Rode "npm run emulators" em outro terminal.\n`)
    process.exit(1)
  }
  if (!existsSync(file)) {
    console.error(`\n✖ Planilha não encontrada: ${file}\n  Uso: npm run seed -- "caminho\\da\\planilha.xlsx"\n`)
    process.exit(1)
  }

  initializeApp({ projectId: PROJECT })
  const db = getFirestore()
  const auth = getAuth()

  if (reset) {
    await clearEmulator()
    console.log('• Emulador limpo.')
  } else {
    const existing = await db.collection('titles').limit(1).get()
    if (!existing.empty) {
      console.error('\n✖ O banco local já tem dados. Use --reset para apagar e importar de novo.\n')
      process.exit(1)
    }
  }

  // ───────────── Contas de teste ─────────────
  const now = new Date()
  const demo = [
    { email: 'admin@bae.local', name: 'Kleyson de Oliveira Gomes', role: 'admin', phone: '', loginPhone: null },
    { email: 'bibliotecario@bae.local', name: 'Pedro Henrique Sabino dos Santos', role: 'bibliotecario', phone: '', loginPhone: null },
    // Leitor que entra pelo telefone (o padrão para quem cria conta pelo site)
    { email: '84900000001@telefone.bae', name: 'Leitor de Teste', role: 'leitor', phone: '(84) 9 0000-0001', loginPhone: '84900000001' },
  ]
  const accounts: { id: string; name: string; phone: string }[] = []
  for (const d of demo) {
    const u = await auth.createUser({ email: d.email, password: 'bae123', displayName: d.name })
    await db.doc(`members/${u.uid}`).set({
      uid: u.uid,
      name: d.name,
      nameSearch: normalize(d.name),
      phone: d.phone,
      email: d.loginPhone ? '' : d.email,
      loginPhone: d.loginPhone,
      notes: 'Conta de teste do beta',
      role: d.role,
      status: 'ativo',
      origin: 'cadastro',
      createdAt: now,
      updatedAt: now,
    })
    accounts.push({ id: u.uid, name: d.name, phone: d.phone })
  }

  // ───────────── Planilha ─────────────
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(file)
  const plan = buildImportPlan(wb, {
    newId: () => db.collection('_').doc().id,
    covers: loadCoverCache(),
    existingMembers: accounts,
    now,
  })
  plan.warnings.forEach((w) => console.warn(`  ! ${w}`))

  const ops: { path: string; data: Record<string, unknown> }[] = [
    { path: 'settings/general', data: plan.settings },
    { path: 'counters/copyCode', data: { next: 1 } },
    ...plan.titles.map((d: PlannedDoc) => ({ path: `titles/${d.id}`, data: d.data })),
    ...plan.copies.map((d) => ({ path: `copies/${d.id}`, data: d.data })),
    ...plan.codes.map((d) => ({ path: `codes/${d.id}`, data: d.data })),
    ...plan.members.map((d) => ({ path: `members/${d.id}`, data: d.data })),
    ...plan.loans.map((d) => ({ path: `loans/${d.id}`, data: d.data })),
  ]
  // Lotes sequenciais (mais previsível no emulador do que o BulkWriter)
  for (let i = 0; i < ops.length; i += 400) {
    const batch = db.batch()
    ops.slice(i, i + 400).forEach((o) => batch.set(db.doc(o.path), o.data))
    await batch.commit()
  }

  const s = plan.stats
  const cfg = plan.settings as { loanDays: number; finePerDay: number; categories: unknown[] }
  console.log(`• Configurações: prazo ${cfg.loanDays} dias, multa R$ ${cfg.finePerDay}/dia, ${cfg.categories.length} categorias.`)
  console.log(`• Acervo: ${s.titles} títulos, ${s.copies} exemplares (${s.legacy} com código legado, ${s.copies - s.legacy} sem código${s.duplicatedCodes ? `, ${s.duplicatedCodes} código(s) repetido(s)` : ''}; ${s.covers} com capa${s.merged ? `; ${s.merged} grafia(s) repetida(s) unificada(s)` : ''}).`)
  console.log('• Contas de teste criadas (senha bae123): admin@bae.local, bibliotecario@bae.local e leitor pelo telefone (84) 9 0000-0001')
  console.log(`• Leitores importados: ${s.members}.`)
  console.log(`• Empréstimos importados: ${s.loans}.`)
  console.log('\n✔ Importação concluída. Abra http://localhost:5173\n')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
