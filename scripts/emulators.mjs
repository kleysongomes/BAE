// Sobe o Firebase Emulator Suite (Auth + Firestore) preservando os dados entre execuções.
// Os dados ficam em ./emulator-data e são salvos automaticamente ao encerrar (Ctrl+C).
// Uso: node scripts/emulators.mjs ["comando a rodar junto", ex.: "npm run dev"]
import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { recoverExport } from './emulator-data.mjs'

recoverExport() // caso a última sessão tenha deixado um export pendente

const hasData = existsSync('emulator-data/firebase-export-metadata.json')
const extra = process.argv.slice(2).join(' ')
const args = [
  'firebase',
  extra ? 'emulators:exec' : 'emulators:start',
  '--project', 'demo-bae',
  ...(hasData ? ['--import=./emulator-data'] : []),
  '--export-on-exit=./emulator-data',
  ...(extra ? ['--ui', JSON.stringify(extra)] : []),
]
if (!hasData) console.log('ℹ Banco local vazio. Com os emuladores no ar, rode "npm run seed" em outro terminal para importar a planilha.\n')

const child = spawn('npx', args, { stdio: 'inherit', shell: true })
// Ctrl+C: deixa o firebase-tools exportar e encerrar sozinho
process.on('SIGINT', () => {})
child.on('exit', (code) => {
  recoverExport()
  process.exit(code ?? 0)
})
