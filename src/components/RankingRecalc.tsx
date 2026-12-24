import { useState } from 'react'
import { Link } from 'react-router'
import { recalcRanking } from '../lib/db'
import { useStaffData } from '../lib/library'
import { Button, Card } from './ui'
import { useToast } from './toast'

/** Refaz o ranking de leitores a partir de todos os empréstimos devolvidos. */
export function RankingRecalc() {
  const { membersById } = useStaffData()
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  const run = async () => {
    setBusy(true)
    try {
      const n = await recalcRanking(membersById)
      toast.success(`Ranking recalculado: ${n} ${n === 1 ? 'leitor' : 'leitores'} com livros devolvidos.`)
    } catch (err) {
      toast.fail(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-5 lg:col-span-2">
      <div>
        <h2 className="font-semibold">Ranking de leitores</h2>
        <p className="text-sm text-slate-600">
          Cada devolução e cada livro em PDF baixado já contam no <Link to="/ranking" className="text-brand-600 hover:underline">ranking</Link>. Recalcule para
          incluir os empréstimos antigos (importados) ou depois de juntar fichas duplicadas.
        </p>
      </div>
      <Button type="button" variant="outline" loading={busy} onClick={run}>Recalcular ranking</Button>
    </Card>
  )
}
