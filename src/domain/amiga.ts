/**
 * Peguei da Amiga: divisão da receita entre a Senzi e a proprietária, resumo por peça/proprietária e o texto do
 * contrato de cessão (modelo "Contrato - Peguei da Amiga - Senzi Club.docx", com os dados do sistema preenchidos).
 * Sem imports de navegador: usado pela fonte em memória, pelo adaptador do banco e pelas telas.
 */
import type { Garment, GarmentAmiga, PaGarmentReport, PaOwner, PaRental } from '@/data/types'
import { addDays, brl, dateBR, maskCPF, maskPhone } from '@/lib/format'
import { dataExtenso } from '@/lib/extenso'
import { round2 } from './money'
import { STORE } from './store'

/** Representante da Senzi no contrato Peguei da Amiga. */
export const PA_REPRESENTANTE = 'ANA CLARA BARROS BRITO LOPES DE ARAUJO'
/** Permanência mínima da peça no programa (contrato, cláusula 11). */
export const PA_MIN_DAYS = 90

/** Percentual que vale para a amiga: o da modalidade escolhida (Crédito Senzi, se acordado; senão Pix). */
export function paSharePercent(a: Pick<GarmentAmiga, 'percent' | 'creditPercent' | 'payoutMode'>): number {
  return a.payoutMode === 'credito' && a.creditPercent != null ? a.creditPercent : a.percent
}

/** Parte da amiga numa receita (arredondada ao centavo); o resto fica com a Senzi. */
export function splitRevenue(revenue: number, percent: number): { owner: number; senzi: number } {
  const owner = round2((revenue * percent) / 100)
  return { owner, senzi: round2(revenue - owner) }
}

export type PaTotals = { rentals: number; upcoming: number; revenue: number; owner: number; senzi: number }

/** Totais de uma peça PA: só as locações realizadas (`counted`) entram nos valores. `null` = sem permissão de ver valores. */
export function paGarmentTotals(r: PaGarmentReport): PaTotals & { hasValues: boolean } {
  const pct = r.garment.amiga ? paSharePercent(r.garment.amiga) : 0
  const counted = r.rentals.filter((x) => x.counted)
  const hasValues = counted.every((x) => x.revenue != null)
  // Divide o total (não locação a locação): bate com a faixa da ficha da peça, sem diferença de centavos.
  const revenue = round2(counted.reduce((s, x) => s + (x.revenue ?? 0), 0))
  const split = splitRevenue(revenue, pct)
  return {
    rentals: counted.length,
    upcoming: r.rentals.length - counted.length,
    revenue,
    owner: split.owner,
    senzi: split.senzi,
    hasValues,
  }
}

/** Soma de totais (por proprietária ou geral). */
export function sumTotals(list: PaTotals[]): PaTotals {
  return list.reduce(
    (s, t) => ({
      rentals: s.rentals + t.rentals,
      upcoming: s.upcoming + t.upcoming,
      revenue: round2(s.revenue + t.revenue),
      owner: round2(s.owner + t.owner),
      senzi: round2(s.senzi + t.senzi),
    }),
    { rentals: 0, upcoming: 0, revenue: 0, owner: 0, senzi: 0 },
  )
}

/** Locações da peça, da mais recente para a mais antiga. */
export const sortRentals = (list: PaRental[]): PaRental[] =>
  [...list].sort((a, b) => b.pickupDate.localeCompare(a.pickupDate) || b.reservationCode.localeCompare(a.reservationCode))

/* ------------------------------------------------------------------ contrato */

const BLANK = '__________________________'
const fill = (v: string | null | undefined, blank = BLANK) => (v && v.trim() ? v.trim() : blank)
const money = (v: number | null | undefined) => (v == null ? 'R$ __________' : brl(v))
const pct = (v: number | null | undefined) => (v == null ? '______%' : `${String(v).replace('.', ',')}%`)

