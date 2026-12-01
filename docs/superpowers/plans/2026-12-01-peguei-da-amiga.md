# Peguei da Amiga (PA) — 2026-12-01

Pedido: acervo SZ/PA no cadastro da peça, aba exclusiva Peguei da Amiga com valores automáticos, e contrato PA
gerado com os dados do sistema (modelo `Contrato - Peguei da Amiga - Senzi Club.docx`).

## O que foi feito

- **Cadastro da peça**: seletor "Acervo: Senzi (SZ) / Peguei da Amiga (PA)". Em PA: proprietária (escolher ou
  cadastrar na hora), % da amiga (Pix), % em Crédito Senzi (opcional), modalidade, data de entrada e valor de
  referência patrimonial. Peça PA não tem custo de aquisição (o campo some e nenhuma conta "Compra da peça" é lançada).
- **Código**: peça PA ganha código `PA-0001`, `PA-0002`…; trocar o acervo na edição troca o prefixo.
- **Aba Acervo › Peguei da Amiga** (`/acervo/amiga`): resumo (receita gerada, Senzi, amigas, locações previstas),
  uma seção por proprietária com as peças; cada peça abre cadastro + histórico de locações (líquido, Senzi, amiga).
- **Contrato PA** (`/acervo/amiga/contrato/:ownerId`, botão "Gerar contrato" na proprietária): texto integral do
  modelo com proprietária, peças (um Quadro-Resumo por peça marcada) e percentuais preenchidos; edição do texto antes
  de imprimir/salvar PDF.
- **Ficha da peça PA**: aviso com a proprietária e o percentual; faixa de números mostra Receita, Senzi e Amiga.
- Banco: migration `20261201000100_peguei_da_amiga.sql` (tabela `pa_owner`, colunas `pa_*` em `garment`,
  RPCs `list_pa_owners`, `create_pa_owner`, `update_pa_owner`, `amiga_report`).

## Decisões (para o João conferir)

1. **Base do cálculo**: líquido de cada locação realizada da peça (reserva retirada em diante; sem rascunho,
   cancelada, no-show, item cancelado/não entregue). Reservas só confirmadas aparecem como "previstas" e entram nos
   valores quando a peça é retirada. Multas e caução não entram (contrato, cláusula 7).
2. **Percentual que vale**: o da modalidade escolhida — Crédito Senzi (se acordado) ou Pix.
3. **Percentual atual vale para todo o histórico**: se o percentual da peça mudar, os valores passados são recalculados.
   Se precisarem de percentual "congelado" por locação, dá para gravar na hora da retirada.
4. **Valores só com a permissão "Ver custo de aquisição e economia da peça"** (`acervo.cost`), como a economia da peça.
   A aba em si aparece para quem vê o acervo.
5. **Contrato**: um contrato por proprietária, com as peças marcadas. Ano/valor de aquisição e valor de mercado não
   ficam no sistema e saem em branco (ou edite o texto na tela). A edição vale só para aquela impressão (não é salva).
6. **"Duas opções de contrato"**: o contrato de locação continua na reserva (aba Contrato); o contrato Peguei da Amiga
   fica na aba Peguei da Amiga (por proprietária).
7. **Repasse/pagamento à amiga não é lançado no Financeiro** (nem controle de "repassado / pendente"). Fica como
   próximo passo, se quiserem.
8. Prévia (modo demo): Ostuni, Toscana (Camila) e Lecce (Marina) viraram peças PA.

## Antes do deploy

Aplicar a migration no Supabase **antes** de publicar o front (a aba chama `amiga_report`).
