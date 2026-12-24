import { useState } from 'react'
import { giveAvatarsToAll } from '../lib/db'
import { useStaffData } from '../lib/library'
import { Avatar, Button, Card } from './ui'
import { useToast } from './toast'

/** Dá uma foto de perfil aleatória a todos os cadastros que ainda não têm. */
export function AvatarsForAll() {
  const { members, loading } = useStaffData()
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const missing = members.filter((m) => !m.avatar)

  const run = async () => {
    setBusy(true)
    try {
      const n = await giveAvatarsToAll(members)
      toast.success(n ? `${n} ${n === 1 ? 'pessoa ganhou' : 'pessoas ganharam'} uma foto de perfil.` : 'Todos já têm foto.')
    } catch (err) {
      toast.fail(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-5 lg:col-span-2">
      <div className="flex items-center gap-3">
        <div className="flex -space-x-2">
          {['lorelei:BAE1', 'avataaars:BAE2', 'big-smile:BAE3'].map((a) => <Avatar key={a} name="" avatar={a} className="size-9 ring-2 ring-white" />)}
        </div>
        <div>
          <h2 className="font-semibold">Fotos de perfil</h2>
          <p className="text-sm text-slate-600">
            Cada cadastro novo já ganha uma foto aleatória.{' '}
            {loading ? '' : missing.length ? `${missing.length} ${missing.length === 1 ? 'cadastro antigo ainda está' : 'cadastros antigos ainda estão'} sem foto.` : 'Todos os cadastros já têm foto.'}
            {' '}Cada pessoa pode trocar a sua em “Meu perfil”.
          </p>
        </div>
      </div>
      <Button type="button" variant="outline" loading={busy} disabled={loading || !missing.length} onClick={run}>
        Dar foto a quem não tem
      </Button>
    </Card>
  )
}
