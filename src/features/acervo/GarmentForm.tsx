import { useId, useState, type FormEvent } from 'react'
import { usePermissions } from '@/auth/usePermissions'
import { useBrands, useCategories, useCreateGarment, useUpdateGarment } from '@/data/hooks'
import { useCreatePaOwner, usePaOwners } from '@/data/hooks-amiga'
import { LENGTH_LABEL, SIZES } from '@/data/labels'
import type { AcervoGroup, AcervoOwner, Garment, GarmentInput, GarmentLength, PaOwnerInput, PaPayoutMode, SizeEquiv, SourceIssue } from '@/data/types'
import { CLEANING_MAX, garmentIssues, paOwnerIssues } from '@/data/validation'
import { colorHexFor } from '@/domain/colorNames'
import { useToday } from '@/lib/useToday'
import { Button, Field, Icon, Modal } from '@/ui'
import { issuesToErrors, NO_ERRORS, numOrNull, sourceErrors, str, type FormErrors } from './formErrors'
import './garment.css'
import '../amiga/amiga.css'

const FORM_ID = 'gf-form'
const FIELDS = [
  'name',
  'categorySlug',
  'brandName',
  'labelSize',
  'sizeEquiv',
  'length',
  'colorPrimary',
  'colorHex',
  'fabric',
  'neckline',
  'sleeve',
  'style',
  'acquisitionCost',
  'retailReference',
  'rentalPrice',
  'cleaningDays',
  'location',
  'occasions',
  'fitNotes',
  'acervo',
  'paOwnerId',
  'paPercent',
  'paCreditPercent',
  'paPayoutMode',
  'paEntryDate',
  'paReferenceValue',
  'ownerName',
  'ownerPhone',
  'ownerCpf',
] as const

/** Opção do seletor de proprietária que abre o cadastro rápido de uma nova. */
const NEW_OWNER = '__nova'
/** Campos do cadastro da proprietária → campos deste formulário. */
const OWNER_FIELD: Record<string, string> = { fullName: 'ownerName', phone: 'ownerPhone', cpf: 'ownerCpf' }

export type GarmentFormProps = {
  open: boolean
  onClose(): void
  /** Sem peça = "Nova peça"; com peça = "Editar peça". */
  garment?: Garment
  /** Depois de cadastrar (a tela navega para a ficha). */
  onCreated?(g: Garment): void
  /** Subtela de onde veio o cadastro (Vestidos / Bolsas): a Categoria só oferece as do grupo. Na edição vale o grupo da peça. */
  group?: AcervoGroup
  /** Acervo já marcado no cadastro (a aba Peguei da Amiga abre com PA). */
  defaultAcervo?: AcervoOwner
}

/**
 * Cadastro e edição da peça (protótipo `garmentForm`, campos gf-*). Validação no cliente igual à da fonte;
 * custos (aquisição e referência) só com `acervo.cost` — sem ela, nem são enviados na edição.
 */
export function GarmentForm({ open, onClose, garment, onCreated, group, defaultAcervo }: GarmentFormProps) {
  const editing = !!garment
  const noun = !editing && group === 'bolsas' ? 'bolsa' : 'peça'
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={editing ? 'Editar peça' : `Nova ${noun}`}
      description={editing ? `${garment.code} · alterações ficam registradas na auditoria` : 'O código é gerado automaticamente na sequência do acervo'}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit" form={FORM_ID}>
            {editing ? 'Salvar' : `Cadastrar ${noun}`}
          </Button>
        </>
      }
    >
      {open && <GarmentFields garment={garment} group={group} defaultAcervo={defaultAcervo} onDone={onClose} onCreated={onCreated} />}
    </Modal>
  )
}

