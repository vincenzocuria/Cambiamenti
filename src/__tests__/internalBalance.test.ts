import { describe, expect, it } from 'vitest'
import type { BudgetCharge, CourseBudgetLine } from '../lib/courseBudget'
import {
  computeInternalBalance,
  expenseDates,
  type BalanceInvoice,
  type InternalBalanceInput,
} from '../lib/internalBalance'

const TODAY = '2026-12-22'

const invoice = (over: Partial<BalanceInvoice> & { id: string }): BalanceInvoice => ({
  direction: 'in',
  status: 'imported',
  doc_type: 'TD01',
  number: over.id,
  invoice_date: '2026-10-01',
  counterpart_name: 'Fornitore Srl',
  taxable: null,
  total: null,
  paid_at: null,
  ...over,
})

const charge = (code: string, rate: number, base: BudgetCharge['base']): BudgetCharge => ({
  id: code, code, label: code, rate, base, to_confirm: false, source: '', active: true, sort: 0,
})

const line = (over: Partial<CourseBudgetLine> & { id: string }): CourseBudgetLine => ({
  course_id: 'c1', item_code: 'B.2.1', label: '', person_id: null, payee: '', supplier_id: null, invoice_id: null,
  contract_type: null, figure: 'other', percent: null, amount: 0, hours: null, days: null, sort: 0, notes: '',
  created_at: '', ...over,
})

const base = (over: Partial<InternalBalanceInput> = {}): InternalBalanceInput => ({
  courses: [], invoices: [], invoiceCourses: [], payments: [], contracts: [], staff: [], people: {}, reports: [],
  budgets: [], budgetLines: [], charges: [], expenses: [], bankBalances: [], ...over,
})

const course = (id: string) => ({ id, code: '1', name: `Corso ${id}`, edition: 'ED1', end_date: '2026-05-01' })

describe('expenseDates', () => {
  it('ripete ogni mese, con il 31 sull’ultimo giorno dei mesi corti', () => {
    expect(expenseDates({ expense_date: '2025-12-31', recurrence: 'monthly', end_date: null }, '2026-03-30')).toEqual([
      '2025-12-31', '2026-01-31', '2026-02-28',
    ])
  })
  it('si ferma all’ultima scadenza e ignora le spese future', () => {
    expect(expenseDates({ expense_date: '2026-01-10', recurrence: 'quarterly', end_date: '2026-07-10' }, TODAY)).toHaveLength(3)
    expect(expenseDates({ expense_date: '2027-01-10', recurrence: 'once', end_date: null }, TODAY)).toEqual([])
  })
})

