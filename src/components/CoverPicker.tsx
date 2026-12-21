import { useState } from 'react'
import { Check, ImageOff, Search } from 'lucide-react'
import { searchCovers, type CoverCandidate } from '../lib/coverSearch'
import { Badge, BookCover, Button, cx } from './ui'

const GOOGLE_KEY = import.meta.env.VITE_GOOGLE_BOOKS_KEY as string | undefined

/**
 * Campo de capa do livro: mostra a capa atual, permite colar uma URL ou buscar
 * capas no Open Library / Google Books pelo título e autor e escolher uma.
 */
export function CoverPicker({ title, author, value, onChange }: { title: string; author: string; value: string; onChange: (url: string) => void }) {
  const [results, setResults] = useState<CoverCandidate[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const search = async () => {
    if (!title.trim()) return setError('Preencha o título primeiro.')
    setBusy(true)
    setError('')
    try {
      setResults((await searchCovers(title, author, { googleKey: GOOGLE_KEY })).slice(0, 12))
    } catch {
      setError('Não foi possível buscar agora. Verifique a internet e tente de novo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-xl border border-pearl-200 p-3">
      <div className="flex gap-3">
        <BookCover title={title || 'Livro'} url={value || undefined} className="w-20 shrink-0" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="label mb-0">Capa (opcional)</div>
          <input className="input" type="url" placeholder="Cole a URL de uma imagem ou use Buscar capa" value={value} onChange={(e) => onChange(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" icon={<Search className="size-4" />} loading={busy} onClick={() => void search()}>Buscar capa</Button>
            {value && <Button type="button" size="sm" variant="ghost" icon={<ImageOff className="size-4" />} onClick={() => onChange('')}>Remover capa</Button>}
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
      </div>

      {results && (
        <div className="mt-3 border-t border-pearl-200 pt-3">
          {results.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhuma capa encontrada para “{title}”. Sem capa, o livro aparece com “Sem imagem” e a logo da biblioteca.</p>
          ) : (
            <>
              <p className="mb-2 text-xs text-slate-500">Clique na capa certa. “Confere” = título e autor batem; confira a edição pela imagem.</p>
              <div className="grid max-h-72 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
                {results.map((c) => (
                  <button
                    type="button"
                    key={c.url}
                    onClick={() => onChange(c.url)}
                    className={cx('group relative rounded-lg p-1.5 text-left transition hover:bg-pearl-50', value === c.url && 'bg-brand-50 ring-2 ring-brand-400')}
                    title={`${c.title} — ${c.authors.join(', ')}`}
                  >
                    <BookCover title={c.title} url={c.url} className="w-full" />
                    {value === c.url && <Check className="absolute top-2 right-2 size-5 rounded-full bg-brand-600 p-0.5 text-white" />}
                    <div className="mt-1 line-clamp-2 text-[0.7rem] leading-tight font-medium">{c.title}</div>
                    <div className="truncate text-[0.65rem] text-slate-500">{c.authors[0] ?? 'autor desconhecido'}{c.year ? ` · ${c.year}` : ''}</div>
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      {c.score !== null && <Badge tone="green">Confere</Badge>}
                      {c.portuguese && <Badge tone="blue">PT</Badge>}
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
