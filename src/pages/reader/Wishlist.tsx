import { Link } from 'react-router'
import { Heart } from 'lucide-react'
import { TitleCard } from '../../components/TitleCard'
import { Card, Empty, PageHeader, Spinner } from '../../components/ui'
import { useWishlist } from '../../lib/wishlist'

export default function Wishlist() {
  const { titles, loading } = useWishlist()

  if (loading) return <Spinner />

  return (
    <div>
      <PageHeader title="Lista de desejos" subtitle="Os livros que você quer pegar depois. Estar na lista não reserva o exemplar." />
      {titles.length === 0 ? (
        <Card>
          <Empty icon={<Heart className="size-8" />} title="Sua lista de desejos está vazia">
            Toque no coração de um livro do <Link to="/" className="font-medium text-brand-600 underline">catálogo</Link> para guardá-lo aqui.
          </Empty>
        </Card>
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {titles.map((t) => <TitleCard key={t.id} title={t} />)}
        </div>
      )}
    </div>
  )
}
