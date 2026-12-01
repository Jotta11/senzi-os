/**
 * Programa Peguei da Amiga (PA): peças de proprietárias ("amigas") que a Senzi aluga e divide a receita.
 * Cada peça do acervo pertence à Senzi (SZ) ou a uma amiga (PA); a peça PA tem proprietária e percentual
 * acordados individualmente. Valores calculados sobre o líquido das locações realizadas da peça.
 */
import type { Garment, ReservationState } from './types'

/** De quem é a peça: Senzi (código SZ-) ou Peguei da Amiga (código PA-). */
export type AcervoOwner = 'senzi' | 'amiga'

/** Modalidade de recebimento da amiga (contrato, cláusula 8). */
export type PaPayoutMode = 'pix' | 'credito'

/** Dados da peça PA (só existe quando `acervo === 'amiga'`). */
export type GarmentAmiga = {
  ownerId: string
  ownerName: string
  /** Percentual da amiga no repasse via Pix (0–100). */
  percent: number
  /** Percentual da amiga em Crédito Senzi (0–100); `null` = não acordado. */
  creditPercent: number | null
  payoutMode: PaPayoutMode
  /** Data de entrada da peça no programa (`aaaa-mm-dd`). */
  entryDate: string | null
  /** Valor de referência patrimonial acordado (contrato, cláusula 6). */
  referenceValue: number | null
}

export type GarmentAmigaInput = Omit<GarmentAmiga, 'ownerName'>

/** Proprietária (cedente) de peças do Peguei da Amiga. */
export type PaOwner = {
  id: string
  fullName: string
  /** Só dígitos. */
  cpf: string | null
  rg: string | null
  /** Só dígitos, com DDD. */
  phone: string | null
  email: string | null
  address: string | null
  pixKey: string | null
  notes: string | null
  createdAt: string
}

export type PaOwnerInput = {
  fullName: string
  cpf?: string | null
  rg?: string | null
  phone?: string | null
  email?: string | null
  address?: string | null
  pixKey?: string | null
  notes?: string | null
}

/**
 * Uma locação de peça PA. `counted` = reserva realizada e item não cancelado/não entregue (entra nos valores);
 * as demais (confirmadas, ainda por acontecer) aparecem no histórico como previstas.
 * `revenue` = líquido do item; `null` sem `acervo.cost`.
 */
export type PaRental = {
  itemId: string
  reservationId: string
  reservationCode: string
  customerName: string
  state: ReservationState
  pickupDate: string
  returnDueDate: string
  eventDate: string | null
  counted: boolean
  revenue: number | null
}

/** Peça PA com o histórico de locações (mais recente primeiro). */
export type PaGarmentReport = { garment: Garment; rentals: PaRental[] }

/** Tudo o que a aba Peguei da Amiga mostra. Valores (`revenue`) só com `acervo.cost`. */
export type PaReport = { owners: PaOwner[]; garments: PaGarmentReport[] }
