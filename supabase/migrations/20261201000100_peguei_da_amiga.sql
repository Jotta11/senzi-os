-- =====================================================================
-- Peguei da Amiga (PA): peças de proprietárias ("amigas") que a Senzi aluga e divide a receita.
--
-- * Cada peça pertence ao acervo da Senzi (código SZ-) ou ao Peguei da Amiga (código PA-). Mudar o acervo
--   na edição troca o prefixo do código (próximo número da sequência do novo prefixo).
-- * Peça PA tem proprietária (`pa_owner`), percentual da amiga (Pix), percentual em Crédito Senzi (opcional),
--   modalidade escolhida, data de entrada e valor de referência patrimonial — tudo acordado peça a peça.
-- * Peça PA não tem custo de aquisição (a Senzi não comprou): o custo é apagado e create_garment não lança
--   a conta "Compra da peça".
-- * amiga_report(): proprietárias + peças PA com o histórico de locações; o líquido de cada locação só sai
--   com acervo.cost. A divisão Senzi × amiga é calculada no app (src/domain/amiga.ts), sempre na hora —
--   os valores acompanham as reservas sem nada gravado.
-- =====================================================================

-- Proprietárias ---------------------------------------------------------
create table public.pa_owner (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(btrim(full_name)) >= 3),
  cpf text check (cpf ~ '^\d{11}$'),
  rg text,
  phone text check (phone ~ '^\d{10,11}$'),
  email text,
  address text,
  pix_key text,
  notes text,
  created_by uuid references public.app_user (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index pa_owner_created_by_idx on public.pa_owner (created_by);

create trigger pa_owner_audit after insert or update or delete on public.pa_owner
for each row execute function public.audit_trigger();
create trigger pa_owner_updated_at before update on public.pa_owner
for each row execute function public.garment_set_updated_at();

alter table public.pa_owner enable row level security;
revoke all on table public.pa_owner from public, anon, authenticated, service_role;
grant select on table public.pa_owner to service_role;

-- Peça: acervo e dados PA ---------------------------------------------------
alter table public.garment
  add column acervo text not null default 'senzi' check (acervo in ('senzi', 'amiga')),
  add column pa_owner_id uuid references public.pa_owner (id),
  add column pa_percent numeric(5, 2) check (pa_percent between 0 and 100),
  add column pa_credit_percent numeric(5, 2) check (pa_credit_percent between 0 and 100),
  add column pa_payout_mode text check (pa_payout_mode in ('pix', 'credito')),
  add column pa_entry_date date,
  add column pa_reference_value numeric(12, 2) check (pa_reference_value >= 0),
  add constraint garment_amiga_ck check (
    acervo = 'senzi' or (pa_owner_id is not null and pa_percent is not null and pa_payout_mode is not null)
  );

create index garment_pa_owner_idx on public.garment (pa_owner_id);
create index garment_acervo_idx on public.garment (acervo) where acervo = 'amiga';

-- Funções internas ------------------------------------------------------------

-- Próximo código do prefixo ('SZ' ou 'PA'): maior número + 1, com 4 dígitos. Quem chama segura o advisory lock.
create function public.garment_next_code(p_prefix text)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_prefix || '-' || lpad((coalesce(max(nullif(substring(code from '^' || p_prefix || '-(\d+)$'), '')::int), 0) + 1)::text, 4, '0')
    from public.garment
$$;

-- Proprietária no formato do app (PaOwner).
create function public.pa_owner_json(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'id', o.id,
    'fullName', o.full_name,
    'cpf', o.cpf,
    'rg', o.rg,
    'phone', o.phone,
    'email', o.email,
    'address', o.address,
    'pixKey', o.pix_key,
    'notes', o.notes,
    'createdAt', o.created_at
  )
  from public.pa_owner o
  where o.id = p_id
$$;

-- Valida e grava os campos presentes em `p` (PaOwnerInput parcial) na proprietária.
create function public.pa_owner_apply(p_id uuid, p jsonb, p_partial boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cpf text := regexp_replace(coalesce(public.jtext(p, 'cpf'), ''), '\D', '', 'g');
  v_phone text := regexp_replace(coalesce(public.jtext(p, 'phone'), ''), '\D', '', 'g');
begin
  if (not p_partial or p ? 'fullName') and length(coalesce(public.jtext(p, 'fullName'), '')) < 3 then
    raise exception 'NOME_PROPRIETARIA_OBRIGATORIO' using detail = 'fullName';
  end if;
  if v_cpf <> '' and not public.is_valid_cpf(v_cpf) then
    raise exception 'CPF_INVALIDO' using detail = 'cpf';
  end if;
  if v_phone <> '' and length(v_phone) not between 10 and 11 then
    raise exception 'TELEFONE_INVALIDO' using detail = 'phone';
  end if;
  if coalesce(public.jtext(p, 'email'), '') <> '' and public.jtext(p, 'email') !~* '^[^[:space:]@]+@[^[:space:]@]+\.[a-z]{2,}$' then
    raise exception 'EMAIL_INVALIDO' using detail = 'email';
  end if;

  update public.pa_owner o set
    full_name = case when p ? 'fullName' then public.jtext(p, 'fullName') else o.full_name end,
    cpf       = case when p ? 'cpf' then nullif(v_cpf, '') else o.cpf end,
    rg        = case when p ? 'rg' then nullif(public.jtext(p, 'rg'), '') else o.rg end,
    phone     = case when p ? 'phone' then nullif(v_phone, '') else o.phone end,
    email     = case when p ? 'email' then nullif(public.jtext(p, 'email'), '') else o.email end,
    address   = case when p ? 'address' then nullif(public.jtext(p, 'address'), '') else o.address end,
    pix_key   = case when p ? 'pixKey' then nullif(public.jtext(p, 'pixKey'), '') else o.pix_key end,
    notes     = case when p ? 'notes' then nullif(public.jtext(p, 'notes'), '') else o.notes end
  where o.id = p_id;
end
$$;

-- Peça no formato do app (Garment): igual à versão do acervo + `acervo` e `amiga` (proprietária e percentuais).
create or replace function public.garment_json(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'id', g.id,
    'code', g.code,
    'name', g.name,
    'categorySlug', c.slug,
    'categoryName', c.name,
    'brandName', b.name,
    'labelSize', g.label_size,
    'sizeEquiv', g.size_equiv,
    'colorPrimary', g.color_primary,
    'colorHex', g.color_hex,
    'fabric', g.fabric,
    'length', g.length,
    'neckline', g.neckline,
    'sleeve', g.sleeve,
    'style', g.style,
    'occasions', to_jsonb(g.occasions),
    'fitNotes', g.fit_notes,
    'state', g.state,
    'rentalPrice', g.rental_price,
    'acquisitionCost', case when public.has_perm('acervo.cost') then g.acquisition_cost end,
    'retailReference', case when public.has_perm('acervo.cost') then g.retail_reference end,
    'cleaningDays', g.cleaning_days,
    'location', g.location,
    'fitRuns', g.fit_runs,
    'bustComfortCm', g.bust_comfort_cm,
    'waistMaxCm', g.waist_max_cm,
    'hipMaxCm', g.hip_max_cm,
    'hemHeelCm', g.hem_heel_cm,
    'commonAlteration', g.common_alteration,
    'measurement', jsonb_build_object(
      'bustCm', m.bust_cm,
      'waistCm', m.waist_cm,
      'hipCm', m.hip_cm,
      'shoulderCm', m.shoulder_cm,
      'totalLengthCm', m.total_length_cm,
      'hemAllowanceCm', m.hem_allowance_cm,
      'stretch', m.stretch
    ),
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'path', p.storage_path, 'isCover', p.is_cover)
                       order by p.position)
      from public.garment_photo p
      where p.garment_id = g.id
    ), '[]'::jsonb),
    'blocks', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', k.id,
               'kind', k.kind,
               'from', lower(k.period),
               'to', upper(k.period) - 1,
               'note', k.note,
               'reservationId', k.reservation_id,
               'maintenanceId', k.maintenance_id
             ) order by lower(k.period))
      from public.garment_calendar_block k
      where k.garment_id = g.id and k.released_at is null
    ), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object(
               'at', h.occurred_at,
               'from', h.from_state,
               'to', h.to_state,
               'reason', h.reason,
               'userName', coalesce(u.full_name, 'Sistema')
             ) order by h.occurred_at desc, h.id desc)
      from public.garment_state_history h
      left join public.app_user u on u.id = h.user_id
      where h.garment_id = g.id
    ), '[]'::jsonb),
    'acervo', g.acervo,
    'amiga', case when g.acervo = 'amiga' then jsonb_build_object(
      'ownerId', g.pa_owner_id,
      'ownerName', o.full_name,
      'percent', g.pa_percent,
      'creditPercent', g.pa_credit_percent,
      'payoutMode', g.pa_payout_mode,
      'entryDate', g.pa_entry_date,
      'referenceValue', g.pa_reference_value
    ) end
  )
  from public.garment g
  join public.garment_category c on c.id = g.category_id
  left join public.brand b on b.id = g.brand_id
  left join public.garment_measurement m on m.garment_id = g.id
  left join public.pa_owner o on o.id = g.pa_owner_id
  where g.id = p_id
