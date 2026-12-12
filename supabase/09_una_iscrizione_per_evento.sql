-- =========================================================
--  PADANIA TUNING · UNA SOLA ISCRIZIONE A PERSONA PER EVENTO
--  Incolla in: Supabase → SQL Editor → New query → Run
--  Si può rilanciare senza fare danni.
--
--  Una persona è "la stessa" se ha la stessa EMAIL oppure lo stesso NUMERO DI TELEFONO
--  (il numero si confronta solo per cifre: "+39 333 123 4567" = "3331234567").
--   1. il sito, prima di passare al garage, chiede al database "è già iscritto?"
--      (funzione gia_iscritto: risponde solo sì/no, non mostra nessun dato)
--   2. il database rifiuta comunque una seconda iscrizione allo stesso evento
--      (blocco sicuro anche se qualcuno aggira il sito)
--  Se lo staff elimina un'iscrizione dall'admin, quella persona può iscriversi di nuovo.
-- =========================================================

-- numero "pulito": solo cifre, ultime 10 (toglie +39 / 0039)
create or replace function public.tel_norm(t text)
returns text language sql immutable as $$
  select right(regexp_replace(coalesce(t, ''), '\D', '', 'g'), 10)
$$;

-- il sito chiede: questa persona è già iscritta a questo evento?
create or replace function public.gia_iscritto(p_evento text, p_email text, p_telefono text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.iscrizioni i
    where i.evento = p_evento
      and (
        (nullif(lower(trim(p_email)), '') is not null and lower(trim(i.email)) = lower(trim(p_email)))
        or (length(public.tel_norm(p_telefono)) >= 8 and public.tel_norm(i.telefono) = public.tel_norm(p_telefono))
      )
  )
$$;
revoke all on function public.gia_iscritto(text, text, text) from public;
grant execute on function public.gia_iscritto(text, text, text) to anon, authenticated;

-- blocco nel database: la seconda iscrizione allo stesso evento viene rifiutata
create or replace function public.iscrizioni_una_per_evento()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1 from public.iscrizioni i
    where i.evento = new.evento
      and i.id <> new.id            -- un nuovo tentativo dello stesso invio non è un doppione
      and (
        lower(trim(i.email)) = lower(trim(new.email))
        or (length(public.tel_norm(new.telefono)) >= 8 and public.tel_norm(i.telefono) = public.tel_norm(new.telefono))
      )
  ) then
    raise exception 'GIA_ISCRITTO' using hint = 'Questa persona è già iscritta a questo evento.';
  end if;
  return new;
end;
$$;
drop trigger if exists iscrizioni_una_per_evento on public.iscrizioni;
create trigger iscrizioni_una_per_evento before insert on public.iscrizioni
  for each row execute function public.iscrizioni_una_per_evento();

-- ricerca veloce dei doppioni
create index if not exists iscrizioni_evento_email_idx on public.iscrizioni (evento, lower(trim(email)));
create index if not exists iscrizioni_evento_tel_idx   on public.iscrizioni (evento, public.tel_norm(telefono));
