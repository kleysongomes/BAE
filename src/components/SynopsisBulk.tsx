import { useRef, useState } from 'react'
import { Sparkles, Square } from 'lucide-react'
import { coverKey, googleErrorMessage, searchSynopsis } from '../lib/coverSearch'
import { setFoundSynopsis } from '../lib/db'
import { useLibrary } from '../lib/library'
import type { Title } from '../lib/types'
import { Alert, Button, Card } from './ui'

const PAUSE_MS = 700 // devagar para não estourar o limite por minuto do Google

/**
 * Busca no Google Books a sinopse dos livros que ainda não têm. Livros com o mesmo nome
 * (volumes) são procurados uma vez só. Quem já foi procurado e não achou fica marcado,
 * para não gastar a cota de novo (dá para procurar de novo depois).
 */
export function SynopsisBulk() {
  const { titles, loadingCatalog } = useLibrary()
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0, found: 0 })
  const [result, setResult] = useState<{ tone: 'green' | 'gold' | 'red'; text: string } | null>(null)
  const stop = useRef(false)

  const without = titles.filter((t) => !t.synopsis?.trim())
  const notTried = without.filter((t) => !t.synopsisCheckedAt)

  const run = async (list: Title[]) => {
    const groups = new Map<string, Title[]>()
    for (const t of list) {
      const k = coverKey(t.title, t.author)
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
        const first = group[0]
        const r = await searchSynopsis(first.title, first.author)
        saves.push(...group.map((t) => setFoundSynopsis(t.id, r?.text ?? null)))
        if (r) found += group.length
        done++
        setProgress({ done, total: work.length, found })
        await new Promise((ok) => setTimeout(ok, PAUSE_MS))
      }
      await Promise.all(saves)
      setResult({
        tone: found ? 'green' : 'gold',
        text: `${stop.current ? 'Busca interrompida. ' : ''}${found} livro(s) ganharam sinopse. Os que não foram encontrados podem ser preenchidos à mão no cadastro do livro.`,
      })
    } catch (e) {
      await Promise.allSettled(saves)
      setResult({ tone: 'red', text: `${googleErrorMessage(e)} ${found} livro(s) ganharam sinopse antes de parar; rode de novo para continuar de onde parou.` })
    } finally {
      setRunning(false)
    }
  }

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0

  return (
    <Card className="space-y-3 p-5 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Sinopses</h2>
          <p className="text-sm text-slate-600">
            Busca no Google Books a sinopse em português dos livros sem sinopse. Só aceita quando título e autor
            conferem; o resto a equipe escreve no cadastro do livro.
          </p>
          {!loadingCatalog && (
            <p className="mt-1 text-sm text-slate-500">
              {titles.length - without.length} de {titles.length} livros com sinopse · {notTried.length} ainda não procurados
              {without.length > notTried.length && ` · ${without.length - notTried.length} procurados sem resultado`}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {running ? (
            <Button type="button" variant="outline" icon={<Square className="size-4" />} onClick={() => (stop.current = true)}>Parar</Button>
          ) : (
            <>
              <Button type="button" icon={<Sparkles className="size-4" />} disabled={!notTried.length} onClick={() => void run(notTried)}>
                Buscar sinopses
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
          <p className="mt-1 text-xs text-slate-500">{progress.done} de {progress.total} buscas · {progress.found} sinopse(s) encontrada(s)</p>
        </div>
      )}
      {result && <Alert tone={result.tone}>{result.text}</Alert>}
    </Card>
  )
}
