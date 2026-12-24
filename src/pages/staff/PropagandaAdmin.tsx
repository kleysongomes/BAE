import { useRef, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { setDoc, Timestamp } from 'firebase/firestore'
import { ImagePlus, Trash2 } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { propagandaRef } from '../../lib/db'
import { useDocument } from '../../lib/hooks'
import { compressImage } from '../../lib/imageData'
import type { Propaganda } from '../../lib/types'
import { Alert, Badge, Button, Card, Field, PageHeader, Spinner } from '../../components/ui'
import { PropagandaCard, hasContent, safeLink } from '../../components/Propaganda'
import { useToast } from '../../components/toast'

const EMPTY: Propaganda = { active: false, image: '', text: '', linkUrl: '', linkLabel: '', reopenMinutes: 30, version: 0 }

export default function PropagandaAdmin() {
  const { isAdmin } = useAuth()
  const doc = useDocument<Propaganda>(isAdmin ? propagandaRef : null, [isAdmin])
  if (!isAdmin) return <Navigate to="/admin" replace />
  if (doc.loading) return <Spinner />
  return <PropagandaForm key={doc.data?.version ?? 0} initial={{ ...EMPTY, ...(doc.data ?? {}) }} />
}

function PropagandaForm({ initial }: { initial: Propaganda }) {
  const [p, setP] = useState<Propaganda>(initial)
  const [busy, setBusy] = useState<'save' | 'off' | 'image' | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const toast = useToast()
  const set = <K extends keyof Propaganda>(k: K, v: Propaganda[K]) => setP((x) => ({ ...x, [k]: v }))

  const pickImage = async (file: File | undefined) => {
    if (!file) return
    setBusy('image')
    try {
      set('image', await compressImage(file))
    } catch (err) {
      toast.fail(err)
    } finally {
      setBusy(null)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const linkProblem = p.linkUrl.trim() && !safeLink(p.linkUrl) ? 'O link precisa começar com https:// (ou http://).' : ''

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!hasContent(p)) return toast.error('Envie uma imagem ou escreva um texto.')
    if (linkProblem) return toast.error(linkProblem)
    setBusy('save')
    try {
      await setDoc(propagandaRef, {
        active: p.active,
        image: p.image,
        text: p.text.trim(),
        linkUrl: p.linkUrl.trim() ? safeLink(p.linkUrl) : '',
        linkLabel: p.linkLabel.trim(),
        reopenMinutes: Math.min(24 * 60, Math.max(1, Math.round(p.reopenMinutes) || 30)),
        // Versão nova: o banner volta a aparecer para quem fechou o anterior
        version: Date.now(),
        updatedAt: Timestamp.now(),
      } satisfies Propaganda)
      toast.success(p.active ? 'Propaganda publicada no site.' : 'Propaganda salva (desligada).')
    } catch (err) {
      toast.fail(err)
    } finally {
      setBusy(null)
    }
  }

  const turnOff = async () => {
    setBusy('off')
    try {
      await setDoc(propagandaRef, { active: false, updatedAt: Timestamp.now() }, { merge: true })
      set('active', false)
      toast.success('Propaganda retirada do site.')
    } catch (err) {
      toast.fail(err)
    } finally {
      setBusy(null)
    }
  }

  return (
    <form onSubmit={save}>
      <PageHeader
        title="Propaganda"
        subtitle="Banner que aparece no rodapé do site público, por cima da página. O leitor pode fechá-lo."
        actions={
          <>
            {initial.active && <Button type="button" variant="outline" loading={busy === 'off'} onClick={turnOff}>Tirar do site</Button>}
            <Button type="submit" loading={busy === 'save'}>{p.active ? 'Salvar e publicar' : 'Salvar'}</Button>
          </>
        }
      />
      <div className="mb-4">
        {initial.active ? <Badge tone="green">No ar agora</Badge> : <Badge tone="slate">Fora do ar</Badge>}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4 p-5">
          <div>
            <span className="label">Imagem</span>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(e.target.files?.[0])} />
            {p.image ? (
              <div className="space-y-2">
                <img src={p.image} alt="" className="max-h-56 w-full rounded-lg bg-pearl-100 object-contain ring-1 ring-pearl-200" />
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="outline" loading={busy === 'image'} icon={<ImagePlus className="size-3.5" />} onClick={() => fileRef.current?.click()}>Trocar imagem</Button>
                  <Button type="button" size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => set('image', '')}>Remover</Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed border-pearl-300 py-8 text-sm text-slate-500 hover:border-brand-300"
              >
                <ImagePlus className="size-8" />
                {busy === 'image' ? 'Preparando a imagem…' : 'Enviar imagem (JPG, PNG ou WebP)'}
              </button>
            )}
            <p className="mt-1 text-xs text-slate-500">Qualquer formato (deitado ou em pé). A imagem é reduzida automaticamente; no site, clicar nela amplia.</p>
          </div>

          <Field label="Texto (opcional, se a imagem já não tiver)">
            <textarea className="input" rows={3} maxLength={400} value={p.text} onChange={(e) => set('text', e.target.value)} placeholder="Ex.: Semana do livro: venha conhecer as novidades!" />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Link (opcional)">
              <input className="input" type="url" value={p.linkUrl} onChange={(e) => set('linkUrl', e.target.value)} placeholder="https://…" />
            </Field>
            <Field label="Texto do botão do link">
              <input className="input" maxLength={40} value={p.linkLabel} onChange={(e) => set('linkLabel', e.target.value)} placeholder="Saiba mais" disabled={!p.linkUrl.trim()} />
            </Field>
          </div>
          {linkProblem && <Alert tone="red">{linkProblem}</Alert>}

          <Field label="Depois de fechado, volta a aparecer após (minutos)" hint="Vale para quem está logado. Sem login, o banner fechado só volta no dia seguinte.">
            <input className="input" type="number" min={1} max={1440} value={p.reopenMinutes} onChange={(e) => set('reopenMinutes', Number(e.target.value))} />
          </Field>

          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={p.active} onChange={(e) => set('active', e.target.checked)} />
            Mostrar no site
          </label>
          <p className="text-xs text-slate-500">Cada vez que você salva, o banner volta a aparecer até para quem já tinha fechado.</p>
        </Card>

        <div>
          <span className="label">Prévia</span>
          <div className="rounded-xl bg-pearl-100 p-4 pt-6">
            {hasContent(p) ? <div className="flex justify-center"><PropagandaCard p={p} onClose={() => {}} /></div> : <p className="py-10 text-center text-sm text-slate-500">Envie uma imagem ou escreva um texto para ver a prévia.</p>}
          </div>
        </div>
      </div>
    </form>
  )
}
