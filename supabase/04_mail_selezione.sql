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

-- Il modello della mail (oggetto, titolo, testo) si salva da solo dall'admin
-- nella tabella config, chiave 'mail_selezione': non serve fare altro.
