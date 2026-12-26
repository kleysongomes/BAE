import { useState } from 'react'
import { freePhoneLogin } from '../lib/db'
import { fmtPhone, normalizePhone } from '../lib/format'
import { Button, Card } from './ui'
import { useToast } from './toast'

/**
 * Conta de login que ficou sem cadastro (ex.: o cadastro foi apagado direto no banco): a pessoa
 * não consegue se cadastrar de novo porque o telefone "já tem conta". Aqui o administrador libera.
 */
export function FreePhoneLogin() {
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  // Sem <form>: o cartão fica dentro do formulário da página de Configurações
  const submit = async () => {
    if (!normalizePhone(phone)) return toast.error('Informe o telefone com DDD.')
    setBusy(true)
    try {
      const r = await freePhoneLogin(phone)
      if (r.freed.length) {
        toast.success(`Telefone ${fmtPhone(phone)} liberado: a pessoa já pode se cadastrar de novo.`)
        setPhone('')
      } else {
        toast.info('Não há conta de login com esse telefone: o cadastro pelo site já está livre.')
      }
    } catch (err) {
      toast.fail(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="space-y-3 p-5 lg:col-span-2">
      <div>
        <h2 className="font-semibold">Liberar telefone para novo cadastro</h2>
        <p className="text-sm text-slate-600">
          Use quando alguém não consegue se cadastrar porque o site diz que o telefone já tem conta, mas a pessoa não aparece em Leitores
          (o cadastro foi apagado e a conta de login ficou). Se o telefone tiver cadastro, nada é apagado: use “Excluir cadastro” na ficha do leitor.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          className="input max-w-xs"
          type="tel"
          placeholder="(84) 9 9999-9999"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void submit()
            }
          }}
          aria-label="Telefone para liberar"
        />
        <Button type="button" variant="outline" loading={busy} onClick={() => void submit()}>Liberar telefone</Button>
      </div>
    </Card>
  )
}
