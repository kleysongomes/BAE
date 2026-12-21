import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { googleErrorMessage, searchSynopsis } from '../lib/coverSearch'
import { Button, Field } from './ui'


/** Campo de sinopse com "Buscar no Google" (só aceita resultado que confere título e autor). */
export function SynopsisField({ title, author, isbn, value, onChange }: { title: string; author: string; isbn?: string; value: string; onChange: (text: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null)

  const search = async () => {
    if (!title.trim()) return setNote({ tone: 'warn', text: 'Preencha o título primeiro.' })
    setBusy(true)
    setNote(null)
    try {
      const r = await searchSynopsis(title, author, { isbn })
      if (!r) return setNote({ tone: 'warn', text: `Não achamos sinopse em português para “${title}” no Google. Escreva uma, se quiser.` })
      onChange(r.text)
      setNote({ tone: 'ok', text: `Sinopse de “${r.title}”${r.authors.length ? ` (${r.authors.join(', ')})` : ''}, do Google Books. Revise antes de salvar.` })
    } catch (e) {
      setNote({ tone: 'warn', text: googleErrorMessage(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Field label="Sinopse">
      <textarea className="input" rows={4} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Resumo do livro que aparece para os leitores" />
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" icon={<Sparkles className="size-4" />} loading={busy} onClick={() => void search()}>
          Buscar sinopse no Google
        </Button>
        {note && <span className={note.tone === 'ok' ? 'text-xs text-green-700' : 'text-xs text-amber-700'}>{note.text}</span>}
      </div>
    </Field>
  )
}
