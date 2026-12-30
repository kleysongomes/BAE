import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'

/**
 * Exclusão de cadastros pelo administrador (função da Vercel; no beta local, o Vite chama este
 * mesmo POST, contra o emulador). Credencial em produção: FIREBASE_SERVICE_ACCOUNT, a mesma de
 * /api/definir-senha.
 *
 * POST { memberId }  exclui o cadastro e, se houver, a conta de login (Firebase Authentication),
 *                    o registro no ranking, os PDFs baixados e o apontamento de login por e-mail.
 *                    O histórico de empréstimos fica (cada empréstimo guarda o nome do leitor).
 *                    Recusa se houver livro emprestado, pedido em aberto ou multa pendente.
 * POST { phone }     "liberar telefone": apaga a conta de login que ficou SEM cadastro (ex.: o
 *                    cadastro foi apagado direto no banco), para a pessoa poder se cadastrar de novo.
 */

const PHONE_LOGIN_DOMAIN = 'telefone.bae'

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

/** Motivo do erro para mostrar à equipe (código e mensagem do Firebase; nunca a credencial). */
function describe(e) {
  const code = e?.errorInfo?.code ?? e?.code ?? ''
  const msg = String(e?.errorInfo?.message ?? e?.message ?? e ?? '').replace(/-----BEGIN[\s\S]*?-----END[^-]*-----/g, '[chave]').slice(0, 220)
  if (/insufficient-permission|PERMISSION_DENIED|7 PERMISSION_DENIED/i.test(`${code} ${msg}`)) {
    return `a conta de serviço da Vercel não tem permissão (${code || 'PERMISSION_DENIED'}). Ela precisa ser a "firebase-adminsdk" do projeto bae-biblioteca.`
  }
  return [code, msg].filter(Boolean).join(' · ') || 'erro desconhecido'
}

/** Mesmas regras do site (src/lib/format.ts): só dígitos, sem +55, celular com ou sem o 9. */
function phoneEmails(raw) {
  let d = String(raw ?? '').replace(/\D/g, '')
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2)
  if (d.length !== 10 && d.length !== 11) return []
  const out = [d]
  if (d.length === 11 && d[2] === '9') out.push(d.slice(0, 2) + d.slice(3))
  if (d.length === 10 && /[6-9]/.test(d[2])) out.push(d.slice(0, 2) + '9' + d.slice(2))
  return out.map((x) => `${x}@${PHONE_LOGIN_DOMAIN}`)
}

/** Apaga o que fica pendurado numa conta: ranking, PDFs baixados e apontamentos de login. */
async function cleanupAccount(db, id, uid) {
  const batch = db.batch()
  batch.delete(db.doc(`ranking/${id}`))
  if (uid && uid !== id) batch.delete(db.doc(`ranking/${uid}`))
  const [downloads, wishlist, aliases] = await Promise.all([
    db.collection(`members/${id}/downloads`).get(),
    db.collection(`members/${id}/wishlist`).get(),
    uid ? db.collection('loginAliases').where('uid', '==', uid).get() : Promise.resolve({ docs: [] }),
  ])
  downloads.docs.forEach((d) => batch.delete(d.ref))
  wishlist.docs.forEach((d) => batch.delete(d.ref))
  aliases.docs.forEach((d) => batch.delete(d.ref))
  await batch.commit()
}

async function deleteAuthUser(auth, uid) {
  try {
    await auth.deleteUser(uid)
    return true
  } catch (e) {
    if (e?.code === 'auth/user-not-found') return false
    throw e
  }
}

/** @returns {Promise<{ status: number, json: unknown }>} */
async function handle(authorization, body) {
  try {
    const token = authorization?.match(/^Bearer (.+)$/)?.[1]
    if (!token) throw new HttpError(401, 'Entre novamente na sua conta.')
    const app = adminApp()
    const auth = getAuth(app)
    const db = getFirestore(app)
    const caller = await auth.verifyIdToken(token).catch(() => {
      throw new HttpError(401, 'Sessão expirada. Entre novamente.')
    })
    const me = (await db.doc(`members/${caller.uid}`).get()).data()
    if (!me || me.status !== 'ativo' || me.role !== 'admin') throw new HttpError(403, 'Só um administrador pode excluir cadastros.')

    // ── Excluir um cadastro
    if (typeof body?.memberId === 'string' && body.memberId) {
      const id = body.memberId
      if (id === caller.uid) throw new HttpError(400, 'Você não pode excluir o seu próprio cadastro.')
      const ref = db.doc(`members/${id}`)
      const snap = await ref.get()
      if (!snap.exists) throw new HttpError(404, 'Cadastro não encontrado.')
      const m = snap.data()

      const loans = await db.collection('loans').where('memberId', '==', id).get()
      const open = loans.docs.filter((d) => ['solicitado', 'separado', 'emprestado'].includes(d.data().status)).length
      const unpaid = loans.docs.filter((d) => d.data().status === 'devolvido' && d.data().finePaid === false).length
      if (open) throw new HttpError(409, `Não dá para excluir: há ${open} pedido(s) ou empréstimo(s) em andamento. Finalize ou cancele antes.`)
      if (unpaid) throw new HttpError(409, `Não dá para excluir: há ${unpaid} multa(s) pendente(s). Receba ou perdoe antes.`)

      const uid = typeof m.uid === 'string' && m.uid ? m.uid : null
      const authDeleted = uid ? await deleteAuthUser(auth, uid) : false
      await cleanupAccount(db, id, uid)
      await ref.delete()
      return { status: 200, json: { ok: true, authDeleted, loansKept: loans.size } }
    }

    // ── Liberar telefone (conta de login sem cadastro)
    if (body?.phone != null) {
      const emails = phoneEmails(body.phone)
      if (!emails.length) throw new HttpError(400, 'Telefone inválido. Informe com DDD, ex.: (84) 9 9999-9999.')
      const freed = []
      const blocked = []
      for (const email of emails) {
        const user = await auth.getUserByEmail(email).catch((e) => {
          if (e?.code === 'auth/user-not-found') return null
          throw e
        })
        if (!user) continue
        const member = await db.doc(`members/${user.uid}`).get()
        if (member.exists) {
          blocked.push(member.data().name ?? '')
          continue
        }
        await auth.deleteUser(user.uid)
        await cleanupAccount(db, user.uid, user.uid)
        freed.push(email.split('@')[0])
      }
      if (blocked.length && !freed.length) {
        throw new HttpError(409, `Esse telefone tem cadastro ativo (${blocked.join(', ')}). Para excluir, abra a ficha do leitor e use "Excluir cadastro".`)
      }
      return { status: 200, json: { ok: true, freed } }
    }

    throw new HttpError(400, 'Informe o cadastro ou o telefone.')
  } catch (e) {
    if (e instanceof HttpError) return { status: e.status, json: { error: e.message } }
    console.error('excluir-conta', e)
    return { status: 500, json: { error: `Erro no servidor: ${describe(e)}` } }
  }
}

// Função da Vercel: POST /api/excluir-conta  { memberId } | { phone }  (Authorization: Bearer <idToken>)
export async function POST(request) {
  const body = await request.json().catch(() => null)
  const r = await handle(request.headers.get('authorization'), body)
  return Response.json(r.json, { status: r.status })
}
