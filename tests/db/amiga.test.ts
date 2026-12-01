import type { PGlite, Transaction } from '@electric-sql/pglite'
import { asUser, createTestDb, createUser } from './harness'

type G = {
  id: string
  code: string
  acervo: string
  acquisitionCost: number | null
  amiga: { ownerId: string; ownerName: string; percent: number; creditPercent: number | null; payoutMode: string; entryDate: string | null; referenceValue: number | null } | null
}
type Owner = { id: string; fullName: string; cpf: string | null; phone: string | null; pixKey: string | null }
type Report = {
  owners: Owner[]
  garments: { garment: G; rentals: { reservationCode: string; counted: boolean; revenue: number | null; customerName: string }[] }[]
}

const BASE = {
  name: 'Vestido Verona',
  categorySlug: 'vestido-longo',
  brandName: 'PatBO',
  labelSize: '38',
  sizeEquiv: 'M',
  colorPrimary: 'Verde',
  colorHex: '#0E5C4A',
  fabric: 'Crepe',
  length: 'longo',
  neckline: '',
  sleeve: '',
  style: '',
  occasions: [],
  fitNotes: '',
  rentalPrice: 800,
  acquisitionCost: 3000,
  retailReference: null,
  cleaningDays: null,
  location: '',
}

async function rpc<T>(tx: Transaction, sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await tx.query<{ r: T }>(`select ${sql} as r`, params)
  return rows[0].r
}
const create = (tx: Transaction, input: Record<string, unknown> = {}) => rpc<G>(tx, 'public.create_garment($1)', [JSON.stringify({ ...BASE, ...input })])
const err = (p: Promise<unknown>) => p.then(() => null, (e: Error) => e.message)

