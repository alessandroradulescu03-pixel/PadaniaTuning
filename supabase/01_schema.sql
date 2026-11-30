-- =========================================================
--  PADANIA TUNING · DATABASE SUPABASE (sito + app check-in)
--  Incolla tutto in: Supabase → SQL Editor → New query → Run
--  Si può rilanciare senza fare danni (crea solo ciò che manca).
-- =========================================================

create extension if not exists pgcrypto;

-- ---------- ISCRIZIONI (dal form del sito) ----------
create table if not exists public.iscrizioni (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  evento      text not null default '',
  nome        text not null,
  cognome     text not null default '',
  telefono    text not null default '',
  email       text not null,
  instagram   text not null default '',
  n_veicoli   int  not null default 1,
  veicoli     jsonb not null default '[]'::jsonb,   -- [{marca, modello, targa, foto}]  foto = percorso nello Storage
  modifiche   text not null default '',
  club        text not null default '',
  conoscenza  text not null default '',
  stato       text not null default 'Da valutare'
              check (stato in ('Da valutare', 'Selezionato', 'Non selezionato')),
  note_admin  text not null default ''
);
create index if not exists iscrizioni_evento_idx on public.iscrizioni (evento);
create index if not exists iscrizioni_stato_idx  on public.iscrizioni (stato);