/** Descrição curta da peça para o Quadro-Resumo (categoria, tecido, comprimento/estilo). */
function describe(g: Garment): string {
  return [g.categoryName, g.fabric, g.style].filter((s) => s && s.trim() && s !== '—').join(' · ')
}

/**
 * Texto do contrato Peguei da Amiga entre a Senzi e a proprietária, com um Quadro-Resumo por peça escolhida.
 * Uma linha = um parágrafo (mesmo formato do contrato de locação, renderizado por `ContractBody`).
 * Campos que o sistema não guarda (ano e valor de aquisição, valor de mercado) saem em branco para preencher à mão.
 */
export function amigaContractText(owner: PaOwner, garments: Garment[], today: string): string {
  const L: string[] = []
  L.push('INSTRUMENTO PARTICULAR DE CESSÃO TEMPORÁRIA DE PEÇA PARA EXPLORAÇÃO COMERCIAL POR LOCAÇÃO')
  L.push('PROGRAMA “PEGUEI DA AMIGA” — SENZI CLUB')
  L.push('Pelo presente instrumento particular, de um lado:')
  L.push(
    `CESSIONÁRIA: SENZI CLUB, inscrita no CNPJ sob nº ${STORE.cnpj}, com sede na 305 Sul, Avenida LO-5, Lote 4, Sala 1, CEP 77015-438, Palmas – TO, neste ato representada por ${PA_REPRESENTANTE}, doravante denominada CESSIONÁRIA ou SENZI;`,
  )
  L.push('E, de outro:')
  L.push(
    `CEDENTE: ${owner.fullName.toUpperCase()}, CPF nº ${owner.cpf ? maskCPF(owner.cpf) : '[●]'}, RG nº ${fill(owner.rg, '[●]')}, telefone ${owner.phone ? maskPhone(owner.phone) : '[●]'}, e-mail ${fill(owner.email, '[●]')}, residente à ${fill(owner.address, '[ENDEREÇO COMPLETO]')}, doravante denominada CEDENTE;`,
  )
  L.push('Celebram o presente instrumento referente ao Programa PEGUEI DA AMIGA, mediante as cláusulas seguintes.')
  L.push('')

  garments.forEach((g, i) => {
    const a = g.amiga
    L.push(garments.length > 1 ? `QUADRO-RESUMO DA PEÇA ${i + 1} DE ${garments.length}` : 'QUADRO-RESUMO DA PEÇA')
    L.push(`Código Senzi: ${g.code}`)
    L.push(`Cedente (proprietária): ${owner.fullName}`)
    L.push(`Marca: ${fill(g.brandName)}`)
    L.push(`Modelo: ${g.name}`)
    L.push(`Descrição: ${fill(describe(g))}`)
    L.push(`Tamanho: ${g.labelSize}${g.sizeEquiv && g.sizeEquiv !== g.labelSize ? ` (${g.sizeEquiv})` : ''}`)
    L.push(`Cor: ${fill(g.colorPrimary)}`)
    L.push(`Ano aproximado de aquisição: ${BLANK}`)
    L.push('Valor de aquisição informado: R$ __________')
    L.push('Valor de mercado estimado: R$ __________')
    L.push(`Valor de referência patrimonial acordado: ${money(a?.referenceValue)}`)
    L.push(`Preço inicial de locação Senzi: ${brl(g.rentalPrice)}`)
    L.push('Faixa de repasse e percentual acordado:')
    L.push(`• Repasse via Pix: ${pct(a?.percent)}`)
    L.push(`• Crédito Senzi: ${pct(a?.creditPercent)}`)
    L.push('Modalidade escolhida:')
    L.push(`(${a?.payoutMode === 'pix' ? 'X' : ' '}) PIX / REPASSE FINANCEIRO`)
    L.push(`(${a?.payoutMode === 'credito' ? 'X' : ' '}) CRÉDITO SENZI`)
    L.push(`Data de entrada: ${a?.entryDate ? dateBR(a.entryDate) : '____/____/________'}`)
    L.push(`Permanência mínima até: ${a?.entryDate ? dateBR(addDays(a.entryDate, PA_MIN_DAYS)) : '____/____/________'}`)
    L.push('')
  })

  L.push(...CLAUSES(owner))
  L.push('')
  L.push(`Palmas – Tocantins, ${dataExtenso(today)}.`)
  L.push('')
  L.push('SENZI CLUB — CESSIONÁRIA')
  L.push(`CNPJ: ${STORE.cnpj}`)
  L.push(`Representante: ${PA_REPRESENTANTE}`)
  L.push('Assinatura: ______________________________________')
  L.push('')
  L.push('PROPRIETÁRIA DA PEÇA — CEDENTE')
  L.push(`Nome: ${owner.fullName}`)
  L.push(`CPF: ${owner.cpf ? maskCPF(owner.cpf) : '____________________________________________'}`)
  L.push('Assinatura: ______________________________________')
  return L.join('\n')
}