$$;

-- Aplica os campos presentes em `p` (GarmentInput parcial) à peça. Custos só com acervo.cost.
-- Igual à versão do acervo + `acervo` / `amiga`: peça PA exige proprietária e percentual, perde o custo de
-- aquisição, e a troca de acervo regera o código (SZ- ↔ PA-).
create or replace function public.garment_apply(p_id uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cat uuid;
  v_can_cost boolean := public.has_perm('acervo.cost');
  v_days numeric;
  v_cur text;
  v_acervo text;
  v_a jsonb;
  v_owner uuid;
  v_pct numeric;
  v_credit numeric;
  v_mode text;
  v_entry date;
  v_ref numeric;
begin
  if p ? 'name' and length(coalesce(public.jtext(p, 'name'), '')) < 2 then
    raise exception 'NOME_OBRIGATORIO' using detail = 'name';
  end if;
  if p ? 'rentalPrice' and coalesce(public.jnum(p, 'rentalPrice'), 0) <= 0 then
    raise exception 'VALOR_LOCACAO_OBRIGATORIO' using detail = 'rentalPrice';
  end if;
  if v_can_cost then
    if coalesce(public.jnum(p, 'acquisitionCost'), 0) < 0 then
      raise exception 'PARAMETRO_INVALIDO' using detail = 'acquisitionCost';
    end if;
    if coalesce(public.jnum(p, 'retailReference'), 0) < 0 then
      raise exception 'PARAMETRO_INVALIDO' using detail = 'retailReference';
    end if;
  end if;
  v_days := public.jnum(p, 'cleaningDays');
  if v_days is not null and (v_days <> trunc(v_days) or v_days < 0 or v_days > 15) then
    raise exception 'PARAMETRO_INVALIDO' using detail = 'cleaningDays';
  end if;
  if p ? 'categorySlug' then
    select id into v_cat from public.garment_category where slug = public.jtext(p, 'categorySlug');
    if v_cat is null then
      raise exception 'PARAMETRO_INVALIDO' using detail = 'categorySlug';
    end if;
  end if;
  if p ? 'sizeEquiv' then
    perform public.jenum_check(public.jtext(p, 'sizeEquiv') in (select unnest(enum_range(null::public.size_equiv))::text), 'sizeEquiv');
  end if;
  if p ? 'length' then
    perform public.jenum_check(public.jtext(p, 'length') in (select unnest(enum_range(null::public.garment_length))::text), 'length');
  end if;
  if p ? 'occasions' and jsonb_typeof(p -> 'occasions') <> 'array' then
    raise exception 'PARAMETRO_INVALIDO' using detail = 'occasions';
  end if;

  -- Peguei da Amiga: valida antes de gravar qualquer coisa.
  select g.acervo into v_cur from public.garment g where g.id = p_id;
  v_acervo := coalesce(case when p ? 'acervo' then public.jtext(p, 'acervo') end, v_cur);
  perform public.jenum_check(v_acervo in ('senzi', 'amiga'), 'acervo');
  if v_acervo = 'amiga' and (p ? 'acervo' or p ? 'amiga') then
    v_a := p -> 'amiga';
    if v_a is null or jsonb_typeof(v_a) <> 'object' then
      raise exception 'PROPRIETARIA_OBRIGATORIA' using detail = 'paOwnerId';
    end if;
    if coalesce(public.jtext(v_a, 'ownerId'), '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'PROPRIETARIA_OBRIGATORIA' using detail = 'paOwnerId';
    end if;
    select o.id into v_owner from public.pa_owner o where o.id = public.jtext(v_a, 'ownerId')::uuid;
    if v_owner is null then
      raise exception 'PROPRIETARIA_OBRIGATORIA' using detail = 'paOwnerId';
    end if;
    v_pct := public.jnum(v_a, 'percent');
    if v_pct is null or v_pct < 0 or v_pct > 100 then
      raise exception 'PERCENTUAL_INVALIDO' using detail = 'paPercent';
    end if;
    v_credit := public.jnum(v_a, 'creditPercent');
    if v_credit is not null and (v_credit < 0 or v_credit > 100) then
      raise exception 'PERCENTUAL_INVALIDO' using detail = 'paCreditPercent';
    end if;
    v_mode := coalesce(public.jtext(v_a, 'payoutMode'), 'pix');
    perform public.jenum_check(v_mode in ('pix', 'credito'), 'paPayoutMode');
    if coalesce(public.jtext(v_a, 'entryDate'), '') <> '' then
      if public.jtext(v_a, 'entryDate') !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception 'PARAMETRO_INVALIDO' using detail = 'paEntryDate';
      end if;
      v_entry := public.jtext(v_a, 'entryDate')::date;
    end if;
    v_ref := public.jnum(v_a, 'referenceValue');
    if v_ref is not null and v_ref < 0 then
      raise exception 'PARAMETRO_INVALIDO' using detail = 'paReferenceValue';
    end if;
  end if;

  update public.garment g set
    name             = case when p ? 'name' then public.jtext(p, 'name') else g.name end,
    category_id      = case when p ? 'categorySlug' then v_cat else g.category_id end,
    brand_id         = case when p ? 'brandName' then public.ensure_brand(public.jtext(p, 'brandName')) else g.brand_id end,
    label_size       = case when p ? 'labelSize' then coalesce(public.jtext(p, 'labelSize'), '') else g.label_size end,
    size_equiv       = case when p ? 'sizeEquiv' then public.jtext(p, 'sizeEquiv')::public.size_equiv else g.size_equiv end,
    color_primary    = case when p ? 'colorPrimary' then coalesce(public.jtext(p, 'colorPrimary'), '') else g.color_primary end,
    color_hex        = case when p ? 'colorHex' then coalesce(public.jtext(p, 'colorHex'), '#000000') else g.color_hex end,
    fabric           = case when p ? 'fabric' then coalesce(public.jtext(p, 'fabric'), '') else g.fabric end,
    length           = case when p ? 'length' then public.jtext(p, 'length')::public.garment_length else g.length end,
    neckline         = case when p ? 'neckline' then coalesce(public.jtext(p, 'neckline'), '') else g.neckline end,
    sleeve           = case when p ? 'sleeve' then coalesce(public.jtext(p, 'sleeve'), '') else g.sleeve end,
    style            = case when p ? 'style' then coalesce(public.jtext(p, 'style'), '') else g.style end,
    occasions        = case when p ? 'occasions'
                         then array(select btrim(x) from jsonb_array_elements_text(p -> 'occasions') x where btrim(x) <> '')
                         else g.occasions end,
    fit_notes        = case when p ? 'fitNotes' then coalesce(public.jtext(p, 'fitNotes'), '') else g.fit_notes end,
    rental_price     = case when p ? 'rentalPrice' then public.jnum(p, 'rentalPrice') else g.rental_price end,
    acquisition_cost = case when v_can_cost and p ? 'acquisitionCost' then public.jnum(p, 'acquisitionCost') else g.acquisition_cost end,
    retail_reference = case when v_can_cost and p ? 'retailReference' then public.jnum(p, 'retailReference') else g.retail_reference end,
    cleaning_days    = case when p ? 'cleaningDays' then v_days::int else g.cleaning_days end,
    location         = case when p ? 'location' then coalesce(public.jtext(p, 'location'), '') else g.location end
  where g.id = p_id;

  if v_owner is not null then
    update public.garment g set
      pa_owner_id = v_owner,
      pa_percent = v_pct,
      pa_credit_percent = v_credit,
      pa_payout_mode = v_mode,
      pa_entry_date = v_entry,
      pa_reference_value = v_ref,
      acquisition_cost = null
    where g.id = p_id;
  end if;

  if v_acervo is distinct from v_cur then
    perform pg_advisory_xact_lock(hashtext('public.garment.code'));
    update public.garment g set
      acervo = v_acervo,
      code = public.garment_next_code(case when v_acervo = 'amiga' then 'PA' else 'SZ' end),
      pa_owner_id = case when v_acervo = 'amiga' then g.pa_owner_id end,
      pa_percent = case when v_acervo = 'amiga' then g.pa_percent end,
      pa_credit_percent = case when v_acervo = 'amiga' then g.pa_credit_percent end,
      pa_payout_mode = case when v_acervo = 'amiga' then g.pa_payout_mode end,
      pa_entry_date = case when v_acervo = 'amiga' then g.pa_entry_date end,
      pa_reference_value = case when v_acervo = 'amiga' then g.pa_reference_value end
    where g.id = p_id;
  end if;
end
$$;

-- RPCs ---------------------------------------------------------------------------

-- Proprietárias por nome. → [PaOwner…]
create function public.list_pa_owners()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.require_perm('acervo.view');
  return coalesce((select jsonb_agg(public.pa_owner_json(o.id) order by o.full_name) from public.pa_owner o), '[]'::jsonb);
end
$$;

-- `p` = PaOwnerInput. Cadastra quem cadastra ou edita peças (a proprietária nasce no formulário da peça). → PaOwner
create function public.create_pa_owner(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if not (public.has_perm('acervo.create') or public.has_perm('acervo.edit')) then
    raise exception 'SEM_PERMISSAO';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'PARAMETRO_INVALIDO';
  end if;
  if length(coalesce(public.jtext(p, 'fullName'), '')) < 3 then
    raise exception 'NOME_PROPRIETARIA_OBRIGATORIO' using detail = 'fullName';
  end if;
  insert into public.pa_owner (full_name, created_by) values (public.jtext(p, 'fullName'), public.current_app_user_id())
  returning id into v_id;
  perform public.pa_owner_apply(v_id, p, false);
  return public.pa_owner_json(v_id);
end
$$;

-- `p` = PaOwnerInput parcial. → PaOwner
create function public.update_pa_owner(p_id uuid, p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.require_perm('acervo.edit');
  if not exists (select 1 from public.pa_owner where id = p_id) then
    raise exception 'NAO_ENCONTRADO';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'PARAMETRO_INVALIDO';
  end if;
  perform public.pa_owner_apply(p_id, p, true);
  return public.pa_owner_json(p_id);
end
$$;

-- Aba Peguei da Amiga: proprietárias + peças PA (inclusive baixadas) com as locações (sem rascunho, cancelada,
-- no-show; sem item cancelado/não entregue). `counted` = reserva realizada (entra nos valores). O líquido do item
-- (`revenue`) só com acervo.cost. → PaReport
create function public.amiga_report()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_values boolean := public.has_perm('acervo.cost');
begin
  perform public.require_perm('acervo.view');
  return jsonb_build_object(
    'owners', coalesce((select jsonb_agg(public.pa_owner_json(o.id) order by o.full_name) from public.pa_owner o), '[]'::jsonb),
    'garments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'garment', public.garment_json(g.id),
               'rentals', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'itemId', i.id,
                          'reservationId', r.id,
                          'reservationCode', r.code,
                          'customerName', c.full_name,
                          'state', r.state,
                          'pickupDate', r.pickup_date,
                          'returnDueDate', r.return_due_date,
                          'eventDate', r.event_date,
                          'counted', r.state = any (public.reservation_states('realized')),
                          'revenue', case when v_values then i.net_revenue end
                        ) order by r.pickup_date desc, r.code desc)
                   from public.reservation_item i
                   join public.reservation r on r.id = i.reservation_id
                   join public.customer c on c.id = r.customer_id
                  where i.garment_id = g.id
                    and r.state not in ('rascunho', 'cancelada', 'no_show')
                    and i.item_state not in ('cancelado', 'nao_entregue')
               ), '[]'::jsonb)
             ) order by g.code)
        from public.garment g
       where g.acervo = 'amiga'
    ), '[]'::jsonb)
  );
end
$$;

-- Privilégios ---------------------------------------------------------------------------
revoke all on function public.garment_next_code(text) from public, anon, authenticated;
revoke all on function public.pa_owner_json(uuid) from public, anon, authenticated;
revoke all on function public.pa_owner_apply(uuid, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.list_pa_owners() from public, anon;
revoke all on function public.create_pa_owner(jsonb) from public, anon;
revoke all on function public.update_pa_owner(uuid, jsonb) from public, anon;
revoke all on function public.amiga_report() from public, anon;

grant execute on function public.list_pa_owners() to authenticated;
grant execute on function public.create_pa_owner(jsonb) to authenticated;
grant execute on function public.update_pa_owner(uuid, jsonb) to authenticated;
grant execute on function public.amiga_report() to authenticated;
