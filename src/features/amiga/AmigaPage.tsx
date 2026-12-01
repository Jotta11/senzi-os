import { useMemo, useState, type CSSProperties } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { usePermissions } from '@/auth/usePermissions'
import { useAmigaReport } from '@/data/hooks-amiga'
import { GARMENT_STATE } from '@/data/labels'
import { RESERVATION_STATE } from '@/data/labels-ops'
import type { PaGarmentReport, PaOwner } from '@/data/types'
import { PA_MIN_DAYS, paGarmentTotals, paSharePercent, splitRevenue, sumTotals, type PaTotals } from '@/domain/amiga'
import { addDays, brl, dateBR, maskCPF, maskPhone, normalize } from '@/lib/format'
import { useAppHref } from '@/shell/appPath'
import { SectionNav } from '@/shell/SectionNav'
import { Badge, Button, Chips, EmptyState, Icon, SearchInput, Silhouette, buttonClass, type ChipOption } from '@/ui'
import { GarmentForm } from '../acervo/GarmentForm'
import { OwnerModal } from './OwnerModal'
import '../acervo/acervo.css'
import './amiga.css'

const pctTxt = (n: number) => `${n.toLocaleString('pt-BR')}%`
const money = (n: number) => brl(n, { cents: false })

/**
 * Aba Peguei da Amiga (Acervo › Peguei da Amiga): resumo do programa, proprietárias com as peças delas, ficha e
 * histórico de locações de cada peça, e quanto cada uma gerou (total, Senzi, amiga). Os valores são calculados na
 * hora a partir das reservas realizadas — acompanham as locações sem nada a lançar. Valores só com `acervo.cost`.
 * `?dona=<id>` filtra uma proprietária (link da ficha da peça); `?q=` busca por nome, código ou proprietária.
 */
export function AmigaPage() {
  const { can } = usePermissions()
  const canCost = can('acervo.cost')
  const canOwner = can('acervo.create') || can('acervo.edit')
  const href = useAppHref()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const report = useAmigaReport()
  const [dialog, setDialog] = useState<{ kind: 'owner'; owner?: PaOwner } | { kind: 'garment' } | null>(null)

  const q = params.get('q') ?? ''
  const dona = params.get('dona') ?? ''
  const setParam = (k: string, v: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (v) next.set(k, v)
        else next.delete(k)
        return next
      },
      { replace: true },
    )

  const data = report.data
  const byOwner = useMemo(() => {
    const m = new Map<string, PaGarmentReport[]>()
    for (const r of data?.garments ?? []) {
      const id = r.garment.amiga?.ownerId ?? ''
      m.set(id, [...(m.get(id) ?? []), r])
    }
    return m
  }, [data])

  const nq = normalize(q)
  const owners = (data?.owners ?? [])
    .filter((o) => !dona || o.id === dona)
    .map((o) => {
      const all = byOwner.get(o.id) ?? []
      const ownerHit = !nq || normalize(o.fullName).includes(nq)
      const pieces = ownerHit ? all : all.filter((r) => [r.garment.code, r.garment.name].some((s) => normalize(s).includes(nq)))
      return { owner: o, pieces, all }
    })
    .filter((x) => !nq || x.pieces.length > 0 || normalize(x.owner.fullName).includes(nq))

  const allTotals = sumTotals((data?.garments ?? []).map(paGarmentTotals))
  const active = (data?.garments ?? []).filter((r) => r.garment.state !== 'baixado').length

  const ownerOptions: ChipOption<string>[] = [{ value: '', label: 'Todas' }, ...(data?.owners ?? []).map((o) => ({ value: o.id, label: o.fullName.split(' ')[0]!, count: byOwner.get(o.id)?.length ?? 0 }))]

  return (
    <div className="ac-page">
      <header className="ac-head">
        <div className="ac-title">
          <h1 className="display">Peguei da Amiga</h1>
          <p className="ac-sub">
            {data
              ? `${active} ${active === 1 ? 'peça ativa' : 'peças ativas'} · ${data.owners.length} ${data.owners.length === 1 ? 'proprietária' : 'proprietárias'}`
              : ' '}
          </p>
        </div>
        <div className="ac-actions">
          {canOwner && (
            <Button icon="usuarioMais" onClick={() => setDialog({ kind: 'owner' })}>
              Nova proprietária
            </Button>
          )}
          {can('acervo.create') && (
            <Button variant="primary" icon="plus" onClick={() => setDialog({ kind: 'garment' })}>
              Nova peça PA
            </Button>
          )}
        </div>
      </header>
      <SectionNav section="/acervo" label="Seções do Acervo" />

      <div className="ac-body">
        {canCost && (
          <dl className="pa-tiles" aria-busy={!data || undefined}>
            <Tile label="Receita gerada" value={data ? money(allTotals.revenue) : '—'} note={`${allTotals.rentals} ${allTotals.rentals === 1 ? 'locação realizada' : 'locações realizadas'}`} />
            <Tile label="Ficou para a Senzi" value={data ? money(allTotals.senzi) : '—'} note={allTotals.revenue ? `${pctTxt(Math.round((allTotals.senzi / allTotals.revenue) * 1000) / 10)} da receita` : 'sem locações ainda'} />
            <Tile label="Ficou para as amigas" value={data ? money(allTotals.owner) : '—'} note="repasse ou crédito, conforme a peça" />
            <Tile label="Locações previstas" value={data ? String(allTotals.upcoming) : '—'} note="confirmadas, ainda não realizadas" />
          </dl>
        )}

        <section className="card ac-filters" aria-label="Filtros do Peguei da Amiga">
          <div className="ac-search-row">
            <SearchInput value={q} onChange={(v) => setParam('q', v.trim() || null)} label="Buscar" placeholder="Buscar por proprietária, código ou nome da peça…" />
          </div>
          {(data?.owners.length ?? 0) > 1 && (
            <div className="ac-chip-row">
              <span className="ac-chip-l" aria-hidden="true">
                Proprietária
              </span>
              <Chips label="Proprietária" options={ownerOptions} value={dona} onChange={(v) => setParam('dona', v || null)} />
            </div>
          )}
        </section>

        {!data ? (
          <section className="card gp-skel-card" aria-busy="true" style={{ minHeight: 160 }} />
        ) : data.owners.length === 0 ? (
          <section className="card">
            <EmptyState
              icon="coracao"
              title="Nenhuma proprietária ainda"
              description="Cadastre uma peça do Peguei da Amiga (ou a proprietária) para começar. Cada peça tem o percentual acordado com a dona."
              action={
                can('acervo.create') ? (
                  <Button variant="primary" icon="plus" onClick={() => setDialog({ kind: 'garment' })}>
                    Nova peça PA
                  </Button>
                ) : undefined
              }
            />
          </section>
        ) : owners.length === 0 ? (
          <section className="card">
            <EmptyState title="Nada encontrado" description="Ajuste a busca ou o filtro de proprietária." />
          </section>
        ) : (
          owners.map(({ owner, pieces, all }) => (
            <OwnerCard key={owner.id} owner={owner} pieces={pieces} totals={sumTotals(all.map(paGarmentTotals))} canCost={canCost} canEdit={canOwner} onEdit={() => setDialog({ kind: 'owner', owner })} />
          ))
        )}
      </div>

      <OwnerModal open={dialog?.kind === 'owner'} owner={dialog?.kind === 'owner' ? dialog.owner : undefined} onClose={() => setDialog(null)} />
      <GarmentForm
        open={dialog?.kind === 'garment'}
        group="vestidos"
        defaultAcervo="amiga"
        onClose={() => setDialog(null)}
        onCreated={(g) => navigate(href(`/acervo/${g.id}`))}
      />
    </div>
  )
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="display">{value}</dd>
      <dd className="pa-tile-note">{note}</dd>
    </div>
  )
}

