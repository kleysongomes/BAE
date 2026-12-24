import { useState } from 'react'
import { Link } from 'react-router'
import { fmtDate } from '../lib/format'
import { unblockBook, useBlockedBooks } from '../lib/pdfLibrary'
import { Button, Card } from './ui'
import { useToast } from './toast'

/** Livros em PDF marcados como impróprios pelos leitores: a equipe confere e pode liberar. */
export function BlockedBooksAdmin() {
  const blocked = useBlockedBooks()
  const [busy, setBusy] = useState('')
  const toast = useToast()
  const list = [...blocked.data].sort((a, b) => (b.at?.toMillis() ?? 0) - (a.at?.toMillis() ?? 0))

  const release = async (id: string) => {
    setBusy(id)
    try {
      await unblockBook(id)
      toast.success('Livro liberado: ele volta a aparecer para todos.')
    } catch (e) {
      toast.fail(e)
    } finally {
      setBusy('')
    }
  }

  return (
    <Card className="space-y-3 p-5 lg:col-span-2">
      <div>
        <h2 className="font-semibold">Livros em PDF marcados como impróprios</h2>
        <p className="text-sm text-slate-600">Qualquer leitor logado pode marcar um livro da página <Link to="/livros-pdf" className="text-brand-600 hover:underline">Livros em PDF</Link>; ele some para todos. Se a marcação foi um engano, libere aqui.</p>
      </div>
      {!list.length ? (
        <p className="text-sm text-slate-500">{blocked.loading ? 'Carregando…' : 'Nenhum livro marcado.'}</p>
      ) : (
        <ul className="divide-y divide-pearl-200 rounded-lg border border-pearl-200">
          {list.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{b.title}</div>
                <div className="text-xs text-slate-500">{b.source === 'google' ? 'Google Livros' : 'Internet Archive'} · marcado por {b.byName} em {fmtDate(b.at)}</div>
              </div>
              <Button type="button" size="sm" variant="outline" loading={busy === b.id} onClick={() => release(b.id)}>Liberar</Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
