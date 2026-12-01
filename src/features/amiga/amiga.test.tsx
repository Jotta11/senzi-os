import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { createMockSource } from '@/data/mockSource'
import type { DataSource } from '@/data/source'
import type { Garment, GarmentInput, PaGarmentReport } from '@/data/types'
import { amigaContractText, paGarmentTotals, paSharePercent, splitRevenue } from '@/domain/amiga'
import { PreviewLayout } from '@/preview/PreviewLayout'
import { previewRoutes } from '@/preview/previewRoutes'

const TODAY = '2026-10-23'
const newSource = () => createMockSource({ latencyMs: 0, today: TODAY })
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } })

function renderPreview(path: string, source: DataSource = newSource()) {
  const router = createMemoryRouter(
    [{ path: '/preview', element: <PreviewLayout source={source} queryClient={newClient()} />, children: previewRoutes.children }],
    { initialEntries: [path] },
  )
  render(<RouterProvider router={router} />)
  return { router, source }
}

const BASE: GarmentInput = {
  name: 'Vestido Teste',
  categorySlug: 'vestido-longo',
  brandName: null,
  labelSize: '38',
  sizeEquiv: 'M',
  colorPrimary: 'Preto',
  colorHex: '#191919',
  fabric: 'Crepe',
  length: 'longo',
  neckline: '',
  sleeve: '',
  style: '',
  occasions: [],
  fitNotes: '',
  rentalPrice: 600,
  acquisitionCost: 2000,
  retailReference: null,
  cleaningDays: null,
  location: '',
}

describe('domínio Peguei da Amiga', () => {
  it('percentual da modalidade e divisão da receita', () => {
    expect(paSharePercent({ percent: 40, creditPercent: 50, payoutMode: 'pix' })).toBe(40)
    expect(paSharePercent({ percent: 40, creditPercent: 50, payoutMode: 'credito' })).toBe(50)
    expect(paSharePercent({ percent: 40, creditPercent: null, payoutMode: 'credito' })).toBe(40)
    expect(splitRevenue(1000, 40)).toEqual({ owner: 400, senzi: 600 })
    expect(splitRevenue(333.33, 33.33)).toEqual({ owner: 111.1, senzi: 222.23 })
  })

  it('totais só contam locações realizadas', () => {
    const g = { amiga: { ownerId: 'x', ownerName: 'X', percent: 30, creditPercent: null, payoutMode: 'pix', entryDate: null, referenceValue: null } } as unknown as Garment
    const rental = (counted: boolean, revenue: number) => ({ itemId: String(revenue), reservationId: 'r', reservationCode: 'RS', customerName: 'C', state: 'finalizada' as const, pickupDate: TODAY, returnDueDate: TODAY, eventDate: null, counted, revenue })
    const r: PaGarmentReport = { garment: g, rentals: [rental(true, 500), rental(true, 300), rental(false, 900)] }
    expect(paGarmentTotals(r)).toMatchObject({ rentals: 2, upcoming: 1, revenue: 800, owner: 240, senzi: 560 })
  })
})

describe('fonte em memória', () => {
  it('peça PA recebe código PA-, sem custo de aquisição, e aparece no relatório com a proprietária', async () => {
    const src = newSource()
    const owner = await src.createPaOwner({ fullName: 'Joana Prado', phone: '(63) 98888-1111', pixKey: 'joana@pix' })
    const g = await src.createGarment({ ...BASE, acervo: 'amiga', amiga: { ownerId: owner.id, percent: 35, creditPercent: 45, payoutMode: 'pix', entryDate: TODAY, referenceValue: 4000 } })
    expect(g.code).toMatch(/^PA-\d{4}$/)
    expect(g.acquisitionCost).toBeNull()
    expect(g.amiga).toMatchObject({ ownerName: 'Joana Prado', percent: 35 })
    const rep = await src.amigaReport()
    expect(rep.garments.find((r) => r.garment.id === g.id)?.rentals).toEqual([])
    expect(rep.owners.map((o) => o.fullName)).toContain('Joana Prado')
  })

  it('exige proprietária e percentual', async () => {
    const src = newSource()
    await expect(src.createGarment({ ...BASE, acervo: 'amiga' })).rejects.toMatchObject({ code: 'PROPRIETARIA_OBRIGATORIA' })
    await expect(src.createGarment({ ...BASE, acervo: 'amiga', amiga: { ownerId: 'pa-camila', percent: 101, creditPercent: null, payoutMode: 'pix', entryDate: null, referenceValue: null } })).rejects.toMatchObject({
      code: 'PERCENTUAL_INVALIDO',
    })
  })

  it('a prévia tem peças PA com locações realizadas e valores', async () => {
    const rep = await newSource().amigaReport()
    expect(rep.owners.length).toBeGreaterThanOrEqual(2)
    expect(rep.garments.every((r) => r.garment.code.startsWith('PA-'))).toBe(true)
    expect(rep.garments.some((r) => paGarmentTotals(r).revenue > 0)).toBe(true)
  })
})

