import { Link } from 'react-router'
import { BookX } from 'lucide-react'
import { Empty } from '../components/ui'

export default function NotFound() {
  return (
    <Empty icon={<BookX className="size-8" />} title="Página não encontrada">
      Essa página saiu da prateleira. <Link to="/" className="font-medium text-brand-600 underline">Voltar ao catálogo</Link>
    </Empty>
  )
}
