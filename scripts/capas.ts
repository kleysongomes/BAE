/**
 * Busca capas para os títulos do acervo que ainda não têm imagem.
 *
 *   npm run capas                 busca os títulos sem capa que ainda não foram tentados
 *   npm run capas -- --retry      tenta de novo os que não acharam capa antes
 *   npm run capas -- --dry        só mostra o que faria, sem gravar
 *
 * Fontes: Open Library (sempre) e Google Books (se GOOGLE_BOOKS_KEY estiver definida).
 * Os resultados ficam em scripts/data/capas.json, que o seed reaplica e que serve para
 * levar as capas para o Firebase de produção. Capas cadastradas à mão nunca são trocadas.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { bestCover, coverKey, searchCovers } from '../src/lib/coverSearch'
import { CACHE_FILE, loadCoverCache, saveCoverCache as saveCache } from './capas-cache'

const PROJECT = 'demo-bae'
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'

const args = process.argv.slice(2)
const retry = args.includes('--retry')
const dry = args.includes('--dry')
// Chaves locais (gitignored): GOOGLE_BOOKS_KEY em .env.development.local ou .env.local
for (const f of ['.env.development.local', '.env.local']) {
  try {
    process.loadEnvFile(join(dirname(fileURLToPath(import.meta.url)), '..', f))
  } catch {
    /* arquivo opcional */
  }
}
const googleKey = process.env.GOOGLE_BOOKS_KEY || undefined

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// As capas encontradas são baixadas para public/capas e servidas pelo próprio site:
// abrem na hora (o Open Library chega a levar vários segundos por imagem) e não somem se a fonte mudar.
const COVERS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'capas')

function slug(key: string): string {
  return key.replace(/\|/g, '--').replace(/[^a-z0-9-]+/g, '-').replace(/-{3,}/g, '--').replace(/^-|-$/g, '').slice(0, 80) || 'capa'
}

/** Baixa a imagem; devolve o caminho público (/capas/...) ou null se não for uma imagem válida. */
async function download(remote: string, key: string): Promise<string | null> {
  const r = await fetch(remote, { redirect: 'follow' })
  if (!r.ok || !(r.headers.get('content-type') ?? '').startsWith('image/')) return null
  const buf = Buffer.from(await r.arrayBuffer())
  if (buf.length < 3000) return null // imagem vazia/placeholder
  mkdirSync(COVERS_DIR, { recursive: true })
  const file = `${slug(key)}.jpg`
  writeFileSync(join(COVERS_DIR, file), buf)
  return `/capas/${file}`
}

const isLocal = (url: string) => url.startsWith('/capas/') && existsSync(join(COVERS_DIR, url.slice('/capas/'.length)))

async function main() {
  initializeApp({ projectId: PROJECT })
  const db = getFirestore()
  const snap = await db.collection('titles').get()
  const cache = loadCoverCache()
  const pending = snap.docs.filter((d) => !d.data().coverUrl)
  console.log(`\n${snap.size} títulos · ${snap.size - pending.length} já com capa · ${pending.length} sem capa`)
  console.log(`Fontes: Open Library${googleKey ? ' + Google Books' : ' (defina GOOGLE_BOOKS_KEY para usar também o Google Books)'}\n`)

  let found = 0
  let applied = 0
  let missed = 0
  let errors = 0
  const updates: { id: string; url: string }[] = []

  for (const [i, d] of pending.entries()) {
    const t = d.data() as { title: string; author?: string }
    const author = t.author ?? ''
    const key = coverKey(t.title, author)
    const prev = cache[key]
    const tag = `[${String(i + 1).padStart(3)}/${pending.length}]`

    if (prev?.url) {
      // já encontrada: garante o arquivo local (baixa de novo se faltar)
      let url: string | null = prev.url
      const src = prev.sourceUrl ?? (url.startsWith('http') ? url : undefined)
      if (!isLocal(url) && src && !dry) url = await download(src, key).catch(() => null)
      if (url && !prev.sourceUrl && src) prev.sourceUrl = src
      if (url) {
        prev.url = url
        updates.push({ id: d.id, url })
        applied++
        continue
      }
    }
    if (prev && (!retry || prev.rejected)) {
      missed++
      continue
    }
    try {
      const cands = await searchCovers(t.title, author, { googleKey })
      const best = bestCover(cands)
      const local = best && !dry ? await download(best.url, key).catch(() => null) : best?.url ?? null
      cache[key] = { title: t.title, author, url: local, sourceUrl: best?.url, source: best?.source, matched: best ? `${best.title} — ${best.authors.join(', ')}` : undefined, checkedAt: new Date().toISOString() }
      if (best && local) {
        found++
        updates.push({ id: d.id, url: local })
        console.log(`${tag} ✔ ${t.title}  →  ${best.title} (${best.source})`)
      } else {
        missed++
        console.log(`${tag} · ${t.title}  (não encontrada)`)
      }
    } catch (e) {
      errors++
      console.log(`${tag} ✖ ${t.title}: ${(e as Error).message}`)
      if ((e as { status?: number }).status === 429) {
        console.log('   Limite de consultas atingido; aguardando 30s...')
        await sleep(30_000)
      }
    }
    if (!dry && (i + 1) % 20 === 0) saveCache(cache)
    await sleep(350)
  }

  if (!dry) {
    saveCache(cache)
    for (let i = 0; i < updates.length; i += 400) {
      const batch = db.batch()
      updates.slice(i, i + 400).forEach((u) => batch.update(db.doc(`titles/${u.id}`), { coverUrl: u.url }))
      await batch.commit()
    }
  }
  console.log(`\n✔ ${found} capas novas encontradas, ${applied} reaplicadas do arquivo, ${missed} sem capa${errors ? `, ${errors} com erro (rode de novo)` : ''}.`)
  console.log(dry ? '(--dry: nada foi gravado)' : `Gravado no banco e em ${CACHE_FILE}.`)
  if (missed) console.log('Os sem capa ficam com "Sem imagem"; a equipe pode usar o botão "Buscar capa" no cadastro do livro.\n')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