describe('computeInternalBalance', () => {
  it('tiene fuori dai ricavi indennità e bozze e sottrae le note di credito', () => {
    const b = computeInternalBalance(
      base({
        courses: [course('c1')],
        invoices: [
          invoice({ id: 'saldo', direction: 'out', taxable: 1000, total: 1000 }),
          invoice({ id: 'ind', direction: 'out', doc_type: 'TD05', taxable: 300, total: 300 }),
          invoice({ id: 'privato', direction: 'out', taxable: 100, total: 122, paid_at: '2026-10-01' }),
          invoice({ id: 'bozza', direction: 'out', status: 'draft', taxable: 999, total: 999 }),
          invoice({ id: 'acq', taxable: 100, total: 122 }),
          invoice({ id: 'nc', doc_type: 'TD04', taxable: 50, total: 61 }),
        ],
        invoiceCourses: [
          { invoice_id: 'saldo', course_id: 'c1', kind: 'balance', amount: 1000 },
          { invoice_id: 'ind', course_id: 'c1', kind: 'allowance', amount: 300 },
        ],
      }),
      2026,
      TODAY,
    )
    expect(b.certain).toMatchObject({ courseRevenue: 1000, otherRevenue: 100, revenue: 1100, invoices: 61, result: 1039 })
    expect(b.allowances).toBe(300)
    expect(b.cash.receivableTotal).toBe(1000)
    expect(b.cash.allowancesToReceive).toBe(300)
  })

  it('conta il contratto una volta sola: cedolini certi, il resto impegnato, incarichi del corso esclusi', () => {
    const b = computeInternalBalance(
      base({
        courses: [course('c1')],
        people: { p1: 'Rossi Anna', p2: 'Verdi Luca' },
        contracts: [
          { id: 'k1', person_id: 'p1', gross_amount: 10000, status: 'firmato' },
          { id: 'k2', person_id: 'p1', gross_amount: 9000, status: 'bozza' },
        ],
        payments: [
          { id: 'x', course_id: 'c1', direction: 'out', person_id: 'p1', amount: 4000, paid_on: '2026-11-30', period: '2026-11-01', contract_id: 'k1' },
        ],
        staff: [
          { course_id: 'c1', person_id: 'p1', hours: 10, hourly_rate: 50 },
          { course_id: 'c1', person_id: 'p2', hours: 10, hourly_rate: 20 },
        ],
        charges: [charge('inps', 20, 'cococo')],
      }),
      null,
      TODAY,
    )
    expect(b.certain.staff).toBe(4000)
    expect(b.committed.contracts.map((x) => x.amount)).toEqual([6000])
    expect(b.committed.courseCosts.map((x) => [x.label, x.amount])).toEqual([['Verdi Luca', 200]])
    expect(b.estimated.charges).toMatchObject([{ key: 'contributions', amount: 2000 }])
  })

  it('riconosce la fattura della riga del piano e non la conta due volte', () => {
    const b = computeInternalBalance(
      base({
        courses: [course('c1')],
        invoices: [
          invoice({ id: 'f1', counterpart_name: 'BIANCHI MARIA', total: 70 }),
          invoice({ id: 'saldo', direction: 'out', taxable: 1000, total: 1000 }),
        ],
        invoiceCourses: [{ invoice_id: 'saldo', course_id: 'c1', kind: 'balance', amount: 1000 }],
        budgets: [{ course_id: 'c1', approved_amount: 1000, total_amount: 1000 }],
        budgetLines: [
          line({ id: 'l1', item_code: 'B.1.2', payee: 'Bianchi Maria', amount: 70 }),
          line({ id: 'l2', payee: 'Commissione', amount: 105 }),
        ],
      }),
      null,
      TODAY,
    )
    expect(b.certain.invoices).toBe(70)
    expect(b.committed.courseCosts.map((x) => x.amount)).toEqual([105])
    expect(b.estimated.charges).toEqual([])
    expect(b.courses[0]).toMatchObject({ hasPlan: true, costs: 175, margin: 825 })
    expect(b.warnings.some((w) => w.key === 'link-l1')).toBe(true)
  })

  it('non aggiunge INPS e INAIL alle righe co.co.co. del piano (sono costo totale)', () => {
    const b = computeInternalBalance(
      base({
        courses: [course('c1')],
        invoices: [invoice({ id: 'saldo', direction: 'out', taxable: 1000, total: 1000 })],
        invoiceCourses: [{ invoice_id: 'saldo', course_id: 'c1', kind: 'balance', amount: 1000 }],
        budgets: [{ course_id: 'c1', approved_amount: 1000, total_amount: 1000 }],
        budgetLines: [line({ id: 'l1', item_code: 'B.2.5', person_id: 'p1', contract_type: 'cococo', figure: 'tutor', amount: 600 })],
        people: { p1: 'Rossi Anna' },
        charges: [charge('inps', 20, 'cococo')],
      }),
      null,
      TODAY,
    )
    expect(b.estimated.charges.find((c) => c.key === 'contributions')).toBeUndefined()
    expect(b.courses[0]).toMatchObject({ costs: 600, charges: 0, margin: 400 })
  })

  it('stima il 7% FormAres solo per i corsi senza la fattura, anche se ne copre due', () => {
    const ids = ['c1', 'c2', 'c3', 'c4']
    const amounts = [25849.8, 21616.5, 21804.6, 10000]
    const b = computeInternalBalance(
      base({
        courses: ids.map(course),
        invoices: [
          invoice({ id: 'saldo', direction: 'out', taxable: 79270.9, total: 79270.9 }),
          invoice({ id: 'uno', total: 1809.49 }),
          invoice({ id: 'due', total: 3039.48 }),
        ],
        invoiceCourses: ids.map((id, i) => ({ invoice_id: 'saldo', course_id: id, kind: 'balance', amount: amounts[i] })),
      }),
      null,
      TODAY,
    )
    expect(b.estimated.charges).toMatchObject([{ key: 'formares', amount: 700 }])
  })

  it('mette il futuro solo nell’anno in corso e i corsi non fatturati tra le stime', () => {
    const input = base({
      courses: [course('c1'), course('c2')],
      budgets: [{ course_id: 'c1', approved_amount: 5000, total_amount: null }],
      expenses: [
        { id: 'e', category: 'rent', description: 'Affitto', amount: 500, expense_date: '2025-11-28', recurrence: 'monthly', end_date: null, notes: '' },
      ],
    })
    const now = computeInternalBalance(input, 2026, TODAY)
    expect(now.estimated.revenueTotal).toBe(5000)
    expect(now.certain.expenses).toBe(5500)
    expect(now.committed.expenses.map((x) => x.amount)).toEqual([500])
    expect(now.warnings.some((w) => w.key === 'amount-c2')).toBe(true)
    const past = computeInternalBalance(input, 2025, TODAY)
    expect(past.certain.expenses).toBe(1000)
    expect(past.estimated.revenueTotal + past.committed.costs).toBe(0)
  })

  it('usa l’ultimo saldo di ogni conto e toglie gli incassi già registrati', () => {
    const b = computeInternalBalance(
      base({
        courses: [course('c1')],
        invoices: [invoice({ id: 'saldo', direction: 'out', taxable: 1000, total: 1000 })],
        invoiceCourses: [{ invoice_id: 'saldo', course_id: 'c1', kind: 'balance', amount: 1000 }],
        payments: [{ id: 'i', course_id: 'c1', direction: 'in', person_id: null, amount: 400, paid_on: '2026-11-26' }],
        bankBalances: [
          { id: 'b1', account: 'BPER', balance_date: '2026-11-30', amount: 10, notes: '' },
          { id: 'b2', account: 'BPER', balance_date: '2026-12-20', amount: 25, notes: '' },
        ],
      }),
      null,
      TODAY,
    )
    expect(b.cash.bank).toBe(25)
    expect(b.cash.receivableTotal).toBe(600)
  })
})
