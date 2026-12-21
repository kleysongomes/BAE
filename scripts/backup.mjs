// Salva agora os dados do emulador em ./emulator-data (sem precisar desligá-lo).
import { spawnSync } from 'node:child_process'
import { recoverExport } from './emulator-data.mjs'

const r = spawnSync('npx', ['firebase', 'emulators:export', './emulator-data', '--project', 'demo-bae', '--force'], { stdio: 'inherit', shell: true })
if (r.status !== 0 && !recoverExport()) process.exit(r.status ?? 1)
if (r.status === 0) console.log('✔ Backup salvo em ./emulator-data')