function OwnerCard({
  owner: o,
  pieces,
  totals,
  canCost,
  canEdit,
  onEdit,
}: {
  owner: PaOwner
  pieces: PaGarmentReport[]
  totals: PaTotals
  canCost: boolean
  canEdit: boolean
  onEdit(): void
}) {
  const href = useAppHref()
  const meta = [o.phone && maskPhone(o.phone), o.cpf && `CPF ${maskCPF(o.cpf)}`, o.pixKey && `Pix ${o.pixKey}`].filter(Boolean)
  return (
    <section className="card pa-owner" aria-label={`Proprietária ${o.fullName}`}>
      <header className="pa-owner-h">
        <div className="pa-owner-id">
          <h2 className="display">{o.fullName}</h2>
          <span className="pa-owner-meta">
            {meta.length ? meta.map((m) => <span key={m as string}>{m}</span>) : <span>Sem contato cadastrado</span>}
          </span>
        </div>
        {canCost && (
          <dl className="pa-owner-sum">
            <div>
              <dt>Peças</dt>
              <dd>{pieces.length}</dd>
            </div>
            <div>
              <dt>Gerou</dt>
              <dd>{money(totals.revenue)}</dd>
            </div>
            <div>
              <dt>Senzi</dt>
              <dd>{money(totals.senzi)}</dd>
            </div>
            <div>
              <dt>Amiga</dt>
              <dd>{money(totals.owner)}</dd>
            </div>
          </dl>
        )}
        <div className="pa-owner-actions">
          {canEdit && (
            <Button size="sm" icon="editar" onClick={onEdit}>
              Editar
            </Button>
          )}
          <Link to={href(`/acervo/amiga/contrato/${o.id}`)} className={buttonClass('secondary', 'sm')}>
            <Icon name="doc" size={14} /> Gerar contrato
          </Link>
        </div>
      </header>
      {pieces.length === 0 ? (
        <p className="card-b muted tiny" style={{ margin: 0 }}>
          Nenhuma peça cadastrada para ela ainda.
        </p>
      ) : (
        <ul className="pa-pieces">
          {pieces.map((r) => (
            <PieceRow key={r.garment.id} report={r} canCost={canCost} />
          ))}
        </ul>
      )}
    </section>
  )
}