function initial(g?: Garment, today = '', defaultAcervo: AcervoOwner = 'senzi') {
  const a = g?.amiga
  return {
    acervo: (g?.acervo ?? defaultAcervo) as AcervoOwner,
    paOwnerId: a?.ownerId ?? '',
    paPercent: str(a?.percent),
    paCreditPercent: str(a?.creditPercent),
    paPayoutMode: (a?.payoutMode ?? 'pix') as PaPayoutMode,
    paEntryDate: a?.entryDate ?? (g ? '' : today),
    paReferenceValue: str(a?.referenceValue),
    ownerName: '',
    ownerPhone: '',
    ownerCpf: '',
    name: g?.name ?? '',
    categorySlug: g?.categorySlug ?? '',
    brandName: g?.brandName ?? '',
    labelSize: g?.labelSize ?? '',
    sizeEquiv: g?.sizeEquiv ?? 'M',
    length: g?.length ?? 'longo',
    colorPrimary: g?.colorPrimary ?? '',
    colorHex: g?.colorHex ?? '#7A2E43',
    fabric: g?.fabric ?? '',
    neckline: g?.neckline ?? '',
    sleeve: g?.sleeve ?? '',
    style: g?.style ?? '',
    acquisitionCost: str(g?.acquisitionCost),
    retailReference: str(g?.retailReference),
    rentalPrice: str(g?.rentalPrice),
    cleaningDays: str(g?.cleaningDays),
    location: g?.location ?? '',
    occasions: (g?.occasions ?? []).join(', '),
    fitNotes: g?.fitNotes ?? '',
  }
}
type Values = ReturnType<typeof initial>