-- ---------- CHECK-IN (una riga per persona, stessa struttura dell'app) ----------
create table if not exists public.checkin (
  k          text primary key,          -- chiave della persona (id iscrizione o "in loco")
  r          jsonb not null,            -- scheda completa: ingressi, uscite, note, pagamento...
  u          bigint not null default 0, -- ultima modifica (ms)
  pu         bigint not null default 0, -- ultima modifica del pagamento (ms)
  nome       text not null default '',
  updated_at timestamptz not null default now()
);

-- ---------- RICEVUTE DELLA CASSA ----------
create sequence if not exists public.ricevute_n_seq;
create table if not exists public.ricevute (
  id           text primary key,        -- id del pagamento (dall'app): niente doppioni
  n            bigint not null default nextval('public.ricevute_n_seq'),
  created_at   timestamptz not null default now(),
  ts           timestamptz,
  nome         text not null default '',
  info         text not null default '',
  dettaglio    jsonb not null default '[]'::jsonb,
  totale       numeric(10,2) not null default 0,
  metodo       text not null default '',
  braccialetto text,
  cassiere     text not null default '',
  email        text,
  mail_inviata timestamptz,
  stato        text not null default 'Pagata'
);

-- ---------- IMPOSTAZIONI CONDIVISE (listino cassa, ecc.) ----------
create table if not exists public.config (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

-- =========================================================
--  FUNZIONI
-- =========================================================

-- Salva una scheda check-in: vince la modifica più recente,
-- ma il pagamento (p) tiene sempre la versione più recente.
create or replace function public.sync_checkin(p_k text, p_r jsonb, p_nome text default '')
returns jsonb
language plpgsql
as $$
declare
  vecchio jsonb;
  nuovo   jsonb := p_r;
  n_u  bigint := coalesce((p_r->>'u')::numeric, 0)::bigint;
  n_pu bigint := coalesce((p_r->>'pu')::numeric, 0)::bigint;
  v_u  bigint;
  v_pu bigint;
begin
  select r into vecchio from public.checkin where k = p_k for update;
  if vecchio is not null then
    v_u  := coalesce((vecchio->>'u')::numeric, 0)::bigint;
    v_pu := coalesce((vecchio->>'pu')::numeric, 0)::bigint;
    if v_u >= n_u then
      if n_pu <= v_pu then return vecchio; end if;
      nuovo := vecchio || jsonb_build_object('p', p_r->'p', 'pu', p_r->'pu', 'px', coalesce(p_r->'px', '[]'::jsonb));
    elsif v_pu > n_pu then
      nuovo := p_r || jsonb_build_object('p', vecchio->'p', 'pu', vecchio->'pu', 'px', coalesce(vecchio->'px', '[]'::jsonb));
    end if;
  end if;

  insert into public.checkin (k, r, u, pu, nome, updated_at)
  values (p_k, nuovo,
          coalesce((nuovo->>'u')::numeric, 0)::bigint,
          coalesce((nuovo->>'pu')::numeric, 0)::bigint,
          coalesce(nullif(p_nome, ''), nuovo->>'nm', ''), now())
  on conflict (k) do update
    set r = excluded.r, u = excluded.u, pu = excluded.pu,
        nome = coalesce(nullif(excluded.nome, ''), public.checkin.nome), updated_at = now();
  return nuovo;
end;
$$;

-- Registra una ricevuta e restituisce il numero progressivo.
-- Se arriva due volte (rete ballerina) restituisce lo stesso numero.
create or replace function public.registra_ricevuta(j jsonb)
returns jsonb
language plpgsql
as $$
declare
  rec public.ricevute;
begin
  select * into rec from public.ricevute where id = j->>'id';
  if not found then
    insert into public.ricevute (id, ts, nome, info, dettaglio, totale, metodo, braccialetto, cassiere, email)
    values (j->>'id',
            to_timestamp(coalesce((j->>'ts')::numeric, 0) / 1000.0),
            coalesce(j->>'name', ''), coalesce(j->>'sub', ''),
            coalesce(j->'it', '[]'::jsonb),
            coalesce((j->>'tot')::numeric, 0),
            case when j->>'m' = 'c' then 'Contanti' else 'POS' end,
            nullif(j->>'b', ''), coalesce(j->>'op', ''), nullif(j->>'email', ''))
    on conflict (id) do nothing
    returning * into rec;
    if rec.id is null then
      select * into rec from public.ricevute where id = j->>'id';
    end if;
  elsif coalesce(j->>'email', '') <> '' then
    update public.ricevute set email = j->>'email' where id = rec.id returning * into rec;
  end if;
  return to_jsonb(rec);
end;
$$;

-- Le funzioni le può usare solo lo staff loggato
revoke execute on function public.sync_checkin(text, jsonb, text) from public, anon;
revoke execute on function public.registra_ricevuta(jsonb) from public, anon;
grant  execute on function public.sync_checkin(text, jsonb, text) to authenticated;
grant  execute on function public.registra_ricevuta(jsonb) to authenticated;

-- =========================================================
--  SICUREZZA (Row Level Security)
--  - Il sito (utente anonimo) può SOLO inviare iscrizioni e caricare foto
--  - Lo staff loggato (app + admin) può leggere e modificare tutto
-- =========================================================
alter table public.iscrizioni enable row level security;
alter table public.checkin    enable row level security;
alter table public.ricevute   enable row level security;
alter table public.config     enable row level security;

drop policy if exists "sito invia iscrizioni" on public.iscrizioni;
create policy "sito invia iscrizioni" on public.iscrizioni
  for insert to anon, authenticated
  with check (stato = 'Da valutare' and note_admin = '');

drop policy if exists "staff gestisce iscrizioni" on public.iscrizioni;
create policy "staff gestisce iscrizioni" on public.iscrizioni
  for all to authenticated using (true) with check (true);

drop policy if exists "staff checkin" on public.checkin;
create policy "staff checkin" on public.checkin
  for all to authenticated using (true) with check (true);

drop policy if exists "staff ricevute" on public.ricevute;
create policy "staff ricevute" on public.ricevute
  for all to authenticated using (true) with check (true);

drop policy if exists "staff config" on public.config;
create policy "staff config" on public.config
  for all to authenticated using (true) with check (true);

-- =========================================================
--  FOTO DELLE AUTO (Storage, privato: le vede solo lo staff)
-- =========================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('foto-iscrizioni', 'foto-iscrizioni', false, 8388608,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do nothing;

drop policy if exists "sito carica foto" on storage.objects;
create policy "sito carica foto" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'foto-iscrizioni');

drop policy if exists "staff vede foto" on storage.objects;
create policy "staff vede foto" on storage.objects
  for select to authenticated
  using (bucket_id = 'foto-iscrizioni');

drop policy if exists "staff elimina foto" on storage.objects;
create policy "staff elimina foto" on storage.objects
  for delete to authenticated
  using (bucket_id = 'foto-iscrizioni');

-- =========================================================
--  REALTIME: i telefoni si aggiornano da soli quando cambia qualcosa
-- =========================================================
do $$
begin
  begin alter publication supabase_realtime add table public.checkin;    exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.config;     exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.iscrizioni; exception when duplicate_object then null; end;
end $$;

-- =========================================================
--  PERMESSI DI BASE (i nuovi progetti Supabase non li danno più in automatico)
--  Le regole RLS qui sopra decidono poi riga per riga cosa si può fare.
-- =========================================================
grant usage on schema public to anon, authenticated;
grant insert on public.iscrizioni to anon;
grant select, insert, update, delete on public.iscrizioni, public.checkin, public.ricevute, public.config to authenticated;
grant usage, select on sequence public.ricevute_n_seq to authenticated;
