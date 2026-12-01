/**
 * Peguei da Amiga na fonte em memória: proprietárias e o relatório da aba. Mesmos códigos de erro do banco.
 * O cadastro da peça PA em si fica em `acervoClientes` (createGarment/updateGarment).
 */
import { isRentalItem } from '@/domain/economics'
import { sortRentals } from '@/domain/amiga'
import { onlyDigits } from '@/lib/format'
import type { AmigaSource } from '../source-amiga'
import { SourceError, type PaOwner, type PaOwnerInput, type PaRental } from '../types'
import { paOwnerIssues } from '../validation'
import { fail, projectGarment, type MockCtx } from './context'

/** Reservas que entram no histórico da peça PA: tudo menos rascunho, cancelada e no-show. */
const HIDDEN = new Set(['rascunho', 'cancelada', 'no_show'])

export function amigaMock(ctx: MockCtx): AmigaSource {
  const { db, run, newId } = ctx
  const owner = (id: string) => {
    const o = db.paOwners.find((x) => x.id === id)
    if (!o) throw new SourceError('NAO_ENCONTRADO')
    return o
  }
  const apply = (o: PaOwner, input: Partial<PaOwnerInput>) => {
    const txt = (v: string | null | undefined) => v?.trim() || null
    if (input.fullName !== undefined) o.fullName = input.fullName.trim()
    if (input.cpf !== undefined) o.cpf = onlyDigits(input.cpf) || null
    if (input.rg !== undefined) o.rg = txt(input.rg)
    if (input.phone !== undefined) o.phone = onlyDigits(input.phone) || null
    if (input.email !== undefined) o.email = txt(input.email)
    if (input.address !== undefined) o.address = txt(input.address)
    if (input.pixKey !== undefined) o.pixKey = txt(input.pixKey)
    if (input.notes !== undefined) o.notes = txt(input.notes)
  }
  /** O nome da proprietária vai junto na peça (como o banco faz no `garment_json`). */
  const syncNames = (o: PaOwner) => {
    for (const g of db.garments) if (g.amiga?.ownerId === o.id) g.amiga.ownerName = o.fullName
  }

  return {
    listPaOwners: () => run(() => [...db.paOwners].sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR'))),

    createPaOwner: (input) =>
      run(() => {
        const issues = paOwnerIssues(input)
        if (issues.length) fail(issues)
        const o: PaOwner = { id: newId('pa'), fullName: '', cpf: null, rg: null, phone: null, email: null, address: null, pixKey: null, notes: null, createdAt: ctx.now() }
        apply(o, input)
        db.paOwners.push(o)
        return o
      }),

    updatePaOwner: (id, input) =>
      run(() => {
        const o = owner(id)
        const issues = paOwnerIssues(input, true)
        if (issues.length) fail(issues)
        apply(o, input)
        syncNames(o)
        return o
      }),

    amigaReport: () =>
      run(() => {
        const garments = db.garments
          .filter((g) => g.acervo === 'amiga')
          .sort((a, b) => a.code.localeCompare(b.code))
          .map((g) => {
            const rentals: PaRental[] = db.reservations
              .filter((r) => !HIDDEN.has(r.state))
              .flatMap((r) =>
                r.items
                  .filter((i) => i.garmentId === g.id && i.itemState !== 'cancelado' && i.itemState !== 'nao_entregue')
                  .map((i) => ({
                    itemId: i.id,
                    reservationId: r.id,
                    reservationCode: r.code,
                    customerName: db.customers.find((c) => c.id === r.customerId)?.fullName ?? '—',
                    state: r.state,
                    pickupDate: r.pickupDate,
                    returnDueDate: r.returnDueDate,
                    eventDate: r.eventDate,
                    counted: isRentalItem(r, i),
                    revenue: i.netRevenue,
                  })),
              )
            return { garment: projectGarment(ctx, g), rentals: sortRentals(rentals) }
          })
        const owners = [...db.paOwners].sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR'))
        return { owners, garments }
      }),
  }
}
