-- Intestazione della ricevuta della cassa (la usa la Edge Function "ricevuta").
-- Cambiala qui quando hai i dati dal commercialista: non serve ripubblicare niente.
insert into public.config (key, value) values ('ricevuta', jsonb_build_object(
  'intestazione', 'PADANIA TUNING',
  'piva',         '',            -- es. 'C.F. 90012345678' oppure 'P.IVA 01234567890'
  'indirizzo',    '',            -- sede legale
  'dicitura',     'Ricevuta di pagamento - documento non fiscale',
  'evento',       'Padania Tuning a Covo · 13/12/2026',
  'prefisso',     ''             -- es. '2026/' → numeri tipo 2026/0001
))
on conflict (key) do update set value = excluded.value, updated_at = now();
