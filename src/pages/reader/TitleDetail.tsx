import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft, BookPlus, ExternalLink, MapPin, Pencil } from 'lucide-react'
import { query, where } from 'firebase/firestore'
import { useAuth } from '../../auth/AuthContext'
import { useLibrary } from '../../lib/library'
import { useQuery } from '../../lib/hooks'
import { col, requestLoan } from '../../lib/db'
import { displayTitle, loanPendency } from '../../lib/format'
import type { Copy, Loan } from '../../lib/types'
import { AcervoBadge, Alert, Badge, BookCover, Button, Card, CodeTag, CopyStatusBadge, Empty, Field, Modal, Spinner } from '../../components/ui'
import { useToast } from '../../components/toast'
import { OpeningHours } from '../../components/schedule'
import { WishlistButton } from '../../components/WishlistButton'

export default function TitleDetail() {
  const { id = '' } = useParams()
  const { titlesById, shelvesById, categoryName, settings, loadingCatalog } = useLibrary()
  const { user, member, isStaff } = useAuth()
  const copies = useQuery<Copy>(query(col.copies, where('titleId', '==', id)), [id])
  const loans = useQuery<Loan>(user ? query(col.loans, where('memberId', '==', user.uid)) : null, [user?.uid])
  const pendency = loanPendency(loans.data)
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const navigate = useNavigate()

  const title = titlesById.get(id)
  if (loadingCatalog) return <Spinner />
  if (!title) return <Empty title="Livro não encontrado"><Link to="/" className="text-brand-600 underline">Voltar ao catálogo</Link></Empty>

  const visible = copies.data.filter((c) => c.status !== 'baixado')
  const shelvesWithBook = [...new Set(visible.map((c) => c.shelfId).filter(Boolean) as string[])].map((s) => shelvesById.get(s)).filter(Boolean)

  const submit = async () => {
    if (!member) return
    setBusy(true)
    try {
      await requestLoan(member, title, settings, note)
      toast.success('Pedido enviado! Você será avisado quando o livro estiver separado.')
      setOpen(false)
      navigate('/minha-conta')
    } catch (e) {
      toast.fail(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <button onClick={() => navigate(-1)} className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand-600">
        <ArrowLeft className="size-4" /> Voltar
      </button>
      <div className="grid gap-8 md:grid-cols-[220px_1fr]">
        <BookCover title={title.title} author={title.author} url={title.coverUrl} className="mx-auto w-44 md:w-full" />
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {title.category && <Badge tone="gold">{categoryName(title.category)}</Badge>}
            {title.available > 0 ? <Badge tone="green">{title.available} de {title.total} disponíveis</Badge> : <Badge>Todos emprestados</Badge>}
          </div>
          <h1 className="mt-2 font-serif text-4xl font-semibold">{displayTitle(title.title)}</h1>
          {title.subtitle && <p className="text-lg text-slate-600">{title.subtitle}</p>}
          {title.author && <p className="mt-1 text-slate-600">por <strong>{title.author}</strong></p>}
          <div className="mt-2 flex flex-wrap gap-x-4 text-sm text-slate-500">
            {title.publisher && <span>{title.publisher}</span>}
            {title.year && <span>{title.year}</span>}
            {title.edition && <span>{title.edition}</span>}
            {title.pages ? <span>{title.pages} páginas</span> : null}
            {title.isbn && <span>ISBN {title.isbn}</span>}
          </div>

          {shelvesWithBook.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
              <MapPin className="size-4 text-gold-500" />
              <span className="text-slate-600">Onde encontrar:</span>
              {shelvesWithBook.map((s) => (
                <span key={s!.id} className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 font-medium ring-1 ring-pearl-200">
                  <span className="size-2.5 rounded-full" style={{ background: s!.color }} />
                  {s!.code} · {s!.name}
                </span>
              ))}
            </div>
          )}

          {title.synopsis ? (
            <p className="mt-5 max-w-2xl leading-relaxed whitespace-pre-line text-slate-700">{title.synopsis}</p>
          ) : (
            <p className="mt-5 max-w-2xl text-sm text-slate-500">
              Ainda não temos a sinopse deste livro. Use <strong>Saber mais no Google</strong> para conhecer o livro.
            </p>
          )}

          <div className="mt-6 flex flex-wrap gap-2">
            {member ? (
              <Button size="lg" variant="gold" icon={<BookPlus className="size-5" />} onClick={() => setOpen(true)} disabled={member.status !== 'ativo' || !!pendency}>
                {title.available > 0 ? 'Solicitar empréstimo' : 'Entrar na fila (solicitar)'}
              </Button>
            ) : user ? null : (
              <Link to="/entrar" state={{ from: `/livro/${id}` }}>
                <Button size="lg" variant="gold" icon={<BookPlus className="size-5" />}>Entre para solicitar</Button>
              </Link>
            )}
            <WishlistButton title={title} />
            <a href={googleUrl(title.title, title.author)} target="_blank" rel="noopener noreferrer">
              <Button size="lg" variant="outline" icon={<ExternalLink className="size-4" />}>Saber mais no Google</Button>
            </a>
            {isStaff && (
              <Link to={`/admin/acervo/${id}`}>
                <Button size="lg" variant="outline" icon={<Pencil className="size-4" />}>Gerenciar no acervo</Button>
              </Link>
            )}
          </div>

          {pendency && (
            <div className="mt-4 max-w-2xl">
              <Alert tone="red">
                Você tem {pendency}. Regularize na biblioteca para pedir outro livro.{' '}
                <Link to="/minha-conta" className="font-semibold underline">Ver meus livros</Link>
              </Alert>
            </div>
          )}

          <Card className="mt-8 overflow-hidden">
            <div className="border-b border-pearl-200 px-4 py-3 font-semibold text-brand-800">Exemplares</div>
            {copies.loading ? (
              <Spinner />
            ) : (
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr><th>Código</th><th>Acervo</th><th>Prateleira</th><th>Situação</th></tr>
                  </thead>
                  <tbody>
                    {visible.map((c) => {
                      const s = c.shelfId ? shelvesById.get(c.shelfId) : null
                      return (
                        <tr key={c.id}>
                          <td><CodeTag code={c.code || c.legacyCode} legacy={!c.code} /></td>
                          <td><AcervoBadge acervo={c.acervo} /></td>
                          <td className="text-slate-600">{s ? `${s.code} · ${s.name}` : '—'}</td>
                          <td><CopyStatusBadge status={c.status} /></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Solicitar empréstimo"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={submit} loading={busy}>Confirmar pedido</Button>
          </>
        }
      >
        <p className="text-slate-700">
          Você está pedindo <strong>{displayTitle(title.title)}</strong>.
        </p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>A equipe da biblioteca vai aprovar e separar o livro para você.</li>
          <li>Depois de separado, você retira no <strong>próximo fim de semana de atendimento</strong>.</li>
          <li>A devolução é em cerca de <strong>{settings.loanDays} dias</strong>, sempre num dia de atendimento.</li>
          <li>Atraso gera multa de <strong>R$ {settings.finePerDay.toFixed(2).replace('.', ',')}</strong> por dia.</li>
        </ul>
        <div className="mt-3 rounded-lg border border-pearl-200 bg-pearl-50 px-3 py-2.5">
          <div className="mb-1.5 text-xs font-semibold tracking-wide text-brand-700 uppercase">Horário de atendimento</div>
          <OpeningHours />
        </div>
        {title.available === 0 && <div className="mt-3"><Alert tone="gold">No momento todos os exemplares estão emprestados. Seu pedido fica registrado e será atendido quando um exemplar voltar.</Alert></div>}
        <Field label="Observação (opcional)" className="mt-4">
          <textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: posso retirar no sábado após o culto" />
        </Field>
      </Modal>
    </div>
  )
}

/** Pesquisa normal do Google com o nome do livro e o autor (abre em outra aba; não usa a cota da API). */
function googleUrl(title: string, author: string): string {
  const q = [displayTitle(title), author].filter(Boolean).join(' ')
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`
}
