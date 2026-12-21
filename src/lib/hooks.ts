import { useEffect, useState } from 'react'
import { onSnapshot, type DocumentReference, type Query } from 'firebase/firestore'

interface State<T> {
  data: T
  loading: boolean
  error: Error | null
}

/** Assina uma consulta do Firestore em tempo real. Passe `null` para não assinar. */
export function useQuery<T>(q: Query | null, deps: unknown[] = []): State<T[]> {
  const [state, setState] = useState<State<T[]>>({ data: [], loading: !!q, error: null })
  useEffect(() => {
    if (!q) {
      setState({ data: [], loading: false, error: null })
      return
    }
    setState((s) => ({ ...s, loading: true }))
    return onSnapshot(
      q,
      (snap) => setState({ data: snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T), loading: false, error: null }),
      (error) => {
        console.error(error)
        setState({ data: [], loading: false, error })
      },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return state
}

export function useDocument<T>(ref: DocumentReference | null, deps: unknown[] = []): State<T | null> {
  const [state, setState] = useState<State<T | null>>({ data: null, loading: !!ref, error: null })
  useEffect(() => {
    if (!ref) {
      setState({ data: null, loading: false, error: null })
      return
    }
    return onSnapshot(
      ref,
      (snap) => setState({ data: snap.exists() ? ({ id: snap.id, ...snap.data() } as T) : null, loading: false, error: null }),
      (error) => {
        console.error(error)
        setState({ data: null, loading: false, error })
      },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return state
}

export function useDebounced<T>(value: T, ms = 200): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}
