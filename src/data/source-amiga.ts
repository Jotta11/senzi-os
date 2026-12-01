import type { PaOwner, PaOwnerInput, PaReport } from './types'

/**
 * Peguei da Amiga: proprietárias e o relatório da aba (peças PA, histórico de locações e valores).
 * A peça PA em si é cadastrada/editada pelo Acervo (`createGarment`/`updateGarment` com `acervo: 'amiga'`).
 */
export interface AmigaSource {
  /** Por nome. */
  listPaOwners(): Promise<PaOwner[]>
  createPaOwner(input: PaOwnerInput): Promise<PaOwner>
  updatePaOwner(id: string, input: Partial<PaOwnerInput>): Promise<PaOwner>
  /** Proprietárias + peças PA (inclusive baixadas) com as locações; valores só com `acervo.cost`. */
  amigaReport(): Promise<PaReport>
}
