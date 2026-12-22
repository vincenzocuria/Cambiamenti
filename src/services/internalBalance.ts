import { supabase } from '../lib/supabase'
import type { BudgetCharge, CourseBudget, CourseBudgetLine } from '../lib/courseBudget'
import type {
  BalanceContract,
  BalanceCourse,
  BalanceInvoice,
  BalanceInvoiceCourse,
  BalancePayment,
  BalanceStaff,
  BankBalance,
  CompanyExpense,
  InternalBalanceInput,
} from '../lib/internalBalance'
import { fullName } from '../lib/format'

export interface InternalBalanceData {
  input: InternalBalanceInput
  /** false se la migrazione 0048 non è ancora applicata. */
  enabled: boolean
}

const PAGE = 1000

/** Legge tutta la tabella: Supabase restituisce al massimo 1000 righe per volta. */
async function readAll<T>(table: string, columns: string, orderBy = ['id']): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE) {
    // Ordine completo sulla chiave: senza, le pagine possono ripetere o saltare righe
    let query = supabase.from(table).select(columns)
    for (const column of orderBy) query = query.order(column)
    const { data, error } = await query.range(from, from + PAGE - 1)
    if (error) throw error
    rows.push(...((data ?? []) as unknown as T[]))
    if (!data || data.length < PAGE) return rows
  }
}

const num = (v: unknown): number | null => (v == null ? null : Number(v))

export async function loadInternalBalance(): Promise<InternalBalanceData> {
  const [
    courses, invoices, invoiceCourses, payments, contracts, staff, people, reports, budgets, budgetLines, charges,
    expensesRes, bankRes,
  ] = await Promise.all([
    readAll<BalanceCourse>('courses', 'id, code, name, edition, end_date'),
    readAll<BalanceInvoice>(
      'invoices',
      'id, direction, status, doc_type, number, invoice_date, counterpart_name, taxable, total, paid_at',
    ),
    readAll<BalanceInvoiceCourse>('invoice_courses', 'invoice_id, course_id, kind, amount', ['invoice_id', 'line_index']),
    readAll<BalancePayment>(
      'course_payments',
      'id, course_id, direction, person_id, amount, paid_on, period, contract_id, budget_line_id',
    ),
    readAll<BalanceContract>('collaboration_contracts', 'id, person_id, gross_amount, status'),
    readAll<BalanceStaff>('course_staff', 'course_id, person_id, hours, hourly_rate', ['course_id', 'person_id', 'role']),
    readAll<{ id: string; first_name: string; last_name: string }>('people', 'id, first_name, last_name'),
    readAll<InternalBalanceInput['reports'][number]>(
      'course_report_lines',
      'course_id, amount_budget, amount_recognized, protocol_date',
    ),
    readAll<CourseBudget>('course_budgets', 'course_id, approved_amount, total_amount', ['course_id']),
    readAll<CourseBudgetLine>('course_budget_lines', '*'),
    readAll<BudgetCharge>('budget_charges', '*'),
    supabase.from('company_expenses').select('*').order('expense_date', { ascending: false }),
    supabase.from('bank_balances').select('*').order('balance_date', { ascending: false }),
  ])
  // 42P01 / PGRST205: tabella assente, la migrazione 0048 non è ancora applicata
  const missing = [expensesRes.error, bankRes.error].some((e) => e?.code === '42P01' || e?.code === 'PGRST205')
  if (!missing) {
    if (expensesRes.error) throw expensesRes.error
    if (bankRes.error) throw bankRes.error
  }

  return {
    enabled: !missing,
    input: {
      courses,
      invoices: invoices.map((i) => ({ ...i, taxable: num(i.taxable), total: num(i.total) })),
      invoiceCourses: invoiceCourses.map((l) => ({ ...l, amount: num(l.amount) })),
      payments: payments.map((p) => ({ ...p, amount: Number(p.amount) })),
      contracts: contracts.map((c) => ({ ...c, gross_amount: num(c.gross_amount) })),
      staff: staff.map((s) => ({ ...s, hours: num(s.hours), hourly_rate: num(s.hourly_rate) })),
      people: Object.fromEntries(people.map((p) => [p.id, fullName(p)])),
      reports: reports.map((r) => ({
        ...r,
        amount_budget: num(r.amount_budget),
        amount_recognized: num(r.amount_recognized),
      })),
      budgets: budgets.map((b) => ({
        ...b,
        approved_amount: num(b.approved_amount),
        total_amount: num(b.total_amount),
      })),
      budgetLines: budgetLines.map((l) => ({
        ...l,
        percent: num(l.percent),
        amount: num(l.amount),
        hours: num(l.hours),
        days: num(l.days),
      })),
      charges: charges.map((c) => ({ ...c, rate: Number(c.rate) })),
      expenses: ((expensesRes.data ?? []) as CompanyExpense[]).map((e) => ({ ...e, amount: Number(e.amount) })),
      bankBalances: ((bankRes.data ?? []) as BankBalance[]).map((b) => ({ ...b, amount: Number(b.amount) })),
    },
  }
}

export type ExpenseInput = Omit<CompanyExpense, 'id'>

export async function saveExpense(input: ExpenseInput, id?: string): Promise<void> {
  const { error } = id
    ? await supabase.from('company_expenses').update(input).eq('id', id)
    : await supabase.from('company_expenses').insert(input)
  if (error) throw error
}

export async function deleteExpense(id: string): Promise<void> {
  const { error } = await supabase.from('company_expenses').delete().eq('id', id)
  if (error) throw error
}

/** Salva il saldo del conto a quella data; se c'è già, lo sostituisce. */
export async function saveBankBalance(input: Omit<BankBalance, 'id'>): Promise<void> {
  const { error } = await supabase.from('bank_balances').upsert(input, { onConflict: 'account,balance_date' })
  if (error) throw error
}

export async function deleteBankBalance(id: string): Promise<void> {
  const { error } = await supabase.from('bank_balances').delete().eq('id', id)
  if (error) throw error
}
