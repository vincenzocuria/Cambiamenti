-- Piano finanziario: anagrafica fornitori con fattura collegata alla riga, tipo di rapporto della
-- riga e stima degli oneri a carico di Cambia-Menti (INPS gestione separata, INAIL, IRAP).

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  vat_number text not null default '' check (char_length(vat_number) <= 30),
  tax_code text not null default '' check (char_length(tax_code) <= 30),
  email text not null default '' check (char_length(email) <= 200),
  -- società di soci, amministratori o loro familiari: servizio reale a prezzo di mercato
  related_party boolean not null default false,
  notes text not null default '' check (char_length(notes) <= 1000),
  created_at timestamptz not null default now()
);
alter table public.suppliers enable row level security;
drop policy if exists "suppliers_all" on public.suppliers;
create policy "suppliers_all" on public.suppliers for all to authenticated
  using ((select app.is_staff())) with check ((select app.is_staff()));

alter table public.course_budget_lines add column if not exists supplier_id uuid
  references public.suppliers (id) on delete set null;
alter table public.course_budget_lines add column if not exists invoice_id uuid
  references public.invoices (id) on delete set null;
-- cococo = co.co.co. aliquota piena; cococo_reduced = co.co.co. pensionato o già iscritto ad altra
-- previdenza; occasional = prestazione occasionale; invoice = fattura (P.IVA, fornitore);
-- employee = dipendente; other = altro
alter table public.course_budget_lines add column if not exists contract_type text check (
  contract_type is null
  or contract_type in ('cococo', 'cococo_reduced', 'occasional', 'invoice', 'employee', 'other')
);
create index if not exists course_budget_lines_supplier_idx on public.course_budget_lines (supplier_id);
create index if not exists course_budget_lines_invoice_idx on public.course_budget_lines (invoice_id);

-- Oneri stimati a carico dell'ente, con aliquote modificabili
create table if not exists public.budget_charges (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(code) between 1 and 50),
  label text not null check (char_length(label) between 1 and 200),
  rate numeric(7, 4) not null check (rate >= 0 and rate <= 100),
  -- su cosa si applica: compensi co.co.co. (piena o ridotta), base IRAP stimata, totale
  base text not null check (base in ('cococo', 'cococo_reduced', 'irap', 'total')),
  to_confirm boolean not null default true,
  source text not null default '' check (char_length(source) <= 500),
  active boolean not null default true,
  sort integer not null default 0
);
alter table public.budget_charges enable row level security;
drop policy if exists "budget_charges_all" on public.budget_charges;
create policy "budget_charges_all" on public.budget_charges for all to authenticated
  using ((select app.is_staff())) with check ((select app.is_staff()));

insert into public.budget_charges (code, label, rate, base, to_confirm, source, sort) values
  ('inps_gs', 'INPS gestione separata, quota ente (2/3 di 35,03%)', 23.3533, 'cococo', false,
   'Circ. INPS n. 8 del 03/02/2026: co.co.co. senza altra previdenza 35,03% (33% IVS + 0,72% + 1,31% DIS-COLL), 2/3 a carico del committente', 1),
  ('inps_gs_reduced', 'INPS gestione separata ridotta, quota ente (2/3 di 24%)', 16, 'cococo_reduced', false,
   'Circ. INPS n. 8 del 03/02/2026: pensionati o iscritti ad altra previdenza 24%, 2/3 a carico del committente', 2),
  ('inail_cococo', 'INAIL co.co.co., quota ente (2/3 del premio)', 2.09, 'cococo', true,
   'Stima dal cedolino di novembre 2026 (quota collaboratore 25,36 € su 2.427 €): il tasso dipende dalla voce di tariffa, da confermare col consulente del lavoro', 3),
  ('inail_cococo_reduced', 'INAIL co.co.co. ridotta, quota ente (2/3 del premio)', 2.09, 'cococo_reduced', true,
   'Come sopra: il premio INAIL non dipende dalla previdenza del collaboratore', 4),
  ('irap', 'IRAP (stima su totale meno fatture e costi deducibili)', 3.9, 'irap', true,
   'Aliquota ordinaria 3,90% (D.Lgs. 446/1997): la Calabria può applicare maggiorazioni; compensi co.co.co. e occasionali non sono deducibili. Da confermare col commercialista', 5)
on conflict (code) do nothing;