/** Cláusulas 1–24 do modelo (texto integral; só a chave Pix vem do cadastro). */
function CLAUSES(owner: PaOwner): string[] {
  return `CLÁUSULA 1 — DO PROGRAMA PEGUEI DA AMIGA
1.1. O Programa Peguei da Amiga permite que proprietárias de vestidos, roupas de festa e acessórios disponibilizem temporariamente suas peças à SENZI para exposição, divulgação e exploração comercial mediante locação a clientes.
1.2. A finalidade do programa é permitir a circulação econômica de peças pertencentes à CEDENTE mediante estrutura comercial, curadoria, atendimento e gestão operacional realizadas pela SENZI.
CLÁUSULA 2 — DA PROPRIEDADE DA PEÇA
2.1. A CEDENTE declara, sob sua responsabilidade, ser legítima proprietária da peça identificada no Quadro-Resumo e possuir plena capacidade para disponibilizá-la à SENZI.
2.2. A entrega da peça:
I — não constitui venda;
II — não constitui doação;
III — não transfere sua propriedade à SENZI;
IV — não confere à SENZI autorização para aliená-la, salvo instrumento específico posterior.
2.3. A propriedade permanecerá com a CEDENTE durante toda a participação no programa.
CLÁUSULA 3 — DA ENTREGA E VISTORIA
3.1. No recebimento da peça, a SENZI realizará cadastro e vistoria de entrada.
3.2. Serão registrados, sempre que possível:
I — estado geral;
II — tecido;
III — bordados e aplicações;
IV — barra;
V — fechamento;
VI — sinais de uso;
VII — manchas ou avarias preexistentes;
VIII — acessórios integrantes;
IX — registro fotográfico.
3.3. O relatório de entrada e as fotografias passarão a integrar este instrumento.
CLÁUSULA 4 — DA AUTORIZAÇÃO COMERCIAL
4.1. Durante a vigência deste contrato, a CEDENTE autoriza expressamente a SENZI a:
I — manter a peça em seu acervo;
II — expô-la na loja;
III — permitir sua experimentação por potenciais clientes;
IV — fotografá-la;
V — divulgar imagens da peça em catálogo, site, redes sociais e materiais comerciais;
VI — oferecer a peça para locação;
VII — celebrar contratos de locação com clientes;
VIII — receber os pagamentos correspondentes;
IX — organizar retirada e devolução;
X — providenciar higienização e manutenção ordinária;
XI — armazenar e transportar a peça quando necessário à operação.
4.2. A SENZI atuará como responsável pela operação comercial perante suas clientes.
CLÁUSULA 5 — DA PRECIFICAÇÃO
5.1. A precificação da locação será realizada pela SENZI com base em critérios comerciais, incluindo:
I — marca;
II — modelo;
III — valor de mercado;
IV — estado de conservação;
V — idade da peça;
VI — procura;
VII — exclusividade;
VIII — sazonalidade;
IX — histórico de locações;
X — posicionamento comercial do acervo.
5.2. O preço inicial será informado à CEDENTE no cadastro.
5.3. A SENZI poderá realizar ajustes comerciais razoáveis no preço de locação, inclusive promoções, desde que preservada a transparência da base utilizada para cálculo do repasse.
CLÁUSULA 6 — DO VALOR DE REFERÊNCIA PATRIMONIAL
6.1. As partes estabelecerão, no momento da entrada, um Valor de Referência Patrimonial para a peça.
6.2. Esse valor não precisa corresponder ao preço histórico de aquisição e deverá considerar, entre outros elementos:
I — marca;
II — tempo de uso;
III — estado de conservação;
IV — valor de mercado atual;
V — depreciação;
VI — disponibilidade de peça equivalente.
6.3. O valor será utilizado como parâmetro em eventual apuração de perda, extravio ou dano irreparável.
6.4. O Valor de Referência não constitui garantia automática de indenização integral, devendo eventual prejuízo ser apurado conforme as circunstâncias concretas.
CLÁUSULA 7 — DA REMUNERAÇÃO DA CEDENTE
7.1. A participação da CEDENTE será calculada sobre o valor líquido efetivamente recebido pela SENZI exclusivamente pela locação da respectiva peça, excluídos valores correspondentes a:
I — estornos;
II — chargebacks;
III — pagamentos posteriormente cancelados;
IV — multas;
V — indenizações;
VI — fretes;
VII — serviços acessórios;
VIII — valores restituídos à cliente.
CLÁUSULA 8 — DAS MODALIDADES PIX E CRÉDITO SENZI
8.1. A CEDENTE poderá optar por:
MODALIDADE A — REPASSE FINANCEIRO
Recebimento do percentual indicado na modalidade Repasse via Pix, mediante transferência para a conta informada.
MODALIDADE B — CRÉDITO SENZI
Conversão do percentual indicado na modalidade Crédito Senzi em crédito para utilização pela própria CEDENTE em futuras locações realizadas junto à SENZI.
8.2. A opção pelo Crédito Senzi concede percentual superior em razão da permanência do valor no ecossistema comercial da SENZI.
8.3. O crédito:
I — será registrado individualmente;
II — poderá ser utilizado em futuras locações, conforme disponibilidade;
III — não constitui depósito bancário ou investimento;
IV — não produzirá juros ou rendimentos;
V — não poderá ser convertido posteriormente em dinheiro pelo percentual majorado.
8.4. Caso a CEDENTE solicite recebimento financeiro antes da efetiva utilização de crédito ainda não consumido, a SENZI poderá recalcular o valor com base no percentual que seria aplicável à modalidade Pix, desde que essa possibilidade seja informada antes da opção.
CLÁUSULA 9 — DA PRESTAÇÃO DE CONTAS
9.1. A SENZI manterá histórico das locações realizadas com a peça.
9.2. A prestação de contas deverá permitir a identificação, no mínimo, de:
I — código da peça;
II — período da locação;
III — valor elegível para repasse;
IV — percentual da CEDENTE;
V — valor devido;
VI — modalidade escolhida;
VII — status do repasse.
9.3. A identidade e os dados pessoais das clientes não precisarão ser fornecidos à CEDENTE, preservando-se sua privacidade e os princípios de proteção de dados.
CLÁUSULA 10 — DO PAGAMENTO
10.1. Na modalidade de repasse financeiro, os valores apurados no mês anterior serão pagos até o 10º (décimo) dia útil do mês subsequente.
10.2. O pagamento será realizado para a chave Pix ou conta indicada pela CEDENTE.
Chave Pix: ${fill(owner.pixKey)}
10.3. A CEDENTE deverá comunicar qualquer alteração dos dados de pagamento.
10.4. Na modalidade Crédito Senzi, o crédito será lançado no cadastro da CEDENTE após a consolidação da respectiva locação.
CLÁUSULA 11 — DA PERMANÊNCIA MÍNIMA
11.1. A peça permanecerá disponibilizada à SENZI por período mínimo inicial de 90 (noventa) dias, contados da data de entrada registrada no Quadro-Resumo.
11.2. Durante o período mínimo, a CEDENTE compromete-se a não solicitar a retirada imotivada da peça, ressalvadas situações excepcionais justificadas e aceitas entre as partes.
11.3. Encerrados os 90 dias, a permanência poderá continuar por prazo indeterminado até manifestação de uma das partes.
CLÁUSULA 12 — DA RETIRADA PELA CEDENTE
12.1. Após o período mínimo, a CEDENTE poderá solicitar a retirada da peça mediante comunicação prévia à SENZI.
12.2. O pedido de retirada não prejudicará locações já reservadas ou confirmadas antes da comunicação.
12.3. Havendo reserva confirmada, a peça permanecerá disponível pelo tempo necessário ao cumprimento da contratação, incluindo retirada, utilização, devolução, higienização e inspeção.
12.4. Após a conclusão das reservas preexistentes, a SENZI disponibilizará a peça para retirada.
CLÁUSULA 13 — DO USO PESSOAL PELA CEDENTE
13.1. A CEDENTE poderá solicitar temporariamente sua própria peça para uso pessoal.
13.2. O atendimento da solicitação dependerá:
I — da inexistência de reserva confirmada;
II — de comunicação prévia;
III — da organização logística com a SENZI.
13.3. Reservas comerciais anteriormente confirmadas terão prioridade.
CLÁUSULA 14 — DA HIGIENIZAÇÃO E CONSERVAÇÃO
14.1. Durante a permanência no programa, a SENZI administrará a higienização ordinária decorrente das locações.
14.2. A SENZI poderá executar ou contratar pequenos serviços necessários à conservação operacional da peça.
14.3. Reparos estruturais, modificações permanentes ou intervenções relevantes deverão, sempre que possível, ser previamente comunicados à CEDENTE.
14.4. Em situação urgente na qual a ausência de intervenção possa agravar substancialmente o dano, a SENZI poderá adotar medidas razoáveis de preservação, documentando a ocorrência.
CLÁUSULA 15 — DAS AVARIAS CAUSADAS DURANTE LOCAÇÕES
15.1. A relação contratual com a cliente locatária será administrada pela SENZI.
15.2. Em caso de dano ocorrido durante uma locação, caberá à SENZI:
I — receber a peça;
II — documentar a ocorrência;
III — avaliar a natureza do dano;
IV — providenciar orçamento ou avaliação técnica quando necessário;
V — tratar diretamente com a cliente responsável;
VI — adotar as providências contratuais cabíveis.
15.3. A CEDENTE não deverá realizar cobrança direta ou abordagem da cliente da SENZI relacionada à ocorrência.
15.4. Sempre que possível, a SENZI buscará primeiramente a restauração da peça.
CLÁUSULA 16 — DO DANO REPARÁVEL
16.1. Havendo dano reparável, a SENZI providenciará avaliação do reparo.
16.2. Após a restauração, a peça retornará ao acervo caso permaneça apta à locação e a relação contratual continue vigente.
16.3. Caso o dano reparado gere perda comercial relevante e objetivamente identificável, a situação será analisada entre SENZI e CEDENTE considerando o estado anterior da peça, sua depreciação e o impacto efetivamente constatado.
CLÁUSULA 17 — DA PERDA, EXTRAVIO OU DANO IRREPARÁVEL
17.1. Havendo perda, extravio ou dano que torne a peça definitivamente imprópria para novas locações, a SENZI comunicará a CEDENTE e apresentará os elementos disponíveis sobre a ocorrência.
17.2. O Valor de Referência Patrimonial estabelecido na entrada servirá como parâmetro para apuração da recomposição econômica.
17.3. A apuração considerará:
I — estado anterior da peça;
II — depreciação;
III — histórico de utilização;
IV — possibilidade de reparação;
V — eventual valor recuperável;
VI — indenizações efetivamente obtidas do responsável pelo dano;
VII — demais circunstâncias relevantes.
17.4. Eventual recomposição deverá evitar tanto prejuízo injustificado à CEDENTE quanto enriquecimento sem causa.
CLÁUSULA 18 — DA AUSÊNCIA DE GARANTIA DE RENTABILIDADE
18.1. A CEDENTE declara ciência de que a SENZI não garante quantidade mínima de locações, faturamento, rentabilidade ou prazo para que a peça seja locada.
18.2. O resultado comercial dependerá da procura, tamanho, modelo, sazonalidade, estado, preço, perfil das clientes e demais fatores de mercado.
18.3. A ausência de locações durante determinado período não caracteriza inadimplemento da SENZI.
CLÁUSULA 19 — DA CURADORIA E PERMANÊNCIA COMERCIAL
19.1. A SENZI poderá periodicamente reavaliar a adequação da peça ao acervo.
19.2. Poderão ser considerados:
I — estado de conservação;
II — procura;
III — desempenho comercial;
IV — atualidade do modelo;
V — adequação ao posicionamento da marca;
VI — espaço físico e estratégia de curadoria.
19.3. Caso a SENZI decida descontinuar a peça do programa, comunicará a CEDENTE para organizar sua retirada, respeitadas reservas já confirmadas.
CLÁUSULA 20 — DOS DADOS PESSOAIS
20.1. Os dados pessoais da CEDENTE poderão ser tratados pela SENZI para:
I — execução deste contrato;
II — identificação cadastral;
III — prestação de contas;
IV — pagamentos;
V — cumprimento de obrigações legais;
VI — prevenção a fraudes;
VII — exercício regular de direitos.
20.2. A SENZI adotará medidas razoáveis para preservar a segurança das informações sob sua responsabilidade.
20.3. Dados pessoais das clientes não serão compartilhados com a CEDENTE salvo quando houver fundamento jurídico adequado para tanto.
CLÁUSULA 21 — DAS COMUNICAÇÕES
21.1. Comunicações relacionadas ao presente contrato poderão ocorrer por e-mail, WhatsApp ou pelo sistema eletrônico utilizado pela SENZI.
21.2. A CEDENTE deverá manter seus dados atualizados.
CLÁUSULA 22 — DO ENCERRAMENTO
22.1. Encerrado o período mínimo de 90 dias, qualquer das partes poderá manifestar interesse em encerrar a participação da peça no programa.
22.2. Permanecerão exigíveis as obrigações relativas:
I — a reservas já confirmadas;
II — a repasses pendentes;
III — a danos em apuração;
IV — a créditos existentes;
V — à prestação de contas.
22.3. A retirada física da peça será registrada no sistema ou em Termo de Devolução.
22.4. A CEDENTE deverá conferir a peça no momento da retirada e registrar eventual divergência identificável.
CLÁUSULA 23 — DAS DISPOSIÇÕES GERAIS
23.1. O presente instrumento, seu Quadro-Resumo, Ficha da Peça, Vistoria, registros fotográficos e histórico de movimentações constituem conjunto contratual único.
23.2. A tolerância de uma parte em relação à outra não importará renúncia definitiva a direito.
23.3. Eventual invalidade de uma disposição não prejudicará automaticamente as demais cláusulas, que permanecerão vigentes naquilo que puderem ser preservadas.
23.4. As partes buscarão solução consensual para eventuais divergências antes da adoção de medidas judiciais, sem prejuízo do direito de acesso ao Poder Judiciário.
CLÁUSULA 24 — DA ACEITAÇÃO
24.1. A CEDENTE declara ter recebido oportunidade de conhecer previamente:
I — a avaliação da peça;
II — seu Valor de Referência Patrimonial;
III — o preço inicial de locação;
IV — seu percentual de participação;
V — a modalidade de recebimento escolhida;
VI — a permanência mínima de 90 dias;
VII — as regras de retirada;
VIII — as condições relativas a avarias, perda e extravio.
E, estando de acordo, as partes assinam.`.split('\n')
}
