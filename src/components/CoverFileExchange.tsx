import { useState, type ChangeEvent } from 'react'
import { doc, writeBatch } from 'firebase/firestore'
import { Download, Upload } from 'lucide-react'
import { db } from '../lib/firebase'
import { col } from '../lib/db'
import { cleanSynopsis } from '../lib/coverSearch'
import { displayTitle } from '../lib/format'
import { useLibrary } from '../lib/library'
import type { Title } from '../lib/types'
import { Alert, Button, Card } from './ui'

/** Instruções que vão no topo do .txt, para colar no Gemini (ou outra IA) junto com a lista. */
const INSTRUCTIONS = `Para cada livro da lista abaixo (cada linha traz o ID, o título, o autor e o ISBN, separados por barras verticais), encontre:
1. o link DIRETO da imagem da capa (terminando em .jpg, .png ou .webp, ou um link de imagem do Google Livros / Open Library / site da editora). Não invente links: se não achar, deixe vazio.
2. uma sinopse curta em português do Brasil, se houver (até 600 caracteres). Se não souber, deixe vazio.

Responda SOMENTE com um JSON neste formato, mantendo o ID exatamente igual:
[
  {"id": "ID_DO_LIVRO", "capa": "https://...", "sinopse": "..."}
]

Livros:`

interface Row {
  id: string
  capa?: string
  sinopse?: string
}

interface Checked {
  title: Title
  cover: string | null
  coverBroken: string | null
  synopsis: string | null
}

/** Confere se o link abre como imagem (link inventado ou quebrado não é gravado). */
function imageLoads(url: string, ms = 10000): Promise<boolean> {
  return new Promise((ok) => {
    const img = new Image()
    const timer = setTimeout(() => ok(false), ms)
    img.referrerPolicy = 'no-referrer'
    img.onload = () => {
      clearTimeout(timer)
      ok(img.naturalWidth > 20 && img.naturalHeight > 20)
    }
    img.onerror = () => {
      clearTimeout(timer)
      ok(false)
    }
    img.src = url
  })
}

/** Aceita o JSON puro ou com texto/```json``` em volta (como as IAs costumam responder). */
export function parseAiAnswer(text: string): Row[] {
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  if (start < 0 || end < start) throw new Error('Não achei a lista em JSON na resposta (ela começa com [ e termina com ]).')
  const data = JSON.parse(text.slice(start, end + 1)) as unknown
  if (!Array.isArray(data)) throw new Error('A resposta não é uma lista.')
  return data
    .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && typeof (r as { id?: unknown }).id === 'string')
    .map((r) => ({
      id: String(r.id).trim(),
      capa: typeof r.capa === 'string' ? r.capa.trim() : '',
      sinopse: typeof r.sinopse === 'string' ? r.sinopse.trim() : '',
    }))
}

/**
 * Capas e sinopses por arquivo: baixa a lista dos livros sem capa (para pedir a uma IA, como o Gemini)
 * e importa a resposta. Só grava capa cujo link abre como imagem, e sinopse só em livro que ainda não tem.
 */
