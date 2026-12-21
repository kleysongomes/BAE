// Recuperação do export do emulador no Windows.
// O firebase-tools exporta para uma pasta temporária "firebase-export-*" e depois a renomeia
// para ./emulator-data. No Windows o processo Java às vezes ainda segura os arquivos e a
// renomeação falha (EPERM), deixando os dados completos na pasta temporária.
// Esta função copia o export temporário mais recente para ./emulator-data.
import { cpSync, existsSync, readdirSync, rmSync, statSync } from 'node:fs'

export function recoverExport(target = 'emulator-data') {
  const temps = readdirSync('.')
    .filter((d) => d.startsWith('firebase-export-') && existsSync(`${d}/firebase-export-metadata.json`))
    .map((d) => ({ d, t: statSync(d).mtimeMs }))
    .sort((a, b) => b.t - a.t)
  if (!temps.length) return false
  const latest = temps[0].d
  if (existsSync(target)) rmSync(target, { recursive: true, force: true })
  cpSync(latest, target, { recursive: true })
  for (const { d } of temps) {
    try {
      rmSync(d, { recursive: true, force: true })
    } catch {
      /* ainda bloqueada: será limpa na próxima vez */
    }
  }
  console.log(`✔ Dados do emulador salvos em ./${target} (recuperado de ${latest}).`)
  return true
}
