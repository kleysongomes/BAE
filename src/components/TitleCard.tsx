import { Link } from 'react-router'
import { displayTitle } from '../lib/format'
import type { Title } from '../lib/types'
import { Badge, BookCover } from './ui'
import { WishlistButton } from './WishlistButton'

export function TitleCard({ title: t }: { title: Title }) {
  return (
    <div className="relative">
      <Link to={`/livro/${t.id}`} className="group block">
        <BookCover title={t.title} author={t.author} url={t.coverUrl} className="w-full transition group-hover:-translate-y-1 group-hover:shadow-xl" />
        <div className="mt-2">
          <div className="line-clamp-2 text-[0.95rem] leading-snug font-semibold text-slate-800 group-hover:text-brand-600">{displayTitle(t.title)}</div>
          {t.author && <div className="truncate text-sm text-slate-500">{t.author}</div>}
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1">
            {t.available > 0 ? (
              <Badge tone="green">{t.available} {t.available > 1 ? 'disponíveis' : 'disponível'}</Badge>
            ) : (
              <Badge tone="slate">Indisponível</Badge>
            )}
            {t.total > 1 && <span className="text-xs text-slate-500">{t.total} volumes</span>}
          </div>
        </div>
      </Link>
      <WishlistButton title={t} compact />
    </div>
  )
}