describe('contrato Peguei da Amiga', () => {
  it('puxa dados da proprietária, das peças e os percentuais', async () => {
    const src = newSource()
    const rep = await src.amigaReport()
    const owner = rep.owners.find((o) => o.id === 'pa-camila')!
    const garments = rep.garments.map((r) => r.garment).filter((g) => g.amiga?.ownerId === owner.id)
    const text = amigaContractText(owner, garments, TODAY)
    expect(text).toContain('CEDENTE: CAMILA RIBEIRO DUARTE, CPF nº 529.982.247-25')
    expect(text).toContain('QUADRO-RESUMO DA PEÇA 1 DE 2')
    expect(text).toContain(`Código Senzi: ${garments[0]!.code}`)
    expect(text).toContain('• Repasse via Pix: 40%')
    expect(text).toContain('• Crédito Senzi: 50%')
    expect(text).toContain('(X) PIX / REPASSE FINANCEIRO')
    expect(text).toContain('Chave Pix: camila.duarte@email.com')
    expect(text).toContain('Palmas – Tocantins, 23 de outubro de 2026.')
  })
})

describe('telas', () => {
  it('aba Peguei da Amiga lista proprietárias, peças e histórico', async () => {
    renderPreview('/preview/acervo/amiga')
    expect(await screen.findByRole('heading', { name: 'Peguei da Amiga', level: 1 })).toBeInTheDocument()
    const camila = await screen.findByRole('region', { name: 'Proprietária Camila Ribeiro Duarte' })
    expect(within(camila).getByText('Vestido Ostuni')).toBeInTheDocument()
    await userEvent.click(within(camila).getByText('Vestido Ostuni'))
    expect(await within(camila).findByText('Histórico de locações')).toBeInTheDocument()
    expect(within(camila).getByRole('link', { name: /Gerar contrato/ })).toBeInTheDocument()
  })

  it('gera o contrato da proprietária', async () => {
    renderPreview('/preview/acervo/amiga/contrato/pa-marina')
    expect(await screen.findByText(/CEDENTE:/)).toBeInTheDocument()
    expect(screen.getByText(/MARINA ALBUQUERQUE SÁ/)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Vestido Lecce/ })).toBeChecked()
  })

  it('cadastro da peça escolhe o acervo e cadastra a proprietária na hora', async () => {
    const { router } = renderPreview('/preview/acervo?nova=1')
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Peguei da Amiga (PA)' }))
    await userEvent.type(within(dialog).getByLabelText('Nome / modelo *'), 'Vestido Amiga')
    await userEvent.type(within(dialog).getByLabelText('Valor da locação (R$) *'), '500')
    await userEvent.selectOptions(await within(dialog).findByLabelText('Proprietária *'), '__nova')
    await userEvent.type(within(dialog).getByLabelText('Nome da proprietária *'), 'Lívia Torres')
    await userEvent.type(within(dialog).getByLabelText('% da amiga (Pix) *'), '35')
    expect(within(dialog).queryByLabelText('Custo de aquisição (R$)')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Cadastrar peça' }))
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/preview\/acervo\/pa-/))
    expect(await screen.findByText(/Peça de/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Lívia Torres' })).toBeInTheDocument()
  })
})
