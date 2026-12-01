import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAmigaReport } from '@/data/hooks-amiga'
import { amigaContractText } from '@/domain/amiga'
import { STORE } from '@/domain/store'
import { useToday } from '@/lib/useToday'
import { useAppHref } from '@/shell/appPath'
import { Button, EmptyState, Icon, Logo } from '@/ui'
import { ContractBody } from '../reservas/ContractBody'
import '../reservas/print/print.css'
import './amiga.css'

/**
 * `/acervo/amiga/contrato/:ownerId` — contrato Peguei da Amiga (Senzi × proprietária) em folha A4. Puxa os dados da
 * proprietária e das peças PA dela, com os percentuais cadastrados (um Quadro-Resumo por peça marcada). Dá para
 * desmarcar peças e ajustar o texto antes de imprimir/salvar em PDF; o ajuste vale só para esta impressão.
 */
export function AmigaContractPrint() {
  const { ownerId } = useParams()
  const report = useAmigaReport()
  const href = useAppHref()
  const today = useToday()
  const owner = report.data?.owners.find((o) => o.id === ownerId)
  const garments = useMemo(
    () => (report.data?.garments ?? []).map((r) => r.garment).filter((g) => g.amiga?.ownerId === ownerId),
    [report.data, ownerId],
  )
  // por padrão, as peças que ainda estão no acervo (baixadas ficam desmarcadas)
  const [picked, setPicked] = useState<Set<string> | null>(null)
  const chosen = picked ?? new Set(garments.filter((g) => g.state !== 'baixado').map((g) => g.id))
  const [edited, setEdited] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)

  if (report.isPending) return <div className="pr-page" aria-busy="true" />
  if (!owner) {
    return (
      <div className="pr-page">
        <section className="card">
          <EmptyState
            icon="doc"
            title="Proprietária não encontrada"
            description="Não há contrato para este link."
            action={
              <Link to={href('/acervo/amiga')} className="btn">
                Voltar ao Peguei da Amiga
              </Link>
            }
          />
        </section>
      </div>
    )
  }

  const selected = garments.filter((g) => chosen.has(g.id))
  const generated = amigaContractText(owner, selected, today)
  const text = edited ?? generated
  const toggle = (id: string) => {
    const next = new Set(chosen)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setPicked(next)
    setEdited(null)
  }

  return (
    <div className="pr-page pr-doc">
      <div className="pr-bar no-print">
        <Link to={href(`/acervo/amiga?dona=${owner.id}`)} className="gp-back">
          <Icon name="chevronL" size={13} /> Peguei da Amiga
        </Link>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button icon="editar" onClick={() => setEditing((x) => !x)} aria-pressed={editing}>
            {editing ? 'Ver documento' : 'Editar texto'}
          </Button>
          <Button variant="primary" icon="doc" onClick={() => window.print()} disabled={selected.length === 0}>
            Imprimir / salvar PDF
          </Button>
        </div>
      </div>

      <section className="card card-b pa-ct-pick no-print" aria-label="Peças do contrato">
        <b>Contrato Peguei da Amiga · {owner.fullName}</b>
        {garments.length === 0 ? (
          <span className="muted tiny">Ela ainda não tem peças cadastradas no Peguei da Amiga. Cadastre a peça (acervo PA) antes de gerar o contrato.</span>
        ) : (
          <>
            <span className="muted tiny">Marque as peças que entram neste contrato (um Quadro-Resumo por peça):</span>
            <ul>
              {garments.map((g) => (
                <li key={g.id}>
                  <label>
                    <input type="checkbox" checked={chosen.has(g.id)} onChange={() => toggle(g.id)} />
                    <span className="mono tiny">{g.code}</span> {g.name}
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
        {edited != null && (
          <span className="tiny">
            Texto ajustado à mão.{' '}
            <Button size="sm" variant="ghost" onClick={() => setEdited(null)}>
              Voltar ao texto gerado
            </Button>
          </span>
        )}
        <span className="tiny muted">Ano e valor de aquisição e valor de mercado não ficam no sistema: saem em branco para preencher à mão (ou edite o texto).</span>
      </section>

      {editing ? (
        <textarea className="pa-ct-edit no-print" aria-label="Texto do contrato" value={text} onChange={(e) => setEdited(e.target.value)} />
      ) : (
        <article className="pr-sheet">
          <header className="pr-head">
            <Logo className="pr-logo" />
            <p className="pr-store">
              {STORE.name}
              <br />
              CNPJ {STORE.cnpj}
              <br />
              {STORE.address}
            </p>
          </header>
          {selected.length === 0 ? <p className="pr-empty">Marque ao menos uma peça.</p> : <ContractBody text={text} className="pr-contract" />}
          <footer className="pr-foot">Contrato Peguei da Amiga · {owner.fullName} · Senzi Club</footer>
        </article>
      )}
    </div>
  )
}