function GarmentFields({
  garment,
  group,
  defaultAcervo,
  onDone,
  onCreated,
}: {
  garment?: Garment
  group?: AcervoGroup
  defaultAcervo?: AcervoOwner
  onDone(): void
  onCreated?(g: Garment): void
}) {
  const { can } = usePermissions()
  const canCost = can('acervo.cost')
  const categories = useCategories()
  const brands = useBrands()
  const create = useCreateGarment()
  const update = useUpdateGarment(garment?.id ?? '')
  const createOwner = useCreatePaOwner()
  const brandList = useId()
  const today = useToday()
  const [v, setV] = useState<Values>(() => initial(garment, today, defaultAcervo))
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS)
  const busy = create.isPending || update.isPending || createOwner.isPending
  const isPA = v.acervo === 'amiga'
  const owners = usePaOwners(isPA)
  const newOwner = isPA && (v.paOwnerId === NEW_OWNER || (owners.data != null && owners.data.length === 0))

  const all = categories.data ?? []
  const ownGroup = garment ? all.find((c) => c.slug === garment.categorySlug)?.group : group
  const cats = ownGroup ? all.filter((c) => c.group === ownGroup) : all
  const categorySlug = v.categorySlug || cats[0]?.slug || ''
  const catDays = cats.find((c) => c.slug === categorySlug)?.cleaningDays

  const set = (k: keyof Values) => (e: { target: { value: string } }) => setV((p) => ({ ...p, [k]: e.target.value }))
  // O tom acompanha o nome da cor até a pessoa escolher um tom à mão.
  const [toneTouched, setToneTouched] = useState(!!garment)
  const setColorName = (e: { target: { value: string } }) => {
    const name = e.target.value
    const hex = toneTouched ? null : colorHexFor(name)
    setV((p) => ({ ...p, colorPrimary: name, ...(hex ? { colorHex: hex } : {}) }))
  }
  const f = (k: keyof Values) => ({ id: `gf-${k}`, value: v[k], onChange: set(k), error: errors.fields[k] })

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const ownerInput: PaOwnerInput = { fullName: v.ownerName.trim(), phone: v.ownerPhone.trim() || null, cpf: v.ownerCpf.trim() || null }
    const input: GarmentInput = {
      name: v.name.trim(),
      categorySlug,
      brandName: v.brandName.trim() || null,
      labelSize: v.labelSize.trim() || 'U',
      sizeEquiv: v.sizeEquiv as SizeEquiv,
      length: v.length as GarmentLength,
      colorPrimary: v.colorPrimary.trim() || 'Sem cor definida',
      colorHex: v.colorHex,
      fabric: v.fabric.trim(),
      neckline: v.neckline.trim(),
      sleeve: v.sleeve.trim(),
      style: v.style.trim(),
      occasions: v.occasions
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      fitNotes: v.fitNotes.trim(),
      rentalPrice: numOrNull(v.rentalPrice) ?? 0,
      // peça da amiga não foi comprada pela Senzi: sem custo de aquisição
      acquisitionCost: canCost && !isPA ? numOrNull(v.acquisitionCost) : null,
      retailReference: canCost ? numOrNull(v.retailReference) : null,
      cleaningDays: numOrNull(v.cleaningDays),
      location: v.location.trim(),
      acervo: v.acervo,
      amiga: isPA
        ? {
            // a proprietária nova ainda não tem id: a validação usa um provisório e o id real entra depois do cadastro
            ownerId: newOwner ? NEW_OWNER : v.paOwnerId,
            percent: numOrNull(v.paPercent) ?? NaN,
            creditPercent: numOrNull(v.paCreditPercent),
            payoutMode: v.paPayoutMode,
            entryDate: v.paEntryDate || null,
            referenceValue: numOrNull(v.paReferenceValue),
          }
        : null,
    }
    const ownerIssues: SourceIssue[] = newOwner ? paOwnerIssues(ownerInput).map((i) => ({ ...i, field: i.field && OWNER_FIELD[i.field] })) : []
    const issues = [...garmentIssues(input), ...ownerIssues]
    if (issues.length) return setErrors(issuesToErrors(issues, FIELDS))
    setErrors(NO_ERRORS)
    const onError = (x: unknown) => setErrors(sourceErrors(x, FIELDS))
    if (newOwner && input.amiga) {
      try {
        const o = await createOwner.mutateAsync(ownerInput)
        input.amiga.ownerId = o.id
        setV((p) => ({ ...p, paOwnerId: o.id, ownerName: '', ownerPhone: '', ownerCpf: '' }))
      } catch (x) {
        const errs = sourceErrors(x, [])
        return setErrors({ fields: {}, top: errs.top })
      }
    }
    if (garment) {
      // sem acervo.cost os custos não são enviados (não apaga o que está gravado)
      const patch: Partial<GarmentInput> = { ...input }
      if (!canCost || isPA) delete patch.acquisitionCost
      if (!canCost) delete patch.retailReference
      update.mutate(patch, { onSuccess: onDone, onError })
    } else {
      create.mutate(input, { onSuccess: (g) => (onCreated ? onCreated(g) : onDone()), onError })
    }
  }

  return (
    <form id={FORM_ID} className="gp-form" onSubmit={(e) => void submit(e)} noValidate>
      {errors.top && (
        <div className="note red" role="alert">
          <Icon name="alerta" size={15} />
          <span>{errors.top}</span>
        </div>
      )}
      <div className="pa-acervo" role="group" aria-label="Acervo da peça">
        <span className="pa-acervo-l">Acervo</span>
        <div className="ac-seg">
          {(
            [
              ['senzi', 'Senzi (SZ)'],
              ['amiga', 'Peguei da Amiga (PA)'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={v.acervo === k} onClick={() => setV((p) => ({ ...p, acervo: k }))}>
              {label}
            </button>
          ))}
        </div>
        {garment && garment.acervo !== v.acervo && <span className="tiny muted">O código muda para {v.acervo === 'amiga' ? 'PA-' : 'SZ-'}… ao salvar.</span>}
      </div>

      {isPA && (
        <fieldset className="pa-box">
          <legend>Peguei da Amiga</legend>
          <div className="fgrid g3c">
            <Field as="select" label="Proprietária *" {...f('paOwnerId')} value={newOwner ? NEW_OWNER : v.paOwnerId}>
              {!newOwner && !v.paOwnerId && <option value="">Escolha…</option>}
              {(owners.data ?? []).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.fullName}
                </option>
              ))}
              <option value={NEW_OWNER}>+ Nova proprietária…</option>
            </Field>
            <Field label="% da amiga (Pix) *" type="number" inputMode="decimal" min={0} max={100} step="0.5" placeholder="40" {...f('paPercent')} />
            <Field label="% em Crédito Senzi" type="number" inputMode="decimal" min={0} max={100} step="0.5" placeholder="opcional" {...f('paCreditPercent')} />
            {newOwner && (
              <>
                <Field label="Nome da proprietária *" autoComplete="off" {...f('ownerName')} />
                <Field label="Telefone" inputMode="tel" placeholder="(63) 99999-0000" {...f('ownerPhone')} />
                <Field label="CPF" inputMode="numeric" {...f('ownerCpf')} hint="Demais dados na aba Peguei da Amiga" />
              </>
            )}
            <Field as="select" label="Modalidade de recebimento" {...f('paPayoutMode')}>
              <option value="pix">Repasse via Pix</option>
              <option value="credito">Crédito Senzi</option>
            </Field>
            <Field label="Data de entrada" type="date" {...f('paEntryDate')} />
            <Field label="Valor de referência patrimonial (R$)" type="number" inputMode="decimal" min={0} step="0.01" {...f('paReferenceValue')} />
          </div>
          <p className="tiny muted">
            A amiga recebe o percentual da modalidade escolhida sobre o líquido de cada locação realizada desta peça; o restante fica com a Senzi.
          </p>
        </fieldset>
      )}

      <div className="fgrid g3c">
        <Field label="Nome / modelo *" placeholder="Vestido Verona" autoComplete="off" {...f('name')} />
        <Field as="select" label="Categoria" {...f('categorySlug')} value={categorySlug}>
          {cats.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </Field>
        <Field label="Marca" list={brandList} autoComplete="off" {...f('brandName')} />
        <datalist id={brandList}>
          {(brands.data ?? []).map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>

        <Field label="Tamanho da etiqueta" placeholder="38" {...f('labelSize')} />
        <Field as="select" label="Equivalência" {...f('sizeEquiv')}>
          {SIZES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Field>
        <Field as="select" label="Comprimento" {...f('length')}>
          {(Object.keys(LENGTH_LABEL) as GarmentLength[]).map((k) => (
            <option key={k} value={k}>
              {LENGTH_LABEL[k]}
            </option>
          ))}
        </Field>

        <Field label="Cor" placeholder="Verde esmeralda" {...f('colorPrimary')} onChange={setColorName} />
        <div className="field gf-tone">
          <label htmlFor="gf-colorHex">Tom</label>
          <span className="gf-tone-row">
            <input
              id="gf-colorHex"
              type="color"
              value={v.colorHex}
              onChange={(e) => {
                setToneTouched(true)
                set('colorHex')(e)
              }}
            />
            <span className="mono tiny muted">{v.colorHex.toUpperCase()}</span>
          </span>
        </div>
        <Field label="Tecido" placeholder="Crepe com fenda" {...f('fabric')} />

        <Field label="Decote" placeholder="Tomara que caia" {...f('neckline')} />
        <Field label="Manga" placeholder="Sem manga" {...f('sleeve')} />
        <Field label="Estilo" placeholder="Reto fluido" {...f('style')} />

        {canCost && (
          <>
            {!isPA && <Field label="Custo de aquisição (R$)" type="number" inputMode="decimal" min={0} step="0.01" {...f('acquisitionCost')} />}
            <Field label="Valor de referência (R$)" type="number" inputMode="decimal" min={0} step="0.01" {...f('retailReference')} />
          </>
        )}
        <Field label="Valor da locação (R$) *" type="number" inputMode="decimal" min={0} step="0.01" {...f('rentalPrice')} />
        <Field
          label="Higienização (dias)"
          type="number"
          inputMode="numeric"
          min={0}
          max={CLEANING_MAX}
          placeholder={catDays != null ? `herda da categoria (${catDays})` : 'herda da categoria'}
          {...f('cleaningDays')}
        />
        <Field label="Localização física" placeholder="Arara B · pos. 4" {...f('location')} />
        <Field label="Ocasiões" placeholder="Casamento, Formatura" hint="Separe por vírgula" {...f('occasions')} />

        <Field
          as="textarea"
          full
          label="Observações de caimento"
          placeholder="Veste um número abaixo. Cintura marcada, costuma precisar de ajuste."
          {...f('fitNotes')}
        />
      </div>
      <div className="note info">
        <Icon name="camera" size={15} />
        <span>
          <b>Fotos.</b> {garment ? 'Envie e organize as fotos na aba Fotos da ficha.' : 'Depois de cadastrar, envie as fotos na aba Fotos da ficha.'} Sem foto, a peça aparece como
          silhueta na cor cadastrada.
        </span>
      </div>
    </form>
  )
}
