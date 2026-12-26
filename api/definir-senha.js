import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'

/**
 * A equipe define uma nova senha para um leitor (quem esqueceu a senha procura a biblioteca).
 * Roda no servidor (função da Vercel; no beta local, o Vite chama este mesmo POST,
 * contra o emulador). Credencial em produção: variável FIREBASE_SERVICE_ACCOUNT na Vercel
 * com o JSON da conta de serviço — nunca no repositório.
 *
 * Bibliotecário: só contas de leitor. Administrador: qualquer conta.
 */

function adminApp() {
  const existing = getApps()[0]
  if (existing) return existing
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) return initializeApp({ projectId: process.env.GCLOUD_PROJECT ?? 'demo-bae' })
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT
  if (!raw) throw new HttpError(503, 'Servidor sem a credencial do Firebase (FIREBASE_SERVICE_ACCOUNT). Avise o administrador do sistema.')
  let account
  try {
    account = JSON.parse(raw)
  } catch {
    // Não repassa a mensagem do JSON.parse: ela pode conter um pedaço da chave
    throw new HttpError(503, 'A credencial FIREBASE_SERVICE_ACCOUNT da Vercel não é um JSON válido. Cole de novo o arquivo inteiro da conta de serviço.')
  }
  if (account.project_id && account.project_id !== 'bae-biblioteca') {
    throw new HttpError(503, `A credencial FIREBASE_SERVICE_ACCOUNT é do projeto "${account.project_id}", não do bae-biblioteca.`)
  }
  return initializeApp({ credential: cert(account) })
}

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

/** @returns {Promise<{ status: number, json: unknown }>} */
async function setPassword(authorization, body) {
  try {
    const token = authorization?.match(/^Bearer (.+)$/)?.[1]
    if (!token) throw new HttpError(401, 'Entre novamente na sua conta.')
    const { uid, password } = body ?? {}
    if (typeof uid !== 'string' || !uid) throw new HttpError(400, 'Leitor não informado.')
    if (typeof password !== 'string' || password.length < 6) throw new HttpError(400, 'A senha precisa ter pelo menos 6 caracteres.')
    if (password.length > 128) throw new HttpError(400, 'Senha longa demais.')

    const app = adminApp()
    const auth = getAuth(app)
    const db = getFirestore(app)
    const caller = await auth.verifyIdToken(token).catch(() => {
      throw new HttpError(401, 'Sessão expirada. Entre novamente.')
    })

    const [meSnap, targetSnap] = await Promise.all([db.doc(`members/${caller.uid}`).get(), db.doc(`members/${uid}`).get()])
    const me = meSnap.data()
    if (!me || me.status !== 'ativo' || !['bibliotecario', 'admin'].includes(me.role)) {
      throw new HttpError(403, 'Só a equipe da biblioteca pode definir senhas.')
    }
    const target = targetSnap.data()
    if (!target || target.uid !== uid) throw new HttpError(404, 'Esse cadastro não tem conta no site.')
    if (target.role !== 'leitor' && me.role !== 'admin') {
      throw new HttpError(403, 'Só um administrador pode trocar a senha de alguém da equipe.')
    }

    await auth.updateUser(uid, { password })
    await targetSnap.ref.update({
      passwordSetBy: { id: caller.uid, name: me.name ?? '' },
      passwordSetAt: FieldValue.serverTimestamp(),
    })
    return { status: 200, json: { ok: true } }
  } catch (e) {
    if (e instanceof HttpError) return { status: e.status, json: { error: e.message } }
    console.error('definir-senha', e)
    const code = e?.errorInfo?.code ?? e?.code ?? ''
    const msg = String(e?.errorInfo?.message ?? e?.message ?? '').replace(/-----BEGIN[\s\S]*?-----END[^-]*-----/g, '[chave]').slice(0, 220)
    return { status: 500, json: { error: `Não foi possível trocar a senha (${[code, msg].filter(Boolean).join(' · ') || 'erro desconhecido'}).` } }
  }
}

// Função da Vercel: POST /api/definir-senha  { uid, password }  (Authorization: Bearer <idToken>)
export async function POST(request) {
  const body = await request.json().catch(() => null)
  const r = await setPassword(request.headers.get('authorization'), body)
  return Response.json(r.json, { status: r.status })
}
