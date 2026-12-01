/**
 * Hooks do Peguei da Amiga. Chaves: ['paOwners'], ['amiga', 'report'].
 * Reservas, peças e pagamentos usam `invalidateWorld`, que refaz estas consultas também: os valores da aba
 * acompanham as locações sem nada a mais.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useDataSource } from './source'
import type { PaOwnerInput } from './types'

export const amigaKeys = {
  owners: ['paOwners'] as const,
  report: ['amiga', 'report'] as const,
}

export function usePaOwners(enabled = true) {
  const src = useDataSource()
  return useQuery({ queryKey: amigaKeys.owners, queryFn: () => src.listPaOwners(), enabled })
}

export function useAmigaReport() {
  const src = useDataSource()
  return useQuery({ queryKey: amigaKeys.report, queryFn: () => src.amigaReport() })
}

function useInvalidateAmiga() {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: amigaKeys.owners })
    void qc.invalidateQueries({ queryKey: amigaKeys.report })
    // o nome da proprietária vai junto nas peças
    void qc.invalidateQueries({ queryKey: ['garment'] })
    void qc.invalidateQueries({ queryKey: ['garments'] })
  }
}

export function useCreatePaOwner() {
  const src = useDataSource()
  const after = useInvalidateAmiga()
  return useMutation({ mutationFn: (input: PaOwnerInput) => src.createPaOwner(input), onSuccess: after })
}

export function useUpdatePaOwner(id: string) {
  const src = useDataSource()
  const after = useInvalidateAmiga()
  return useMutation({ mutationFn: (input: Partial<PaOwnerInput>) => src.updatePaOwner(id, input), onSuccess: after })
}