function PieceRow({ report: r, canCost }: { report: PaGarmentReport; canCost: boolean }) {
  const [open, setOpen] = useState(false)
  const href = useAppHref()
  const g = r.garment
  const a = g.amiga!
  const pct = paSharePercent(a)
  const t = paGarmentTotals(r)
  const st = GARMENT_STATE[g.state]
  const cover = g.photos.find((p) => p.isCover) ?? g.photos[0]
  const detailId = `pa-d-${g.id}`
  return (
    <li className="pa-piece" data-open={open}>
      <button type="button" aria-expanded={open} aria-controls={detailId} onClick={() => setOpen((x) => !x)}>
        <span className="pa-thumb" style={{ '--tint': g.colorHex } as CSSProperties}>
          {cover ? <img src={cover.url} alt="" loading="lazy" /> : <Silhouette categorySlug={g.categorySlug} style={g.style} length={g.length} colorHex={g.colorHex} />}
        </span>
        <span className="pa-piece-nm">
          <b>{g.name}</b>
          <span className="mono">
            {g.code} · <Badge tone={st.tone}>{st.label}</Badge>
          </span>
        </span>
        <span className="pa-num">
          <small>Amiga</small>
          <b>
            {pctTxt(pct)} <span className="tiny muted">{a.payoutMode === 'credito' ? 'crédito' : 'Pix'}</span>
          </b>
        </span>
        <span className="pa-num pa-opt">
          <small>Locações</small>
          <b>{t.rentals}</b>
        </span>
        <span className="pa-num pa-opt">
          <small>Gerou</small>
          <b>{canCost ? money(t.revenue) : '—'}</b>
        </span>
        <span className="pa-num pa-opt">
          <small>Senzi · Amiga</small>
          <b>{canCost ? `${money(t.senzi)} · ${money(t.owner)}` : '—'}</b>
        </span>
        <Icon name="chevron" size={14} className="pa-chev" />
      </button>
      {open && (
        <div className="pa-detail" id={detailId}>
          <div>
            <h4>Cadastro</h4>
            <dl className="pa-kv">
              <KV k="Proprietária" v={a.ownerName} />
              <KV k="Categoria" v={g.categoryName} />
              <KV k="Marca" v={g.brandName ?? '—'} />
              <KV k="Tamanho" v={`${g.labelSize} (${g.sizeEquiv})`} />
              <KV k="Cor" v={g.colorPrimary} />
              <KV k="Locação" v={brl(g.rentalPrice)} />
              <KV k="% Pix" v={pctTxt(a.percent)} />
              <KV k="% Crédito Senzi" v={a.creditPercent == null ? '—' : pctTxt(a.creditPercent)} />
              <KV k="Modalidade" v={a.payoutMode === 'credito' ? 'Crédito Senzi' : 'Repasse via Pix'} />
              <KV k="Entrada" v={a.entryDate ? dateBR(a.entryDate) : '—'} />
              <KV k="Permanência mínima" v={a.entryDate ? `até ${dateBR(addDays(a.entryDate, PA_MIN_DAYS))}` : '—'} />
              <KV k="Valor de referência" v={a.referenceValue == null ? '—' : brl(a.referenceValue)} />
            </dl>
            <p style={{ margin: '10px 0 0' }}>
              <Link to={href(`/acervo/${g.id}`)} className="tiny">
                Abrir ficha da peça →
              </Link>
            </p>
          </div>
          <div>
            <h4>Histórico de locações</h4>
            {r.rentals.length === 0 ? (
              <p className="muted tiny" style={{ margin: 0 }}>
                Nenhuma locação ainda.
              </p>
            ) : (
              <table className="pa-rentals">
                <thead>
                  <tr>
                    <th>Reserva</th>
                    <th>Período</th>
                    <th>Situação</th>
                    {canCost && <th className="r">Líquido</th>}
                    {canCost && <th className="r">Senzi</th>}
                    {canCost && <th className="r">Amiga</th>}
                  </tr>
                </thead>
                <tbody>
                  {r.rentals.map((x) => {
                    const s = x.counted && x.revenue != null ? splitRevenue(x.revenue, pct) : null
                    return (
                      <tr key={x.itemId} data-counted={x.counted}>
                        <td>
                          <Link to={href(`/reservas/${x.reservationId}`)} className="mono">
                            {x.reservationCode}
                          </Link>
                          <div className="tiny muted">{x.customerName}</div>
                        </td>
                        <td>
                          {dateBR(x.pickupDate).slice(0, 5)} – {dateBR(x.returnDueDate)}
                        </td>
                        <td>{x.counted ? RESERVATION_STATE[x.state].label : `Prevista · ${RESERVATION_STATE[x.state].label.toLowerCase()}`}</td>
                        {canCost && <td className="r">{x.revenue == null ? '—' : brl(x.revenue)}</td>}
                        {canCost && <td className="r">{s ? brl(s.senzi) : '—'}</td>}
                        {canCost && <td className="r">{s ? brl(s.owner) : '—'}</td>}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
            {canCost && t.upcoming > 0 && (
              <p className="tiny muted" style={{ margin: '8px 0 0' }}>
                Locações previstas entram nos valores quando a peça for retirada.
              </p>
            )}
          </div>
        </div>
      )}
    </li>
  )
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  )
}
