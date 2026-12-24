import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { ArrowLeft, BookOpen, Download, ExternalLink, FileText, Flag, X } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { archiveDetails, bookKey, googleReaderUrl, isAllowed, languageName, type ArchiveDetails, type FreeBook } from '../../lib/freeBooks'
import { markImproper, recordDownload, unblockBook, useBlockedBooks } from '../../lib/pdfLibrary'
import { Alert, Badge, Button, Card, Empty, Modal, Spinner } from '../../components/ui'
import { useToast } from '../../components/toast'
import { FreeCover } from './FreeBooks'

interface View {
  book: FreeBook
  pdfUrl: string | null
  pdfSize: number | null
  readerUrl: string | null
}

const mb = (bytes: number) => (bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`)

/** Página de um livro em PDF: dados, sinopse, leitura aqui mesmo e download. */
export default function FreeBookDetail({ google }: { google?: boolean }) {
  const { id = '' } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const fromList = (location.state as { book?: FreeBook } | null)?.book
  const [view, setView] = useState<View | null>(() => (google && fromList ? fromGoogle(fromList) : null))
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const readerRef = useRef<HTMLDivElement>(null)
  const { user, member, isStaff } = useAuth()
  const blocked = useBlockedBooks()
  const [confirmImproper, setConfirmImproper] = useState(false)
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  useEffect(() => {
    if (google) return
    const ctrl = new AbortController()
    archiveDetails(id, ctrl.signal)
      .then((d: ArchiveDetails | null) => (d ? setView(d) : setError('Livro não encontrado.')))
      .catch((e) => !ctrl.signal.aborted && setError(e instanceof Error ? e.message : 'Erro ao abrir o livro.'))
    return () => ctrl.abort()
  }, [id, google])

  useEffect(() => {
    if (reading) readerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [reading])

  const back = () => (location.key !== 'default' ? navigate(-1) : navigate('/livros-pdf'))
  const backButton = (
    <button onClick={back} className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline">
      <ArrowLeft className="size-4" /> Voltar para os livros em PDF
    </button>
  )

  // Google sem os dados da lista (link aberto direto): busca de novo gastaria a cota
  if (google && !view) {
    return (
      <div>
        {backButton}
        <Empty icon={<FileText className="size-10" />} title="Abra este livro pela lista">
          <Link to="/livros-pdf" className="text-brand-600 hover:underline">Buscar livros em PDF</Link>
        </Empty>
      </div>
    )
  }
  if (error) return <div>{backButton}<Alert tone="red">{error}</Alert></div>
  if (!view) return <div>{backButton}<Spinner label="Abrindo o livro…" /></div>

  const { book, pdfUrl, pdfSize, readerUrl } = view
  if (!isAllowed(book)) return <div>{backButton}<Alert tone="gold">Este livro não está disponível na biblioteca.</Alert></div>
  const blockedEntry = blocked.data.find((b) => b.id === bookKey(book))
  if (blockedEntry) {
    const release = async () => {
      setBusy(true)
      try {
        await unblockBook(blockedEntry.id)
        toast.success('Livro liberado: ele volta a aparecer para todos.')
      } catch (e) {
        toast.fail(e)
      } finally {
        setBusy(false)
      }
    }
    return (
      <div>
        {backButton}
        <Alert tone="gold">
          Este livro foi marcado como impróprio e não é mais exibido.
          {isStaff && <> Marcado por {blockedEntry.byName}.</>}
        </Alert>
        {isStaff && <Button className="mt-4" variant="outline" loading={busy} onClick={release}>Liberar este livro</Button>}
      </div>
    )
  }

  // Baixou: guarda em "Meus livros" (sem esperar; não atrapalha o download)
  const onDownload = () => {
    if (user) void recordDownload(user.uid, book, pdfUrl, { name: member?.name ?? '', avatar: member?.avatar }).catch((e) => console.warn('Download não registrado', e))
  }
  const doMarkImproper = async () => {
    if (!user || !member) return
    setBusy(true)
    try {
      await markImproper(book, { id: user.uid, name: member.name })
      toast.success('Obrigado! O livro foi marcado como impróprio e não aparece mais.')
      setConfirmImproper(false)
      back()
    } catch (e) {
      toast.fail(e)
    } finally {
      setBusy(false)
    }
  }

  const facts = [
    ['Autor', book.author],
    ['Ano', book.year],
    ['Editora', book.publisher],
    ['Idioma', languageName(book.language)],
    ['Páginas', book.pages ? String(book.pages) : ''],
    ['Arquivo', pdfUrl ? `PDF${pdfSize ? ` · ${mb(pdfSize)}` : ''}` : book.epubUrl ? 'EPUB' : ''],
  ].filter(([, v]) => v)
  const downloadUrl = pdfUrl ?? book.epubUrl ?? null

  return (
    <div>
      {backButton}
      <div className="grid gap-6 md:grid-cols-[14rem_1fr]">
        <div className="mx-auto w-40 md:w-full">
          <FreeCover book={book} />
        </div>
        <div className="min-w-0">
          <Badge tone="red" className="mb-2">{pdfUrl ? 'Livro em PDF' : 'Livro digital (EPUB)'}</Badge>
          <h1 className="font-serif text-2xl font-bold text-brand-800 md:text-3xl">{book.title}</h1>
          {book.author && <p className="mt-1 text-slate-600">{book.author}</p>}

          <div className="mt-5 flex flex-wrap gap-2">
            {readerUrl && (
              <Button size="lg" icon={reading ? <X className="size-4" /> : <BookOpen className="size-4" />} onClick={() => setReading(!reading)}>
                {reading ? 'Fechar leitura' : 'Ler aqui'}
              </Button>
            )}
            {downloadUrl && (
              <a href={downloadUrl} target="_blank" rel="noopener noreferrer" download onClick={onDownload}>
                <Button size="lg" variant={readerUrl ? 'outline' : 'primary'} icon={<Download className="size-4" />}>
                  Baixar {pdfUrl ? 'PDF' : 'EPUB'}{pdfSize ? ` (${mb(pdfSize)})` : ''}
                </Button>
              </a>
            )}
          </div>

          {downloadUrl && (
            <p className="mt-2 text-xs text-slate-500">
              {user ? 'Os livros que você baixa ficam guardados em “Meus livros”.' : <><Link to="/entrar" state={{ from: location.pathname }} className="text-brand-600 hover:underline">Entre na sua conta</Link> para guardar os livros baixados em “Meus livros”.</>}
            </p>
          )}

          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs font-medium tracking-wide text-slate-500 uppercase">{k}</dt>
                <dd className="text-sm text-slate-800">{v}</dd>
              </div>
            ))}
          </dl>

          {!!book.subjects?.length && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {book.subjects.slice(0, 8).map((s) => <Badge key={s}>{s}</Badge>)}
            </div>
          )}

          {book.description && book.description.toLowerCase() !== book.title.toLowerCase() && (
            <Card className="mt-6 p-5">
              <h2 className="mb-2 font-semibold">Sobre o livro</h2>
              <p className="text-sm leading-relaxed whitespace-pre-line text-slate-700">{book.description}</p>
            </Card>
          )}
        </div>
      </div>

      {reading && readerUrl && (
        <div ref={readerRef} className="mt-8 scroll-mt-20">
          <div className="overflow-hidden rounded-xl bg-slate-900 shadow-lg ring-1 ring-pearl-200">
            <iframe
              src={readerUrl}
              title={`Leitura de ${book.title}`}
              className="block h-[80vh] w-full"
              allow="fullscreen"
              allowFullScreen
              referrerPolicy="no-referrer"
            />
          </div>
          <p className="mt-2 text-xs text-slate-500">Toque no livro para virar as páginas. Use o botão de tela cheia do leitor para ler melhor no celular.</p>
        </div>
      )}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-pearl-200 pt-4">
        <p className="text-xs text-slate-500">Achou este livro impróprio para a biblioteca?</p>
        {user ? (
          <Button size="sm" variant="ghost" icon={<Flag className="size-3.5" />} onClick={() => setConfirmImproper(true)}>Marcar como impróprio</Button>
        ) : (
          <Link to="/entrar" state={{ from: location.pathname }} className="text-xs font-medium text-brand-600 hover:underline">Entre para marcar como impróprio</Link>
        )}
      </div>

      <Modal
        open={confirmImproper}
        onClose={() => setConfirmImproper(false)}
        title="Marcar como impróprio"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmImproper(false)}>Cancelar</Button>
            <Button variant="danger" loading={busy} onClick={doMarkImproper}>Marcar e esconder</Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          “{book.title}” deixa de aparecer na página de livros em PDF para todos os leitores. A equipe da biblioteca vê quem marcou e pode liberar o livro de novo.
        </p>
      </Modal>

      <p className="mt-4 text-xs text-slate-500">
        Arquivo hospedado no {book.source === 'google' ? 'Google Livros' : 'Internet Archive'}.{' '}
        <a href={book.pageUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline">
          Ver na origem <ExternalLink className="size-3" />
        </a>
      </p>
    </div>
  )
}

function fromGoogle(book: FreeBook): View {
  return { book, pdfUrl: book.pdfUrl ?? null, pdfSize: null, readerUrl: googleReaderUrl(book.id) }
}
