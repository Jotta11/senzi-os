import { useState, type FormEvent } from 'react'
import { useCreatePaOwner, useUpdatePaOwner } from '@/data/hooks-amiga'
import type { PaOwner, PaOwnerInput } from '@/data/types'
import { paOwnerIssues } from '@/data/validation'
import { maskCPF, maskPhone } from '@/lib/format'
import { Button, Field, Icon, Modal } from '@/ui'
import { issuesToErrors, NO_ERRORS, sourceErrors, type FormErrors } from '../acervo/formErrors'
import '../acervo/garment.css'
import './amiga.css'

const FORM_ID = 'pa-owner-form'
const FIELDS = ['fullName', 'cpf', 'rg', 'phone', 'email', 'address', 'pixKey', 'notes'] as const

/** Cadastro/edição da proprietária (cedente) do Peguei da Amiga — os dados vão para o contrato. */
export function OwnerModal({ open, onClose, owner }: { open: boolean; onClose(): void; owner?: PaOwner }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={owner ? 'Editar proprietária' : 'Nova proprietária'}
      description="Os dados preenchidos aqui saem no contrato Peguei da Amiga."
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit" form={FORM_ID}>
            {owner ? 'Salvar' : 'Cadastrar proprietária'}
          </Button>
        </>
      }
    >
      {open && <OwnerFields owner={owner} onDone={onClose} />}
    </Modal>
  )
}

function OwnerFields({ owner, onDone }: { owner?: PaOwner; onDone(): void }) {
  const create = useCreatePaOwner()
  const update = useUpdatePaOwner(owner?.id ?? '')
  const [v, setV] = useState({
    fullName: owner?.fullName ?? '',
    cpf: owner?.cpf ? maskCPF(owner.cpf) : '',
    rg: owner?.rg ?? '',
    phone: owner?.phone ? maskPhone(owner.phone) : '',
    email: owner?.email ?? '',
    address: owner?.address ?? '',
    pixKey: owner?.pixKey ?? '',
    notes: owner?.notes ?? '',
  })
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS)
  const busy = create.isPending || update.isPending
  type K = keyof typeof v
  const f = (k: K) => ({ id: `pa-${k}`, value: v[k], onChange: (e: { target: { value: string } }) => setV((p) => ({ ...p, [k]: e.target.value })), error: errors.fields[k] })

  function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const input: PaOwnerInput = {
      fullName: v.fullName.trim(),
      cpf: v.cpf.trim() || null,
      rg: v.rg.trim() || null,
      phone: v.phone.trim() || null,
      email: v.email.trim() || null,
      address: v.address.trim() || null,
      pixKey: v.pixKey.trim() || null,
      notes: v.notes.trim() || null,
    }
    const issues = paOwnerIssues(input)
    if (issues.length) return setErrors(issuesToErrors(issues, FIELDS))
    setErrors(NO_ERRORS)
    const opts = { onSuccess: onDone, onError: (x: unknown) => setErrors(sourceErrors(x, FIELDS)) }
    if (owner) update.mutate(input, opts)
    else create.mutate(input, opts)
  }

  return (
    <form id={FORM_ID} className="gp-form" onSubmit={submit} noValidate>
      {errors.top && (
        <div className="note red" role="alert">
          <Icon name="alerta" size={15} />
          <span>{errors.top}</span>
        </div>
      )}
      <div className="fgrid">
        <Field label="Nome completo *" autoComplete="off" {...f('fullName')} />
        <Field label="Telefone" inputMode="tel" placeholder="(63) 99999-0000" {...f('phone')} />
        <Field label="CPF" inputMode="numeric" placeholder="000.000.000-00" {...f('cpf')} />
        <Field label="RG" {...f('rg')} />
        <Field label="E-mail" type="email" {...f('email')} />
        <Field label="Chave Pix" hint="Para o repasse (contrato, cláusula 10)" {...f('pixKey')} />
        <Field full label="Endereço completo" {...f('address')} />
        <Field as="textarea" full label="Observações" {...f('notes')} />
      </div>
    </form>
  )
}
