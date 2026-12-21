import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { CheckCheck, Printer, Tags } from 'lucide-react'
import { useLibrary, useStaffData } from '../../lib/library'
import { markLabelsPrinted } from '../../lib/db'
import { primaryCode } from '../../lib/codes'
import { displayTitle } from '../../lib/format'
import type { Copy } from '../../lib/types'
import { BarcodeSvg } from '../../components/Barcode'
import { Button, Card, Empty, Field, PageHeader, PrintPortal, Tabs, cx } from '../../components/ui'
import { useToast } from '../../components/toast'

type Source = 'pendentes' | 'selecao' | 'antigo'

/**
 * Formatos de etiqueta adesiva A4 (medidas em mm).
 * Os modelos seguem as folhas mais comuns no Brasil; ajuste em "Margens" se a impressora deslocar.
 */
const FORMATS = {
  a4_3x8: { name: 'A4 · 3 colunas × 8 linhas (63,5 × 33,9 mm) — ex.: Pimaco A4251', cols: 3, rows: 8, w: 63.5, h: 33.9, gapX: 2.5, gapY: 0, top: 13.1, left: 7.2 },
  a4_3x7: { name: 'A4 · 3 colunas × 7 linhas (63,5 × 38,1 mm) — ex.: Pimaco A4256', cols: 3, rows: 7, w: 63.5, h: 38.1, gapX: 2.5, gapY: 0, top: 15.1, left: 7.2 },
  a4_2x7: { name: 'A4 · 2 colunas × 7 linhas (99,1 × 38,1 mm) — ex.: Pimaco A4262', cols: 2, rows: 7, w: 99.1, h: 38.1, gapX: 2.5, gapY: 0, top: 15.1, left: 4.7 },
} as const
type FormatKey = keyof typeof FORMATS

