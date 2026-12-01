-- =========================================================
--  PADANIA TUNING · MAIL DI SELEZIONE (area admin)
--  Incolla in: Supabase → SQL Editor → New query → Run
--  Si può rilanciare senza fare danni.
-- =========================================================

-- quando è partita la mail "Sei stato selezionato" (vuoto = non ancora inviata)
alter table public.iscrizioni add column if not exists mail_selezione     timestamptz;
-- ultimo errore di invio, se c'è stato
alter table public.iscrizioni add column if not exists mail_selezione_err text;

-- Stato di UNA candidatura per la pagina conferma.html del sito.
-- Restituisce solo lo stato e se la mail è partita: nessun dato personale.
-- Serve l'id (uuid) dell'iscrizione, che conosce solo chi l'ha inviata.
create or replace function public.stato_candidatura(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('stato', stato, 'mail', mail_selezione is not null)
  from public.iscrizioni where id = p_id;
$$;
revoke execute on function public.stato_candidatura(uuid) from public;
grant  execute on function public.stato_candidatura(uuid) to anon, authenticated;

-- =========================================================
--  CODICE D'INGRESSO (il QR della mail di selezione)
--  Ogni iscrizione ha un codice univoco e casuale, es. PT-K7F3QX.
--  Nel QR c'è il codice + il numero dell'auto: PT-K7F3QX-1, PT-K7F3QX-2…
--  (non la targa: le targhe sono pubbliche e chiunque potrebbe farsi il QR di un altro)
-- =========================================================
alter table public.iscrizioni add column if not exists codice text;

create or replace function public.nuovo_codice_iscrizione()
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  alfabeto constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   -- niente 0/O, 1/I/L: si leggono senza errori
  h text;
  c text;
begin
  loop
    h := replace(gen_random_uuid()::text, '-', '');
    c := 'PT-';
    for i in 1..6 loop
      c := c || substr(alfabeto, 1 + (('x' || substr(h, i * 2 - 1, 2))::bit(8)::int % length(alfabeto)), 1);
    end loop;
    exit when not exists (select 1 from public.iscrizioni where codice = c);
  end loop;
  return c;
end;
$$;

-- ogni nuova iscrizione dal sito riceve il suo codice in automatico
create or replace function public.iscrizioni_codice()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.codice := public.nuovo_codice_iscrizione();
  return new;
end;
$$;
drop trigger if exists iscrizioni_codice on public.iscrizioni;
create trigger iscrizioni_codice before insert on public.iscrizioni
  for each row execute function public.iscrizioni_codice();

-- il codice anche alle iscrizioni già arrivate
do $$
declare r record;
begin
  for r in select id from public.iscrizioni where codice is null loop
    update public.iscrizioni set codice = public.nuovo_codice_iscrizione() where id = r.id;
  end loop;
end $$;
create unique index if not exists iscrizioni_codice_idx on public.iscrizioni (codice);

revoke execute on function public.nuovo_codice_iscrizione() from public, anon;

-- Il modello della mail (oggetto, titolo, testo) si salva da solo dall'admin
-- nella tabella config, chiave 'mail_selezione': non serve fare altro.
