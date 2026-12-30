import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { Timestamp, collection, deleteDoc, doc, orderBy, query, setDoc } from 'firebase/firestore'
import { useAuth } from '../auth/AuthContext'
import { db } from './firebase'
import { useQuery } from './hooks'
import { useLibrary } from './library'
import type { Title } from './types'

interface WishlistItem {
  id: string
  at: Timestamp
}

interface WishlistValue {
  titles: Title[]
  has: (titleId: string) => boolean
  loading: boolean
}

const wishlistCol = (uid: string) => collection(db, 'members', uid, 'wishlist')

export async function addToWishlist(uid: string, titleId: string) {
  await setDoc(doc(wishlistCol(uid), titleId), { at: Timestamp.now() })
}

export async function removeFromWishlist(uid: string, titleId: string) {
  await deleteDoc(doc(wishlistCol(uid), titleId))
}

const WishlistContext = createContext<WishlistValue | null>(null)

export function WishlistProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { titlesById, loadingCatalog } = useLibrary()
  const items = useQuery<WishlistItem>(user ? query(wishlistCol(user.uid), orderBy('at', 'desc')) : null, [user?.uid])

  const value = useMemo<WishlistValue>(() => {
    const ids = new Set(items.data.map((i) => i.id))
    return {
      titles: items.data.map((i) => titlesById.get(i.id)).filter((t) => t !== undefined),
      has: (titleId) => ids.has(titleId),
      loading: items.loading || loadingCatalog,
    }
  }, [items.data, items.loading, titlesById, loadingCatalog])

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>
}

export function useWishlist() {
  const ctx = useContext(WishlistContext)
  if (!ctx) throw new Error('useWishlist fora do WishlistProvider')
  return ctx
}