export default function Labels() {
  const [params] = useSearchParams()
  const idsParam = params.get('ids')
  const { copies } = useStaffData()
  const { titlesById, shelvesById, categoryName } = useLibrary()
  const toast = useToast()
  const [source, setSource] = useState<Source>(idsParam ? 'selecao' : 'pendentes')
  const [format, setFormat] = useState<FormatKey>('a4_3x8')
  const [skip, setSkip] = useState(0)
  const [showShelf, setShowShelf] = useState(true)
  const [showLogo, setShowLogo] = useState(true)
  const [printed, setPrinted] = useState(false)

  const list = useMemo<Copy[]>(() => {
    const ids = new Set((idsParam ?? '').split(',').filter(Boolean))
    let l: Copy[]
    if (source === 'selecao') l = copies.filter((c) => ids.has(c.id))
    else if (source === 'antigo') l = copies.filter((c) => c.acervo === 'antigo' && !c.code && c.legacyCode && c.status !== 'baixado')
    else l = copies.filter((c) => c.code && !c.labelPrinted && c.status !== 'baixado')
    return l.filter((c) => primaryCode(c)).sort((a, b) => primaryCode(a).localeCompare(primaryCode(b), 'pt-BR', { numeric: true }))
  }, [copies, source, idsParam])

  const f = FORMATS[format]
  const perPage = f.cols * f.rows
  const cells: (Copy | null)[] = [...Array(Math.min(skip, perPage - 1)).fill(null), ...list]
  const pages: (Copy | null)[][] = []
  for (let i = 0; i < cells.length; i += perPage) pages.push(cells.slice(i, i + perPage))

  const print = () => {
    window.print()
    setPrinted(true)
  }

  const confirmPrinted = async () => {
    const ids = list.filter((c) => c.code && !c.labelPrinted).map((c) => c.id)
    if (ids.length) await markLabelsPrinted(ids)
    toast.success('Etiquetas marcadas como impressas.')
    setPrinted(false)
  }

  const label = (c: Copy) => {
    const t = titlesById.get(c.titleId)
    const shelf = c.shelfId ? shelvesById.get(c.shelfId) : null
    const code = primaryCode(c)
    const compact = f.w < 80
    return (
      <div className="flex h-full w-full flex-col justify-between overflow-hidden px-[2.5mm] py-[1.8mm] text-black">
        <div className="flex items-start justify-between gap-[1.5mm]">
          <div className="min-w-0 flex-1">
            <div className={cx('leading-[1.1] font-bold', compact ? 'text-[7.5pt]' : 'text-[9pt]')} style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
              {displayTitle(c.titleName)}
            </div>
            <div className={cx('mt-[0.5mm] truncate', compact ? 'text-[6pt]' : 'text-[7pt]')}>
              {t?.category ? `${t.category} · ${categoryName(t.category)}` : 'Sem categoria'}
              {showShelf && shelf ? ` · Prat. ${shelf.code}` : ''}
            </div>
          </div>
          {showLogo && <img src="/logo-simbolo.png" alt="" className={compact ? 'h-[5mm]' : 'h-[7mm]'} />}
        </div>
        <div className="flex flex-col items-center">
          <BarcodeSvg value={code} height={compact ? 26 : 30} width={compact ? 1.25 : 1.6} fontSize={compact ? 10 : 12} className="max-w-full" />
        </div>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Etiquetas"
        subtitle="Etiquetas adesivas com título, categoria e código de barras (CODE128) para os livros."
        actions={
          <>
            {printed && <Button variant="success" icon={<CheckCheck className="size-4" />} onClick={confirmPrinted}>Saíram certas? Marcar como impressas</Button>}
            <Button variant="gold" icon={<Printer className="size-4" />} onClick={print} disabled={!list.length}>Imprimir {list.length} etiqueta(s)</Button>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <Card className="h-fit space-y-4 p-5">
          <div>
            <span className="label">Quais livros</span>
            <Tabs<Source>
              value={source}
              onChange={setSource}
              items={[
                { value: 'pendentes', label: 'Pendentes' },
                ...(idsParam ? [{ value: 'selecao' as Source, label: 'Seleção' }] : []),
                { value: 'antigo', label: 'Acervo antigo' },
              ]}
            />
          </div>
          <p className="text-xs text-slate-500">
            {source === 'pendentes' && 'Exemplares do acervo novo cuja etiqueta ainda não foi impressa.'}
            {source === 'selecao' && 'Exemplares escolhidos no acervo ou na prateleira.'}
            {source === 'antigo' && 'Etiquetas com código de barras do código legado, para padronizar os livros antigos sem trocar a numeração.'}
          </p>
          <Field label="Folha de etiquetas">
            <select className="input" value={format} onChange={(e) => setFormat(e.target.value as FormatKey)}>
              {Object.entries(FORMATS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}
            </select>
          </Field>
          <Field label="Pular etiquetas já usadas" hint="Para reaproveitar uma folha que já tem etiquetas faltando no início.">
            <input className="input" type="number" min={0} max={perPage - 1} value={skip} onChange={(e) => setSkip(Math.max(0, Number(e.target.value)))} />
          </Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-brand-500" checked={showShelf} onChange={(e) => setShowShelf(e.target.checked)} /> Mostrar prateleira</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-brand-500" checked={showLogo} onChange={(e) => setShowLogo(e.target.checked)} /> Mostrar símbolo da BAE</label>
          <p className="rounded-lg bg-pearl-100 p-3 text-xs text-slate-600">
            Na janela de impressão, escolha <strong>tamanho A4</strong>, <strong>escala 100%</strong> (ou “tamanho real”) e <strong>margens: nenhuma</strong>. Faça um teste em papel comum primeiro.
          </p>
        </Card>

        <div>
          {list.length === 0 ? (
            <Card><Empty icon={<Tags className="size-8" />} title="Nenhuma etiqueta para imprimir">Cadastre exemplares do acervo novo ou selecione livros no acervo.</Empty></Card>
          ) : (
            <div className="space-y-6 overflow-x-auto">
              {pages.map((page, pi) => (
                <div key={pi} className="mx-auto" style={{ width: '210mm', zoom: 0.72 }}>
                  <Sheet page={page} f={f} label={label} preview />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <PrintPortal>
        <style>{'@page { size: A4; margin: 0; }'}</style>
        {pages.map((page, pi) => <Sheet key={pi} page={page} f={f} label={label} />)}
      </PrintPortal>
    </div>
  )
}

function Sheet({ page, f, label, preview }: {
  page: (Copy | null)[]
  f: (typeof FORMATS)[FormatKey]
  label: (c: Copy) => React.ReactNode
  preview?: boolean
}) {
  return (
    <div
      className={cx('relative bg-white', preview && 'shadow-lg ring-1 ring-pearl-200')}
      style={{ width: '210mm', height: '297mm', paddingTop: `${f.top}mm`, paddingLeft: `${f.left}mm`, breakAfter: 'page', overflow: 'hidden' }}
    >
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${f.cols}, ${f.w}mm)`, gridAutoRows: `${f.h}mm`, columnGap: `${f.gapX}mm`, rowGap: `${f.gapY}mm` }}>
        {page.map((c, i) => (
          <div key={i} className={cx(preview && 'outline outline-1 outline-dashed outline-pearl-300')}>
            {c && label(c)}
          </div>
        ))}
      </div>
    </div>
  )
}
