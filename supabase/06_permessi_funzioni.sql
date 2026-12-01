-- =========================================================
--  PADANIA TUNING · PERMESSI PER LE FUNZIONI DI SUPABASE
--  Le Edge Functions che lavorano "dietro le quinte" (es. conferma-iscrizione)
--  usano il ruolo service_role: nei progetti nuovi non ha i permessi in automatico.
--  Incolla in: Supabase → SQL Editor → New query → Run  (si può rilanciare)
-- =========================================================
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- anche per le tabelle che creeremo in futuro
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
