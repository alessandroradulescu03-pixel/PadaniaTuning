-- =========================================================
--  PADANIA TUNING · EVENTO A PAGAMENTO (BENEFICENZA) CON BONIFICO
--  Incolla in: Supabase → SQL Editor → New query → Run
--  Si può rilanciare senza fare danni.
--
--  Come funziona:
--   1. l'iscritto compila beneficenza.html → riga con pagamento = 'In attesa'
--      (importo e causale li calcola il database, non il sito)
--   2. riceve la mail "Completa il bonifico" con IBAN, importo e causale
--   3. quando i soldi arrivano in banca, dall'admin premete "Bonifico ricevuto":
--      pagamento = 'Pagato', stato = 'Selezionato' e parte la mail di conferma con il QR
-- =========================================================

-- '' = evento senza pagamento online (come Covo) · 'In attesa' · 'Pagato'
alter table public.iscrizioni add column if not exists pagamento text not null default '';
alter table public.iscrizioni add column if not exists importo   numeric(10, 2);
alter table public.iscrizioni add column if not exists causale   text not null default '';
alter table public.iscrizioni add column if not exists pagato_at timestamptz;

do $$
begin
  alter table public.iscrizioni add constraint iscrizioni_pagamento_chk
    check (pagamento in ('', 'In attesa', 'Pagato'));
exception when duplicate_object then null;
end $$;
create index if not exists iscrizioni_pagamento_idx on public.iscrizioni (pagamento);

-- Importo e causale li decide SOLO il database (dal sito non si possono falsare)
create or replace function public.iscrizioni_pagamento()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  q numeric;
begin
  if new.pagamento <> '' then
    select (value->>'quota')::numeric into q from public.config where key = 'evento_beneficenza';
    new.pagamento := 'In attesa';
    new.pagato_at := null;
    new.importo   := coalesce(q, 0) * greatest(1, jsonb_array_length(coalesce(new.veicoli, '[]'::jsonb)));
    -- causale leggibile in banca: BENEFICENZA ROSSI AB123CD (niente codice QR: è segreto)
    new.causale   := left(upper(regexp_replace(
                       translate('BENEFICENZA ' || coalesce(new.cognome, '') || ' ' || coalesce(new.veicoli->0->>'targa', ''),
                                 'àáèéìíòóùúÀÁÈÉÌÍÒÓÙÚ', 'aaeeiioouuAAEEIIOOUU'),
                       '[^A-Za-z0-9 ]', '', 'g')), 60);
  else
    new.importo := null; new.causale := ''; new.pagato_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists iscrizioni_pagamento on public.iscrizioni;
create trigger iscrizioni_pagamento before insert on public.iscrizioni
  for each row execute function public.iscrizioni_pagamento();

-- Il sito può inviare solo iscrizioni "da pagare", mai già pagate
drop policy if exists "sito invia iscrizioni" on public.iscrizioni;
create policy "sito invia iscrizioni" on public.iscrizioni
  for insert to anon, authenticated
  with check (stato = 'Da valutare' and note_admin = '' and pagamento in ('', 'In attesa') and pagato_at is null);

-- Stato per conferma.html: ora anche pagamento, importo e causale (servono per il bonifico)
create or replace function public.stato_candidatura(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('stato', stato, 'mail', mail_selezione is not null,
                            'pagamento', pagamento, 'importo', importo, 'causale', causale)
  from public.iscrizioni where id = p_id;
$$;
revoke execute on function public.stato_candidatura(uuid) from public;
grant  execute on function public.stato_candidatura(uuid) to anon, authenticated;

-- Dati dell'evento beneficenza (usati nelle mail).
-- ⚠️ Tienili uguali a EVENTO_BENEFICENZA e BONIFICO in assets/js/config.js
-- ⚠️ Metti l'IBAN vero prima di aprire le iscrizioni!
insert into public.config (key, value) values ('evento_beneficenza', jsonb_build_object(
  'nome',         'Padania Tuning Beneficenza',
  'luogo',        'Covo (BG)',
  'indirizzo',    'Via Giacomo Gregis 46, 24050 Covo (BG)',
  'data',         'Lunedì 10 Maggio 2027',
  'orarioRaduno', 'dalle 13:30 alle 18:30',
  'orarioSerata', '',
  'vantaggi',     jsonb_build_array('Quota €10 ad auto', 'Tutto il ricavato in beneficenza', 'Raduno benefico'),
  'natale',       false,
  'quota',        10,
  'ente',         '',
  'bonifico',     jsonb_build_object(
                    'intestatario', 'Italian Motors Events S.N.C.',
                    'iban',         'IT00X0000000000000000000000',
                    'banca',        '')
))
on conflict (key) do update set value = excluded.value, updated_at = now();