export function CoverFileExchange() {
  const { titles, titlesById } = useLibrary()
  const [answer, setAnswer] = useState('')
  const [checking, setChecking] = useState<{ done: number; total: number } | null>(null)
  const [checked, setChecked] = useState<Checked[] | null>(null)
  const [unknownIds, setUnknownIds] = useState(0)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ tone: 'green' | 'red' | 'gold'; text: string } | null>(null)

  const without = titles.filter((t) => !t.coverUrl?.trim())

  const download = () => {
    const lines = without.map((t) => [t.id, displayTitle(t.title), t.author || '-', t.isbn || '-'].join(' | '))
    const text = `${INSTRUCTIONS}\n${lines.join('\n')}\n`
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `livros-sem-capa-${new Date().toISOString().slice(0, 10)}.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (f) setAnswer(await f.text())
  }

  const check = async () => {
    setMessage(null)
    setChecked(null)
    let rows: Row[]
    try {
      rows = parseAiAnswer(answer)
    } catch (e) {
      setMessage({ tone: 'red', text: e instanceof Error ? e.message : 'Não foi possível ler a resposta.' })
      return
    }
    const known = rows.filter((r) => titlesById.has(r.id))
    setUnknownIds(rows.length - known.length)
    const out: Checked[] = []
    setChecking({ done: 0, total: known.length })
    // Testa 6 links por vez
    for (let i = 0; i < known.length; i += 6) {
      const part = await Promise.all(
        known.slice(i, i + 6).map(async (r) => {
          const title = titlesById.get(r.id)!
          const url = r.capa && /^https:\/\//i.test(r.capa) && !title.coverUrl ? r.capa : ''
          const ok = url ? await imageLoads(url) : false
          const syn = r.sinopse && !title.synopsis?.trim() ? cleanSynopsis(r.sinopse) : ''
          return { title, cover: ok ? url : null, coverBroken: url && !ok ? url : null, synopsis: syn.length >= 40 ? syn : null }
        }),
      )
      out.push(...part)
      setChecking({ done: Math.min(known.length, i + 6), total: known.length })
    }
    setChecking(null)
    setChecked(out)
  }

  const save = async () => {
    if (!checked) return
    const writes = checked.filter((c) => c.cover || c.synopsis)
    setSaving(true)
    try {
      for (let i = 0; i < writes.length; i += 400) {
        const batch = writeBatch(db)
        for (const c of writes.slice(i, i + 400)) {
          batch.update(doc(col.titles, c.title.id), {
            ...(c.cover ? { coverUrl: c.cover } : {}),
            ...(c.synopsis ? { synopsis: c.synopsis, synopsisSource: 'ia' } : {}),
          })
        }
        await batch.commit()
      }
      const covers = writes.filter((c) => c.cover).length
      const syn = writes.filter((c) => c.synopsis).length
      setMessage({ tone: 'green', text: `Gravado: ${covers} capa(s) e ${syn} sinopse(s).` })
      setChecked(null)
      setAnswer('')
    } catch (e) {
      setMessage({ tone: 'red', text: e instanceof Error ? e.message : 'Não foi possível gravar.' })
    } finally {
      setSaving(false)
    }
  }

  const covers = checked?.filter((c) => c.cover).length ?? 0
  const broken = checked?.filter((c) => c.coverBroken) ?? []
  const synopses = checked?.filter((c) => c.synopsis).length ?? 0

  return (
    <Card className="space-y-3 p-5 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Capas e sinopses por arquivo (Gemini)</h2>
          <p className="text-sm text-slate-600">
            1. Baixe a lista dos livros sem capa ({without.length}) e cole no Gemini: o arquivo já traz as instruções. 2. Cole aqui a resposta dele.
            Só são gravadas as capas cujo link abre como imagem, e as sinopses só entram em livros que ainda não têm.
          </p>
        </div>
        <Button type="button" variant="outline" icon={<Download className="size-4" />} disabled={!without.length} onClick={download}>
          Baixar lista (.txt)
        </Button>
      </div>
      <textarea
        className="input font-mono text-xs"
        rows={5}
        placeholder='Cole aqui a resposta do Gemini: [{"id": "...", "capa": "https://...", "sinopse": "..."}]'
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" icon={<Upload className="size-4" />} disabled={!answer.trim() || !!checking} loading={!!checking} onClick={() => void check()}>
          Conferir resposta
        </Button>
        <label className="inline-flex cursor-pointer items-center rounded-lg px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50">
          ou abrir arquivo (.json / .txt)
          <input type="file" accept=".json,.txt,application/json,text/plain" className="sr-only" onChange={(e) => void onFile(e)} />
        </label>
      </div>
      {checking && <p className="text-xs text-slate-500">Testando os links das capas: {checking.done} de {checking.total}…</p>}
      {checked && (
        <div className="space-y-2">
          <Alert tone={covers || synopses ? 'green' : 'gold'}>
            {covers} capa(s) com link funcionando · {synopses} sinopse(s) para livros sem sinopse
            {broken.length > 0 && ` · ${broken.length} link(s) de capa quebrado(s), que não serão gravados`}
            {unknownIds > 0 && ` · ${unknownIds} ID(s) que não existem no acervo (ignorados)`}
          </Alert>
          {broken.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-slate-600">Ver livros com link quebrado</summary>
              <ul className="mt-1 list-disc pl-5 text-slate-600">
                {broken.map((c) => <li key={c.title.id}>{displayTitle(c.title.title)}</li>)}
              </ul>
            </details>
          )}
          <Button type="button" variant="gold" loading={saving} disabled={!covers && !synopses} onClick={() => void save()}>
            Gravar {covers} capa(s) e {synopses} sinopse(s)
          </Button>
        </div>
      )}
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
    </Card>
  )
}
