import { useMemo } from 'react'
import { Link } from 'react-router'
import { Medal, Trophy } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { col } from '../../lib/db'
import { useQuery } from '../../lib/hooks'
import type { RankingEntry } from '../../lib/types'
import { Avatar, Card, Empty, PageHeader, Spinner, cx } from '../../components/ui'

const SHOW = 20

const books = (n: number) => `${n} ${n === 1 ? 'livro' : 'livros'}`
/** "3 da biblioteca · 2 em PDF" (só as partes que existem). */
const detail = (e: RankingEntry) =>
  [e.count ? `${e.count} da biblioteca` : '', e.pdfs ? `${e.pdfs} em PDF` : ''].filter(Boolean).join(' · ')

/** Ranking de leitores: ranking único, com os livros devolvidos e os PDFs baixados desde o início. */
export default function Ranking() {
  const { user } = useAuth()
  // Coleção pequena (um registro por leitor): ordena aqui, somando livros e PDFs
  const source = useQuery<RankingEntry>(col.ranking)

  const rows = useMemo(() => {
    const score = (e: RankingEntry) => (Number(e.count) || 0) + (Number(e.pdfs) || 0)
    const list = source.data
      .filter((e) => !e.hidden && score(e) > 0)
      // Registro incompleto (sem nome, contagem como texto…) não pode quebrar a página
      .map((e) => ({ ...e, name: typeof e.name === 'string' && e.name.trim() ? e.name : 'Leitor', count: Number(e.count) || 0, pdfs: Number(e.pdfs) || 0, score: score(e) }))
      .sort((a, b) => b.score - a.score || (b.count ?? 0) - (a.count ?? 0) || a.name.localeCompare(b.name, 'pt-BR'))
    // Empate: mesma posição ("1º, 1º, 3º")
    let pos = 0
    return list.map((e, i) => {
      if (i === 0 || e.score !== list[i - 1].score) pos = i + 1
      return { ...e, pos }
    })
  }, [source.data])

  const top = rows.slice(0, SHOW)
  const mine = user ? rows.find((r) => r.id === user.uid) : undefined
  const meHidden = user ? source.data.find((r) => r.id === user.uid)?.hidden : false

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Ranking de leitores" subtitle="Quem mais leu: contam os livros da biblioteca devolvidos e os livros em PDF baixados pelo site." />

      {source.loading ? (
        <Spinner />
      ) : !top.length ? (
        <Empty icon={<Trophy className="size-10" />} title="Ninguém no ranking ainda">
          Os livros devolvidos aparecem aqui.
        </Empty>
      ) : (
        <>
          <Podium rows={top.slice(0, 3)} me={user?.uid} />
          {top.length > 3 && (
            <Card className="mt-5 divide-y divide-pearl-200">
              {top.slice(3).map((r) => (
                <div key={r.id} className={cx('flex items-center gap-3 px-4 py-3', r.id === user?.uid && 'bg-brand-50')}>
                  <span className="w-8 text-center text-sm font-bold text-slate-500">{r.pos}º</span>
                  <Avatar name={r.name} avatar={r.avatar} className="size-10" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{r.name}{r.id === user?.uid && <span className="ml-1 text-xs text-brand-600">(você)</span>}</span>
                    <span className="block truncate text-xs text-slate-500">{detail(r)}</span>
                  </span>
                  <span className="text-sm font-semibold whitespace-nowrap text-brand-700">{books(r.score)}</span>
                </div>
              ))}
            </Card>
          )}
        </>
      )}

      {!source.loading && user && (
        <p className="mt-5 text-center text-sm text-slate-500">
          {meHidden ? (
            <>Você escolheu não aparecer no ranking. <Link to="/perfil" className="font-medium text-brand-600 hover:underline">Mudar no perfil</Link></>
          ) : mine ? (
            mine.pos > SHOW ? `Você está em ${mine.pos}º lugar, com ${books(mine.score)}.` : null
          ) : (
            'Devolva um livro lido e entre no ranking!'
          )}
        </p>
      )}
    </div>
  )
}

const MEDAL = ['text-gold-500', 'text-slate-400', 'text-amber-700']

function Podium({ rows, me }: { rows: (RankingEntry & { score: number; pos: number })[]; me?: string }) {
  // Ordem visual: 2º, 1º, 3º
  const order = rows.length === 3 ? [rows[1], rows[0], rows[2]] : rows.length === 2 ? [rows[1], rows[0]] : rows
  return (
    <div className="flex items-end justify-center gap-3 sm:gap-6">
      {order.map((r) => {
        const first = r.pos === 1
        return (
          <div key={r.id} className={cx('flex w-28 flex-col items-center text-center sm:w-36', !first && 'pt-6')}>
            <div className="relative">
              <Avatar
                name={r.name}
                avatar={r.avatar}
                className={cx(first ? 'size-24 text-2xl ring-4 ring-gold-400' : 'size-16 text-lg ring-2 ring-pearl-300', r.id === me && 'ring-brand-500')}
              />
              <Medal className={cx('absolute -right-1 -bottom-1 size-7 rounded-full bg-white p-0.5 shadow', MEDAL[Math.min(r.pos, 3) - 1])} />
            </div>
            <div className="mt-2 w-full truncate font-semibold">{r.name}</div>
            <div className="text-xs text-slate-500">{r.pos}º lugar</div>
            <div className="text-sm font-bold text-brand-700">{books(r.score)}</div>
            <div className="text-[0.7rem] leading-tight text-slate-500">
              {!!r.count && <div>{r.count} da biblioteca</div>}
              {!!r.pdfs && <div>{r.pdfs} em PDF</div>}
            </div>
          </div>
        )
      })}
    </div>
  )
}
