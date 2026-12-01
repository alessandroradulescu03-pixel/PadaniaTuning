-- =========================================================
--  PADANIA TUNING · MAIL DI SELEZIONE (area admin)
--  Incolla in: Supabase → SQL Editor → New query → Run
--  Si può rilanciare senza fare danni.
-- =========================================================

-- quando è partita la mail "Sei stato selezionato" (vuoto = non ancora inviata)
alter table public.iscrizioni add column if not exists mail_selezione     timestamptz;
-- ultimo errore di invio, se c'è stato
alter table public.iscrizioni add column if not exists mail_selezione_err text;

-- Il modello della mail (oggetto, titolo, testo) si salva da solo dall'admin
-- nella tabella config, chiave 'mail_selezione': non serve fare altro.
