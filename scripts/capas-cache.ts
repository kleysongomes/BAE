import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { CoverSource } from '../src/lib/coverSearch'

/** Resultado da busca de capa de um título (achou ou não), guardado em scripts/data/capas.json. */
export interface CoverCacheEntry {
  title: string
  author: string
  /** Caminho servido pelo site (/capas/...), ou null se não achou / foi descartada */
  url: string | null
  /** Onde a imagem foi encontrada */
  sourceUrl?: string
  /** Marcada à mão como capa errada: não é aplicada nem buscada de novo */
  rejected?: boolean
  source?: CoverSource
  matched?: string
  checkedAt: string
}

export const CACHE_FILE = join(dirname(fileURLToPath(import.meta.url)), 'data', 'capas.json')

export function loadCoverCache(): Record<string, CoverCacheEntry> {
  return existsSync(CACHE_FILE) ? JSON.parse(readFileSync(CACHE_FILE, 'utf8')) : {}
}

export function saveCoverCache(cache: Record<string, CoverCacheEntry>) {
  mkdirSync(dirname(CACHE_FILE), { recursive: true })
  const sorted = Object.fromEntries(Object.entries(cache).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(CACHE_FILE, JSON.stringify(sorted, null, 2) + '\n')
}
