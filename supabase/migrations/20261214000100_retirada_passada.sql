-- Reserva lançada depois do fato: a retirada pode estar no passado (sem RETIRADA_NO_PASSADO).
-- Valida ReservationInput (mesma ordem e campos de reservationIssues em src/data/validation.ts) e
-- levanta o primeiro problema; DESCONTO_MAIOR_QUE_BRUTO leva o texto do desconto em HINT.
create or replace function public.reservation_input_check(p jsonb)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_codes text[] := '{}';
  v_fields text[] := '{}';
  v_items jsonb := p -> 'items';
  v_n int := 0;
  v_bad boolean := false;
  v_gross numeric := 0;
  v_item_disc numeric := 0;
  v_ev date := public.try_iso_date(public.jtext(p, 'eventDate'));
  v_pk date := public.try_iso_date(public.jtext(p, 'pickupDate'));
  v_rt date := public.try_iso_date(public.jtext(p, 'returnDueDate'));
  v_disc numeric;
  v_hint text;
  it jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'PARAMETRO_INVALIDO';
  end if;
  if v_items is not null and jsonb_typeof(v_items) not in ('array', 'null') then
    raise exception 'PARAMETRO_INVALIDO' using detail = 'items';
  end if;
  if jsonb_typeof(v_items) = 'array' then
    v_n := jsonb_array_length(v_items);
    for it in select x from jsonb_array_elements(v_items) x loop
      if jsonb_typeof(it) <> 'object' then
        v_bad := true;
        continue;
      end if;
      if jsonb_typeof(it -> 'unitPrice') = 'number' then
        v_gross := v_gross + (it ->> 'unitPrice')::numeric;
        if (it ->> 'unitPrice')::numeric < 0 then
          v_bad := true;
        end if;
      else
        v_bad := true;
      end if;
      if jsonb_typeof(it -> 'itemDiscount') = 'number' then
        v_item_disc := v_item_disc + (it ->> 'itemDiscount')::numeric;
        if (it ->> 'itemDiscount')::numeric < 0 then
          v_bad := true;
        end if;
      elsif coalesce(jsonb_typeof(it -> 'itemDiscount'), 'null') <> 'null' then
        v_bad := true;
      end if;
      if jsonb_typeof(it -> 'garmentId') is distinct from 'string' then
        v_bad := true;
      end if;
    end loop;
    if (select count(distinct x ->> 'garmentId') from jsonb_array_elements(v_items) x) <> v_n then
      v_bad := true;
    end if;
  end if;
  v_gross := round(v_gross, 2);

  if coalesce(public.jtext(p, 'customerId'), '') = '' then
    v_codes := array_append(v_codes, 'RESERVA_SEM_CLIENTE'); v_fields := array_append(v_fields, 'customerId');
  end if;
  if v_n = 0 then
    v_codes := array_append(v_codes, 'RESERVA_SEM_PECAS'); v_fields := array_append(v_fields, 'items');
  elsif v_bad then
    v_codes := array_append(v_codes, 'PARAMETRO_INVALIDO'); v_fields := array_append(v_fields, 'items');
  end if;
  if v_ev is null then
    v_codes := array_append(v_codes, 'DATA_EVENTO_OBRIGATORIA'); v_fields := array_append(v_fields, 'eventDate');
  end if;
  if v_pk is null then
    v_codes := array_append(v_codes, 'DATA_OBRIGATORIA'); v_fields := array_append(v_fields, 'pickupDate');
  end if;
  if v_rt is null then
    v_codes := array_append(v_codes, 'DATA_OBRIGATORIA'); v_fields := array_append(v_fields, 'returnDueDate');
  end if;
  if v_pk is not null and v_rt is not null and v_rt < v_pk then
    v_codes := array_append(v_codes, 'DEVOLUCAO_ANTES_RETIRADA'); v_fields := array_append(v_fields, 'returnDueDate');
  end if;
  if v_ev is not null and v_pk is not null and v_ev < v_pk then
    v_codes := array_append(v_codes, 'EVENTO_ANTES_RETIRADA'); v_fields := array_append(v_fields, 'eventDate');
  end if;
  if v_ev is not null and v_rt is not null and v_ev > v_rt then
    v_codes := array_append(v_codes, 'EVENTO_DEPOIS_DEVOLUCAO'); v_fields := array_append(v_fields, 'eventDate');
  end if;
  v_disc := case when jsonb_typeof(p -> 'discount') = 'number' then (p ->> 'discount')::numeric end;
  if v_disc is null or v_disc < 0 then
    v_codes := array_append(v_codes, 'DESCONTO_NEGATIVO'); v_fields := array_append(v_fields, 'discount');
  else
    if v_n > 0 and v_disc + v_item_disc > v_gross + 0.001 then
      v_codes := array_append(v_codes, 'DESCONTO_MAIOR_QUE_BRUTO'); v_fields := array_append(v_fields, 'discount');
      v_hint := 'O desconto (' || public.brl(v_disc) || ') é maior que o valor das peças (' || public.brl(v_gross) || ').';
    end if;
  end if;

  if array_length(v_codes, 1) > 0 then
    raise exception '%', v_codes[1] using detail = v_fields[1], hint = coalesce(v_hint, '');
  end if;
end
$$;
