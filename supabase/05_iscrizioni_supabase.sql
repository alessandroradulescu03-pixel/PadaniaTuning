-- =========================================================
--  PADANIA TUNING · ISCRIZIONI SOLO SU SUPABASE (niente più Foglio Google)
--  Incolla in: Supabase → SQL Editor → New query → Run
--  Si può rilanciare senza fare danni.
-- =========================================================

-- quando è partita la mail "Candidatura ricevuta" (la manda la funzione conferma-iscrizione)
alter table public.iscrizioni add column if not exists mail_conferma timestamptz;

-- Dati dell'evento usati nella mail di conferma.
-- ⚠️ Quando cambi evento aggiorna QUI e in assets/js/config.js del sito.
insert into public.config (key, value) values ('evento', jsonb_build_object(
  'nome',         'Padania Tuning a Covo',
  'luogo',        'Covo (BG)',
  'indirizzo',    'Via Giacomo Gregis 46, 24050 Covo (BG)',
  'data',         'Domenica 13 Dicembre 2026',
  'orarioRaduno', 'dalle 13:30 alle 18:30',
  'orarioSerata', '',
  'vantaggi',     jsonb_build_array('250+ auto', 'Ingresso €10', 'Raduno di domenica pomeriggio'),
  'natale',       true      -- mail in versione natalizia 🎄 (false dopo le feste)
))
on conflict (key) do update set value = excluded.value, updated_at = now();