describe('peguei da amiga', () => {
  let db: PGlite
  let admin: string
  let atend: string

  beforeEach(async () => {
    db = await createTestDb()
    admin = await createUser(db, { email: 'ana@senzi.test', full_name: 'Ana Admin', role: 'admin' })
    atend = await createUser(db, { email: 'bia@senzi.test', full_name: 'Bia Atendimento', role: 'atendimento' })
  })

  afterEach(async () => {
    await db.close()
  })

  it('cadastra proprietária e peça PA (código PA-, sem custo nem conta de compra)', async () => {
    const owner = await asUser(db, admin, (tx) => rpc<Owner>(tx, 'public.create_pa_owner($1)', [JSON.stringify({ fullName: 'Camila Duarte', cpf: '529.982.247-25', phone: '(63) 99211-4455', pixKey: 'camila@email.com' })]))
    expect(owner.cpf).toBe('52998224725')
    expect(owner.phone).toBe('63992114455')

    const sz = await asUser(db, admin, (tx) => create(tx))
    const pa = await asUser(db, admin, (tx) =>
      create(tx, { name: 'Vestido Ostuni', acervo: 'amiga', amiga: { ownerId: owner.id, percent: 40, creditPercent: 50, payoutMode: 'pix', entryDate: '2026-11-20', referenceValue: 7800 } }),
    )
    expect(sz.code).toBe('SZ-0001')
    expect(sz.acervo).toBe('senzi')
    expect(sz.amiga).toBeNull()
    expect(pa.code).toBe('PA-0001')
    expect(pa.acervo).toBe('amiga')
    expect(pa.acquisitionCost).toBeNull()
    expect(pa.amiga).toMatchObject({ ownerId: owner.id, ownerName: 'Camila Duarte', percent: 40, creditPercent: 50, payoutMode: 'pix', entryDate: '2026-11-20', referenceValue: 7800 })

    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.payable where garment_id = $1`, [pa.id])
    expect(rows[0].n).toBe(0)

    // a próxima peça da Senzi continua a sequência SZ
    const sz2 = await asUser(db, admin, (tx) => create(tx, { name: 'Amalfi' }))
    expect(sz2.code).toBe('SZ-0002')
  })

  it('exige proprietária e percentual válido', async () => {
    const owner = await asUser(db, admin, (tx) => rpc<Owner>(tx, 'public.create_pa_owner($1)', [JSON.stringify({ fullName: 'Camila Duarte' })]))
    expect(await asUser(db, admin, (tx) => err(create(tx, { acervo: 'amiga' })))).toBe('PROPRIETARIA_OBRIGATORIA')
    expect(await asUser(db, admin, (tx) => err(create(tx, { acervo: 'amiga', amiga: { ownerId: owner.id, percent: 120, payoutMode: 'pix' } })))).toBe('PERCENTUAL_INVALIDO')
    expect(await asUser(db, admin, (tx) => err(rpc(tx, 'public.create_pa_owner($1)', [JSON.stringify({ fullName: 'Ca' })])))).toBe('NOME_PROPRIETARIA_OBRIGATORIO')
    expect(await asUser(db, admin, (tx) => err(rpc(tx, 'public.create_pa_owner($1)', [JSON.stringify({ fullName: 'Camila', cpf: '111.111.111-11' })])))).toBe('CPF_INVALIDO')
  })

  it('trocar o acervo na edição troca o prefixo do código e limpa os dados PA', async () => {
    const owner = await asUser(db, admin, (tx) => rpc<Owner>(tx, 'public.create_pa_owner($1)', [JSON.stringify({ fullName: 'Camila Duarte' })]))
    const g = await asUser(db, admin, (tx) => create(tx))
    const pa = await asUser(db, admin, (tx) => rpc<G>(tx, 'public.update_garment($1, $2)', [g.id, JSON.stringify({ acervo: 'amiga', amiga: { ownerId: owner.id, percent: 30, payoutMode: 'credito' } })]))
    expect(pa.code).toBe('PA-0001')
    expect(pa.amiga?.payoutMode).toBe('credito')
    const back = await asUser(db, admin, (tx) => rpc<G>(tx, 'public.update_garment($1, $2)', [g.id, JSON.stringify({ acervo: 'senzi' })]))
    expect(back.code).toBe('SZ-0001') // o número ficou livre quando a peça virou PA
    expect(back.amiga).toBeNull()
    const { rows } = await db.query<{ o: string | null }>(`select pa_owner_id::text as o from public.garment where id = $1`, [g.id])
    expect(rows[0].o).toBeNull()
  })

  it('relatório traz locações (realizadas contam) e esconde valores sem acervo.cost', async () => {
    const owner = await asUser(db, admin, (tx) => rpc<Owner>(tx, 'public.create_pa_owner($1)', [JSON.stringify({ fullName: 'Camila Duarte' })]))
    const pa = await asUser(db, admin, (tx) => create(tx, { acervo: 'amiga', amiga: { ownerId: owner.id, percent: 40, payoutMode: 'pix' } }))
    await db.query(`insert into public.customer (id, code, full_name, phone, cpf, birth_date) values (gen_random_uuid(), 'CL-0001', 'Beatriz Lima', '63999990000', '52998224725', '1995-01-01')`)
    const states: [string, string, number][] = [
      ['RS-2026-0001', 'finalizada', 700],
      ['RS-2026-0002', 'confirmada', 800],
      ['RS-2026-0003', 'cancelada', 800],
    ]
    for (const [code, state, net] of states) {
      await db.query(
        `with r as (
           insert into public.reservation (code, customer_id, state, pickup_date, return_due_date)
           select $1, c.id, $2::public.reservation_state, date '2026-10-01', date '2026-10-04' from public.customer c limit 1
           returning id
         )
         insert into public.reservation_item (reservation_id, garment_id, position, unit_price, gross_amount, net_revenue)
         select r.id, $3, 1, 800, 800, $4 from r`,
        [code, state, pa.id, net],
      )
    }

    const rep = await asUser(db, admin, (tx) => rpc<Report>(tx, 'public.amiga_report()'))
    expect(rep.owners.map((o) => o.fullName)).toEqual(['Camila Duarte'])
    expect(rep.garments).toHaveLength(1)
    const rentals = rep.garments[0]!.rentals
    expect(rentals.map((r) => [r.reservationCode, r.counted, r.revenue])).toEqual([
      ['RS-2026-0002', false, 800],
      ['RS-2026-0001', true, 700],
    ])
    expect(rentals[0]!.customerName).toBe('Beatriz Lima')

    const blind = await asUser(db, atend, (tx) => rpc<Report>(tx, 'public.amiga_report()'))
    expect(blind.garments[0]!.rentals.every((r) => r.revenue === null)).toBe(true)
  })

  it('atendimento sem acervo.edit não edita proprietária', async () => {
    const owner = await asUser(db, admin, (tx) => rpc<Owner>(tx, 'public.create_pa_owner($1)', [JSON.stringify({ fullName: 'Camila Duarte' })]))
    const { rows } = await db.query<{ ok: boolean }>(`select exists (select 1 from public.role_permission where role = 'atendimento' and permission_key = 'acervo.edit') as ok`)
    const expected = rows[0].ok ? null : 'SEM_PERMISSAO'
    expect(await asUser(db, atend, (tx) => err(rpc(tx, 'public.update_pa_owner($1, $2)', [owner.id, JSON.stringify({ pixKey: 'x' })])))).toBe(expected)
  })
})
