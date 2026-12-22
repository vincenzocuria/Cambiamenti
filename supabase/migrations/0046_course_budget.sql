-- Piano finanziario di rendicontazione del corso (scheda finanziaria B1–B4).
-- Ogni riga assegna una voce del piano costi regionale a una persona (o a un fornitore/costo)
-- con una percentuale dell'importo erogato oppure un importo fisso. I pagamenti si collegano
-- alle righe per avere pagato e residuo. I massimali per figura (Circ. Min. Lavoro 2/2009)
-- servono ai controlli; la fascia A/B/C è sulla persona.

-- Fascia della persona per i massimali (A ≥ 5 anni, B ≥ 3 anni, C junior)
alter table public.people add column if not exists pay_band text
  check (pay_band is null or pay_band in ('A', 'B', 'C'));

-- Testata del piano. Prima del corso si ripartisce l'importo approvato (preventivo); a
-- consuntivo gli importi si riportano sull'importo realmente erogato, uguale o minore.
-- null = si usano gli importi letti dai verbali (amount_budget / amount_recognized).
create table if not exists public.course_budgets (
  course_id uuid primary key references public.courses (id) on delete cascade,
  approved_amount numeric(12, 2) check (approved_amount is null or approved_amount >= 0),
  total_amount numeric(12, 2) check (total_amount is null or total_amount >= 0),
  template_name text not null default '' check (char_length(template_name) <= 200),
  notes text not null default '' check (char_length(notes) <= 2000),
  updated_at timestamptz not null default now()
);
alter table public.course_budgets enable row level security;
drop policy if exists "course_budgets_all" on public.course_budgets;
create policy "course_budgets_all" on public.course_budgets for all to authenticated
  using ((select app.is_staff())) with check ((select app.is_staff()));

-- Righe del piano
create table if not exists public.course_budget_lines (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  -- voce del piano costi regionale, es. 'B.2.1'
  item_code text not null check (item_code ~ '^B\.[1-4]\.[0-9]+$'),
  -- sottovoce libera, es. «Assistenza FAD»
  label text not null default '' check (char_length(label) <= 300),
  person_id uuid references public.people (id) on delete set null,
  -- fornitore o costo quando non è una persona (es. ACUS, INAIL, gettoni presenza)
  payee text not null default '' check (char_length(payee) <= 200),
  figure text not null default 'other' check (
    figure in ('teacher', 'tutor', 'tutor_fad', 'coordinator', 'director', 'consultant', 'admin',
               'designer', 'supplier', 'cost', 'other')
  ),
  percent numeric(7, 4) check (percent is null or (percent >= 0 and percent <= 100)),
  amount numeric(12, 2) check (amount is null or amount >= 0),
  hours numeric(8, 2) check (hours is null or hours >= 0),
  days numeric(6, 2) check (days is null or days >= 0),
  sort integer not null default 0,
  notes text not null default '' check (char_length(notes) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists course_budget_lines_course_idx on public.course_budget_lines (course_id, sort);
create index if not exists course_budget_lines_person_idx on public.course_budget_lines (person_id);
alter table public.course_budget_lines enable row level security;
drop policy if exists "course_budget_lines_all" on public.course_budget_lines;
create policy "course_budget_lines_all" on public.course_budget_lines for all to authenticated
  using ((select app.is_staff())) with check ((select app.is_staff()));

-- Quota obiettivo di una persona sul corso (es. quota socio): percentuale dell'importo erogato
-- che deve risultare dalla somma delle sue righe.
create table if not exists public.course_budget_shares (
  course_id uuid not null references public.courses (id) on delete cascade,
  person_id uuid not null references public.people (id) on delete cascade,
  percent numeric(7, 4) not null check (percent >= 0 and percent <= 100),
  notes text not null default '' check (char_length(notes) <= 500),
  primary key (course_id, person_id)
);
alter table public.course_budget_shares enable row level security;
drop policy if exists "course_budget_shares_all" on public.course_budget_shares;
create policy "course_budget_shares_all" on public.course_budget_shares for all to authenticated
  using ((select app.is_staff())) with check ((select app.is_staff()));

-- Modelli di ripartizione riutilizzabili (righe e quote in JSON)
create table if not exists public.budget_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 1 and 200),
  lines jsonb not null default '[]'::jsonb,
  shares jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.budget_templates enable row level security;
drop policy if exists "budget_templates_all" on public.budget_templates;
create policy "budget_templates_all" on public.budget_templates for all to authenticated
  using ((select app.is_staff())) with check ((select app.is_staff()));

-- Massimali per figura. program '' = validi per tutti; un avviso (courses.funding_program)
-- può avere i suoi, che prevalgono.
create table if not exists public.rate_caps (
  id uuid primary key default gen_random_uuid(),
  program text not null default '' check (char_length(program) <= 300),
  figure text not null check (
    figure in ('teacher', 'tutor', 'tutor_fad', 'coordinator', 'director', 'consultant', 'admin',
               'designer', 'cococo')
  ),
  band text not null default '' check (band in ('', 'A', 'B', 'C')),
  unit text not null check (unit in ('hour', 'day', 'month')),
  max_amount numeric(10, 2) not null check (max_amount >= 0),
  -- giorni massimi al mese (coordinatori 15, consulenti 10)
  max_days_month integer check (max_days_month is null or max_days_month between 1 and 31),
  source text not null default '' check (char_length(source) <= 300),
  unique (program, figure, band, unit)
);
alter table public.rate_caps enable row level security;
drop policy if exists "rate_caps_all" on public.rate_caps;
create policy "rate_caps_all" on public.rate_caps for all to authenticated
  using ((select app.is_staff())) with check ((select app.is_staff()));

insert into public.rate_caps (program, figure, band, unit, max_amount, max_days_month, source) values
  ('', 'teacher', 'A', 'hour', 100, null, 'Circ. Min. Lavoro 2/2009'),
  ('', 'teacher', 'B', 'hour', 80, null, 'Circ. Min. Lavoro 2/2009'),
  ('', 'teacher', 'C', 'hour', 50, null, 'Circ. Min. Lavoro 2/2009'),
  ('', 'tutor', '', 'hour', 30, null, 'Circ. Min. Lavoro 2/2009'),
  ('', 'tutor_fad', '', 'hour', 50, null, 'Circ. Min. Lavoro 2/2009'),
  ('', 'coordinator', '', 'day', 150, 15, 'Circ. Min. Lavoro 2/2009'),
  ('', 'consultant', 'A', 'day', 500, 10, 'Circ. Min. Lavoro 2/2009'),
  ('', 'consultant', 'B', 'day', 300, 10, 'Circ. Min. Lavoro 2/2009'),
  ('', 'consultant', 'C', 'day', 200, 10, 'Circ. Min. Lavoro 2/2009'),
  ('', 'cococo', 'A', 'month', 3000, null, 'Circ. Min. Lavoro 2/2009'),
  ('', 'cococo', 'B', 'month', 2000, null, 'Circ. Min. Lavoro 2/2009'),
  ('', 'cococo', 'C', 'month', 1200, null, 'Circ. Min. Lavoro 2/2009'),
  ('', 'cococo', '', 'month', 5000, null, 'Circ. Min. Lavoro 2/2009: cumulo incarichi stesso progetto')
on conflict (program, figure, band, unit) do nothing;

-- Pagamento collegato alla riga del piano (per pagato e residuo)
alter table public.course_payments add column if not exists budget_line_id uuid
  references public.course_budget_lines (id) on delete set null;
create index if not exists course_payments_budget_line_idx on public.course_payments (budget_line_id);
