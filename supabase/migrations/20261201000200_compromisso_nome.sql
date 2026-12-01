-- Compromisso manual com nome livre: o Atendimento pede só o nome da cliente (texto), sem cadastro.
-- `customer_name` guarda o nome digitado; `customer_id` continua para compromissos de reserva/prova e para os
-- atendimentos antigos (mantido ao editar sem mudar o nome). Atendimento exige cliente cadastrada OU nome.

alter table public.appointment add column customer_name text;

create or replace function public.appointment_json(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'id', a.id,
    'kind', a.kind,
    'startsAt', public.store_instant(a.starts_at),
    'title', a.title,
    'notes', a.notes,
    'state', a.state,
    'customerId', a.customer_id,
    'customerName', a.customer_name,
    'reservationId', a.reservation_id,
    'fittingId', a.fitting_id,
    'garmentId', a.garment_id,
    'assignedTo', a.assigned_to,
    'internal', a.internal,
    'createdBy', a.created_by
  )
  from public.appointment a
  where a.id = p_id
$$;

create or replace function public.agenda_item_json(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
           'id', a.id,
           'time', to_char(a.starts_at at time zone 'America/Araguaina', 'HH24:MI'),
           'kind', a.kind,
           'customer', case when c.id is not null then jsonb_build_object('id', c.id, 'fullName', c.full_name) end,
           'contactName', a.customer_name,
           'reservation', null,
           'fitting', case when f.id is not null then jsonb_build_object('id', f.id, 'code', f.code) end,
           'garments', '[]'::jsonb,
           'title', coalesce(a.title, public.appointment_kind_label(a.kind)),
           'notes', a.notes,
           'state', a.state,
           'internal', a.internal
         )
         || case when a.reservation_id is not null then public.appointment_reservation_json(a.reservation_id, a.kind) else '{}'::jsonb end
  from public.appointment a
  left join public.customer c on c.id = a.customer_id
  left join public.fitting_session f on f.id = a.fitting_id
  where a.id = p_id
$$;

-- AppointmentInput validado (appointmentIssues). Atendimento: cliente cadastrada ou nome; demais tipos sem
-- nenhum dos dois pedem a observação. Cliente informada precisa existir.
create or replace function public.appointment_validate(p jsonb)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_kind text := public.jtext(p, 'kind');
  v_customer text := nullif(public.jtext(p, 'customerId'), '');
  v_named boolean := nullif(public.jtext(p, 'customerId'), '') is not null or coalesce(public.jtext(p, 'customerName'), '') <> '';
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'PARAMETRO_INVALIDO';
  end if;
  perform public.jenum_check(coalesce(v_kind, '') in ('atendimento', 'servico', 'interno'), 'kind');
  if public.try_iso_date(public.jtext(p, 'date')) is null then
    raise exception 'DATA_OBRIGATORIA' using detail = 'date';
  end if;
  if public.try_hhmm(public.jtext(p, 'time')) is null then
    raise exception 'HORARIO_OBRIGATORIO' using detail = 'time';
  end if;
  if v_kind = 'atendimento' and not v_named then
    raise exception 'NOME_CONTATO_OBRIGATORIO' using detail = 'customerName';
  elsif v_kind <> 'atendimento' and not v_named and coalesce(public.jtext(p, 'notes'), '') = '' then
    raise exception 'OBSERVACAO_OBRIGATORIA' using detail = 'notes';
  end if;
  if v_customer is not null then
    perform public.customer_must_exist(public.try_uuid(v_customer));
  end if;
end
$$;

create or replace function public.appointment_apply(p_id uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_kind public.appointment_kind := public.jtext(p, 'kind')::public.appointment_kind;
  v_notes text := nullif(public.jtext(p, 'notes'), '');
  v_customer uuid := public.try_uuid(nullif(public.jtext(p, 'customerId'), ''));
begin
  update public.appointment set
    kind = v_kind,
    starts_at = public.store_at(public.try_iso_date(public.jtext(p, 'date')), public.try_hhmm(public.jtext(p, 'time'))),
    title = case when v_kind = 'atendimento' then 'Atendimento' else coalesce(v_notes, public.appointment_kind_label(v_kind)) end,
    notes = v_notes,
    customer_id = v_customer,
    customer_name = case when v_customer is null then nullif(public.jtext(p, 'customerName'), '') end
  where id = p_id;
end
$$;
