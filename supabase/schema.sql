-- Schemasynk: databas i Supabase (Postgres)
-- Kör hela filen i Supabase -> SQL Editor.

-- 1. Kurser: vilken TimeEdit-länk som hör till vilken Canvas-kalender
create table if not exists courses (
  id uuid primary key default gen_random_uuid(),
  course_code text not null unique,            -- t.ex. D0031N
  name text,
  timeedit_url text not null,                  -- schemalänken (.html eller .json)
  canvas_context_code text not null,           -- course_<id>, eller user_<id> vid test
  created_at timestamptz not null default now()
);

-- 2. Schemahändelse (dataobjektet i Figur 3)
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  timeedit_id text not null,                   -- reservationens id i TimeEdit
  start_at timestamptz not null,               -- lagras i UTC
  end_at timestamptz not null,
  event_type text,                             -- t.ex. Lesson
  timeedit_location text,                      -- plats enligt TimeEdit (t.ex. "Zoom, A1301*")
  teachers text,
  meeting_link text,                           -- Zoom-länk från TimeEdit ("Möteslänk"), om den finns
  custom_location text,                        -- kursansvarigs komplettering
  custom_description text,                     -- beskrivning, länkar, material
  source_hash text not null,                   -- fingeravtryck av TimeEdit-fälten (upptäcker ändringar)
  canvas_event_id bigint,                      -- Canvas id, behövs för PUT och DELETE
  status text not null default 'fetched'
    check (status in ('fetched', 'completed', 'published', 'changed', 'removed')),
  last_published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, timeedit_id)
);
create index if not exists events_course_start_idx on events (course_id, start_at);

-- 3. Logg över anrop mot TimeEdit och Canvas (spårbarhet, bra för VG)
create table if not exists sync_log (
  id bigint generated always as identity primary key,
  course_id uuid references courses(id) on delete cascade,
  event_id uuid references events(id) on delete set null,
  action text not null,                        -- IMPORT | POST | PUT | DELETE
  ok boolean not null,
  http_status int,
  message text,
  created_at timestamptz not null default now()
);

-- Row Level Security: ingen åtkomst utan nyckel. Servern använder service_role-nyckeln,
-- som kringgår RLS. Webbläsaren pratar aldrig direkt med databasen.
alter table courses  enable row level security;
alter table events   enable row level security;
alter table sync_log enable row level security;

-- Exempel (byt ut värdena, eller lägg till kursen i gränssnittet):
-- insert into courses (course_code, name, timeedit_url, canvas_context_code)
-- values ('D0031N', 'Enterprise Architecture & SOA', 'https://cloud.timeedit.net/ltu/web/schedule1/....html', 'user_1234');
