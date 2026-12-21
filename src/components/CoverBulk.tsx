import { useRef, useState } from 'react'
import { ImageIcon, Square } from 'lucide-react'
import { bestCover, cleanIsbn, coverKey, googleErrorMessage, searchCovers } from '../lib/coverSearch'
import { setFoundCover } from '../lib/db'
import { useLibrary } from '../lib/library'
import type { Title } from '../lib/types'
import { Alert, Button, Card } from './ui'

const PAUSE_MS = 700 // devagar para não estourar o limite por minuto do Google

/**
 * Busca a capa dos livros que ainda não têm (Google Books + Open Library), com ISBN primeiro quando houver.
 * Livros com o mesmo nome e autor são procurados uma vez só. Quem já foi procurado e não achou fica marcado,
 * para não gastar a cota de novo (dá para procurar de novo depois).
 */
export function CoverBulk() {
  const { titles, loadingCatalog } = useLibrary()
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0, found: 0 })
  const [result, setResult] = useState<{ tone: 'green' | 'gold' | 'red'; text: string } | null>(null)
  const stop = useRef(false)

  const without = titles.filter((t) => !t.coverUrl?.trim())
  const notTried = without.filter((t) => !t.coverCheckedAt)

  const run = async (list: Title[]) => {
    const groups = new Map<string, Title[]>()
    for (const t of list) {
      const k = cleanIsbn(t.isbn) || coverKey(t.title, t.author)
      groups.set(k, [...(groups.get(k) ?? []), t])
    }
    const work = [...groups.values()]
    stop.current = false
    setRunning(true)
    setResult(null)
    let found = 0
    let done = 0
    // Grava sem esperar a confirmação do banco a cada livro (a busca segue); confere tudo no fim
    const saves: Promise<unknown>[] = []
    setProgress({ done, total: work.length, found })
    try {
      for (const group of work) {
        if (stop.current) break
        const first = group.find((t) => cleanIsbn(t.isbn)) ?? group[0]
        const best = bestCover(await searchCovers(first.title, first.author, { isbn: first.isbn, saveQuota: true }))
        saves.push(...group.map((t) => setFoundCover(t.id, best?.url ?? null)))
        if (best) found += group.length
        done++
        setProgress({ done, total: work.length, found })
        await new Promise((ok) => setTimeout(ok, PAUSE_MS))
      }
      await Promise.all(saves)
      setResult({
        tone: found ? 'green' : 'gold',
        text: `${stop.current ? 'Busca interrompida. ' : ''}${found} livro(s) ganharam capa. Os que não foram encontrados podem receber a capa à mão no cadastro do livro (Buscar capa ou colar a URL).`,
      })
    } catch (e) {
      await Promise.allSettled(saves)
      setResult({ tone: 'red', text: `${googleErrorMessage(e)} ${found} livro(s) ganharam capa antes de parar; rode de novo para continuar de onde parou.` })
    } finally {
      setRunning(false)
    }
  }

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0

  return (
    <Card className="space-y-3 p-5 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Capas</h2>
          <p className="text-sm text-slate-600">
            Busca a capa dos livros sem capa (pelo ISBN quando houver). Só aceita quando o livro confere; o resto a equipe escolhe no
            cadastro do livro. Procura primeiro no Open Library (grátis) e só usa o Google quando não acha lá: cada livro gasta de 0 a 2
            das 1.000 consultas diárias do Google. Se a cota acabar, a busca para sozinha e continua de onde parou no dia seguinte.
          </p>
          {!loadingCatalog && (
            <p className="mt-1 text-sm text-slate-500">
              {titles.length - without.length} de {titles.length} livros com capa · {notTried.length} ainda não procurados
              {without.length > notTried.length && ` · ${without.length - notTried.length} procurados sem resultado`}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {running ? (
            <Button type="button" variant="outline" icon={<Square className="size-4" />} onClick={() => (stop.current = true)}>Parar</Button>
          ) : (
            <>
              <Button type="button" icon={<ImageIcon className="size-4" />} disabled={!notTried.length} onClick={() => void run(notTried)}>
                Buscar capas
              </Button>
              {without.length > notTried.length && (
                <Button type="button" variant="ghost" onClick={() => void run(without)}>Procurar de novo os não encontrados</Button>
              )}
            </>
          )}
        </div>
      </div>
      {(running || progress.done > 0) && (
        <div>
          <div className="h-2 overflow-hidden rounded-full bg-pearl-100"><div className="h-full bg-brand-500 transition-all" style={{ width: `${pct}%` }} /></div>
          <p className="mt-1 text-xs text-slate-500">{progress.done} de {progress.total} buscas · {progress.found} capa(s) encontrada(s)</p>
        </div>
      )}
      {result && <Alert tone={result.tone}>{result.text}</Alert>}
    </Card>
  )
}
