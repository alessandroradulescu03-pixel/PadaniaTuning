-- =========================================================
--  PADANIA TUNING · PARCHEGGIO
--  Mappe del piazzale (una per location, riusabili) e stato dei posti in tempo reale.
--  Incolla in: Supabase → SQL Editor → Run (si può rilanciare)
-- =========================================================

create table if not exists public.parcheggio_mappe (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null default '',
  img        text not null default '',      -- screenshot satellitare compresso (data URL JPEG)
  w          int  not null default 1000,    -- dimensioni dell'immagine in pixel
  h          int  not null default 1000,
  posti      jsonb not null default '[]'::jsonb,  -- [{id, n, z, g, x, y, w, h, r}]
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.parcheggio_posti (
  mappa  uuid not null references public.parcheggio_mappe(id) on delete cascade,
  s      text not null,                     -- id del posto
  occ    boolean not null default false,    -- true = occupato (rosso)
  u      bigint not null default 0,         -- ultima modifica (ms)
  by     text not null default '',          -- chi l'ha cambiato
  primary key (mappa, s)
);

alter table public.parcheggio_mappe enable row level security;
alter table public.parcheggio_posti enable row level security;

drop policy if exists "staff mappe" on public.parcheggio_mappe;
create policy "staff mappe" on public.parcheggio_mappe
  for all to authenticated using (true) with check (true);

drop policy if exists "staff posti" on public.parcheggio_posti;
create policy "staff posti" on public.parcheggio_posti
  for all to authenticated using (true) with check (true);

grant select, insert, update, delete on public.parcheggio_mappe, public.parcheggio_posti to authenticated;

do $$
begin
  begin alter publication supabase_realtime add table public.parcheggio_posti; exception when duplicate_object then null; end;
end $$;
