import { Heart } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { displayTitle } from '../lib/format'
import { addToWishlist, removeFromWishlist, useWishlist } from '../lib/wishlist'
import type { Title } from '../lib/types'
import { useToast } from './toast'
import { Button, cx } from './ui'

export function WishlistButton({ title, compact }: { title: Title; compact?: boolean }) {
  const { user } = useAuth()
  const { has } = useWishlist()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const saved = has(title.id)

  const toggle = async () => {
    if (!user) {
      navigate('/entrar', { state: { from: location.pathname + location.search } })
      return
    }
    try {
      if (saved) {
        await removeFromWishlist(user.uid, title.id)
        toast.info('Livro retirado da sua lista de desejos.')
      } else {
        await addToWishlist(user.uid, title.id)
        toast.success('Livro adicionado à sua lista de desejos.')
      }
    } catch (e) {
      toast.fail(e)
    }
  }

  const heart = <Heart className={cx('size-5', saved && 'fill-red-500 text-red-500')} />

  if (compact) {
    const label = `${saved ? 'Tirar da' : 'Adicionar à'} lista de desejos: ${displayTitle(title.title)}`
    return (
      <button
        type="button"
        onClick={() => void toggle()}
        aria-label={label}
        aria-pressed={saved}
        title={saved ? 'Tirar da lista de desejos' : 'Adicionar à lista de desejos'}
        className="absolute top-2 right-2 flex size-10 items-center justify-center rounded-full bg-white/95 text-slate-600 shadow-md ring-1 ring-pearl-200 transition hover:text-red-500 active:scale-95"
      >
        {heart}
      </button>
    )
  }

  return (
    <Button size="lg" variant="outline" icon={heart} onClick={() => void toggle()} aria-pressed={saved}>
      {saved ? 'Na lista de desejos' : 'Adicionar à lista de desejos'}
    </Button>
  )
}
