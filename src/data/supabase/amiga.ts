/**
 * Peguei da Amiga no Supabase: RPCs de `supabase/migrations/20261201000100_peguei_da_amiga.sql`.
 * Validação do formulário antes (mesmas regras da prévia); as fotos das peças do relatório ganham URL assinada.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { sortRentals } from '@/domain/amiga'
import type { AmigaSource } from '../source-amiga'
import type { PaOwner, PaRental } from '../types'
import { paOwnerIssues } from '../validation'
import { fail, fromDbError, photoSigner, type PhotoSigner, type RawGarment } from './acervo'

type RawRental = Omit<PaRental, 'revenue'> & { revenue: number | string | null }

export function supabaseAmiga(client: SupabaseClient, withUrls: PhotoSigner = photoSigner(client)): AmigaSource {
  async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error } = await client.rpc(fn, args)
    if (error) throw fromDbError(error)
    return data as T
  }

  return {
    listPaOwners: () => rpc<PaOwner[]>('list_pa_owners'),

    createPaOwner: async (input) => {
      const issues = paOwnerIssues(input)
      if (issues.length) fail(issues)
      return rpc<PaOwner>('create_pa_owner', { p: input })
    },

    updatePaOwner: async (id, input) => {
      const issues = paOwnerIssues(input, true)
      if (issues.length) fail(issues)
      return rpc<PaOwner>('update_pa_owner', { p_id: id, p: input })
    },

    amigaReport: async () => {
      const r = await rpc<{ owners: PaOwner[]; garments: { garment: RawGarment; rentals: RawRental[] }[] }>('amiga_report')
      const signed = await withUrls(r.garments.map((x) => x.garment))
      return {
        owners: r.owners,
        garments: r.garments.map((x, i) => ({
          garment: signed[i]!,
          rentals: sortRentals(x.rentals.map((y) => ({ ...y, revenue: y.revenue == null ? null : Number(y.revenue) }))),
        })),
      }
    },
  }
}
