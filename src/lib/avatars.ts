/**
 * Fotos de perfil geradas pelo DiceBear (https://www.dicebear.com), pela API HTTP gratuita.
 * No perfil fica gravado só "estilo:semente" (ex.: "lorelei:Kq3xP"); a imagem é sempre a mesma
 * para o mesmo par, então não há nada para guardar nem baixar.
 */

const API = 'https://api.dicebear.com/9.x'

export interface AvatarStyle {
  id: string
  label: string
}

/** Estilos oferecidos (licenças em https://www.dicebear.com/licenses/). */
export const AVATAR_STYLES: AvatarStyle[] = [
  { id: 'lorelei', label: 'Retrato' },
  { id: 'notionists', label: 'Desenho' },
  { id: 'adventurer', label: 'Aventura' },
  { id: 'avataaars', label: 'Cartoon' },
  { id: 'big-smile', label: 'Sorriso' },
  { id: 'micah', label: 'Ilustrado' },
  { id: 'open-peeps', label: 'Traços' },
  { id: 'personas', label: 'Pessoas' },
  { id: 'fun-emoji', label: 'Emoji' },
  { id: 'thumbs', label: 'Joinha' },
  { id: 'bottts', label: 'Robôs' },
  { id: 'pixel-art', label: 'Pixel' },
]

const STYLE_IDS = new Set(AVATAR_STYLES.map((s) => s.id))
const PATTERN = /^([a-z-]{2,20}):([A-Za-z0-9_-]{1,40})$/

export function avatarId(style: string, seed: string): string {
  return `${style}:${seed}`
}

/** Endereço da imagem (vazio se não escolheu ou se o valor gravado não é reconhecido). */
export function avatarUrl(id?: string | null): string {
  const m = id ? PATTERN.exec(id) : null
  if (!m || !STYLE_IDS.has(m[1])) return ''
  return `${API}/${m[1]}/svg?seed=${encodeURIComponent(m[2])}&radius=50&backgroundType=solid&backgroundColor=eef4fa,f9eccb,d1fae5,fde2e4,e0e7ff`
}

export function avatarStyleOf(id?: string | null): string | null {
  const m = id ? PATTERN.exec(id) : null
  return m && STYLE_IDS.has(m[1]) ? m[1] : null
}

/** Sementes aleatórias para mostrar opções novas. */
export function randomSeeds(n: number): string[] {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  return Array.from({ length: n }, () => Array.from({ length: 8 }, () => chars[Math.floor(Math.random() * chars.length)]).join(''))
}

/** Estilos usados na foto automática (os de pessoas; robôs e pixel ficam só para quem escolher). */
const DEFAULT_STYLES = ['lorelei', 'notionists', 'adventurer', 'avataaars', 'big-smile', 'micah', 'personas', 'open-peeps']

/** Foto aleatória dada a cada perfil novo (e a quem ainda não tinha). */
export function randomAvatar(): string {
  return avatarId(DEFAULT_STYLES[Math.floor(Math.random() * DEFAULT_STYLES.length)], randomSeeds(1)[0])
}
