-- =========================================================
--  PADANIA TUNING · NUMERO DELLE RICEVUTE (cassa dell'app)
--  Permette alla cassa di vedere e cambiare il prossimo numero di ricevuta
--  (es. ripartire da dove arrivano le ricevute di carta).
--  Incolla in: Supabase → SQL Editor → New query → Run  (si può rilanciare)
-- =========================================================

-- prossimo numero che verrà dato + ultimo numero già usato
create or replace function public.numero_ricevute()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'prossimo',     (select case when is_called then last_value + 1 else last_value end from public.ricevute_n_seq),
    'ultimo_usato', coalesce((select max(n) from public.ricevute), 0)
  );
$$;

-- imposta il prossimo numero (la prossima ricevuta avrà esattamente questo numero)
create or replace function public.imposta_numero_ricevute(p_prossimo bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_prossimo is null or p_prossimo < 1 then
    raise exception 'Numero non valido';
  end if;
  perform setval('public.ricevute_n_seq', p_prossimo, false);
  return public.numero_ricevute();
end;
$$;

-- solo lo staff loggato (app)
revoke execute on function public.numero_ricevute() from public, anon;
revoke execute on function public.imposta_numero_ricevute(bigint) from public, anon;
grant  execute on function public.numero_ricevute() to authenticated;
grant  execute on function public.imposta_numero_ricevute(bigint) to authenticated;
