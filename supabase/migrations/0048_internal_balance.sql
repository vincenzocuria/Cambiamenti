-- Bilancio interno (solo amministratori): spese generali che non arrivano come fattura su Aruba
-- e saldi in banca inseriti a mano. Il resto si calcola da fatture, compensi, contratti e piani.

create table if not exists public.company_expenses (
  id uuid primary key default gen_random_uuid(),
  category text not null default 'other' check (
    category in (
      'rent', 'utilities', 'advisors', 'contributions', 'taxes', 'bank', 'insurance', 'equipment', 'staff', 'other'
    )
  ),
  description text not null check (char_length(description) between 1 and 300),
  amount numeric(12, 2) not null check (amount > 0),
  -- data della spesa, oppure prima scadenza se si ripete
  expense_date date not null,
  recurrence text not null default 'once' check (recurrence in ('once', 'monthly', 'quarterly', 'yearly')),
  -- ultima scadenza della spesa ricorrente (null = continua)
  end_date date check (end_date is null or end_date >= expense_date),
  notes text not null default '' check (char_length(notes) <= 1000),
  created_at timestamptz not null default now()
);
alter table public.company_expenses enable row level security;
drop policy if exists "company_expenses_admin" on public.company_expenses;
create policy "company_expenses_admin" on public.company_expenses for all to authenticated
  using ((select app.is_admin())) with check ((select app.is_admin()));

create table if not exists public.bank_balances (
  id uuid primary key default gen_random_uuid(),
  account text not null check (char_length(account) between 1 and 100),
  balance_date date not null,
  amount numeric(12, 2) not null,
  notes text not null default '' check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  unique (account, balance_date)
);
alter table public.bank_balances enable row level security;
drop policy if exists "bank_balances_admin" on public.bank_balances;
create policy "bank_balances_admin" on public.bank_balances for all to authenticated
  using ((select app.is_admin())) with check ((select app.is_admin()));
