import {
  budgetBases,
  computeBudget,
  effectiveContract,
  lineAmount,
  round2,
  type BudgetCharge,
  type CourseBudget,
  type CourseBudgetLine,
} from './courseBudget'
import type { ContractStatus } from './collaborationContract'
import { formatCourseEdition } from './format'
import { euro as fmt } from './paymentsSummary'
import { matchesSearch } from './matchesSearch'
import type { CoursePayment, CourseReportLine } from '../types/db'

/**
 * Bilancio interno (non ufficiale): quanto è certo, quanto è già impegnato, quanto è stimato.
 *
 * - certo: fatture emesse e ricevute, compensi registrati, spese generali già scadute;
 * - impegnato: quello che resta dei contratti e degli incarichi, spese ricorrenti fino a fine anno;
 * - stimato: importi dei corsi non ancora fatturati, contributi, IRAP, quota FormAres.
 *
 * Il certo va nell'anno del documento; impegnato e stimato vanno nell'anno in corso, perché
 * devono ancora avvenire. Le indennità degli allievi sono partite di giro, fuori dai ricavi.
 * Gli acquisti contano IVA compresa: i corsi si fatturano esenti e l'IVA resta un costo.
 */

export const FORMARES_PERCENT = 7
const DESIGN_ITEM = 'B.1.2'

export type ExpenseCategory =
  | 'rent' | 'utilities' | 'advisors' | 'contributions' | 'taxes'
  | 'bank' | 'insurance' | 'equipment' | 'staff' | 'other'

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  rent: 'Affitto',
  utilities: 'Utenze',
  advisors: 'Commercialista e consulenti',
  contributions: 'Contributi INPS e INAIL (quota azienda)',
  taxes: 'Imposte (IRAP, IRES, diritti)',
  bank: 'Banca',
  insurance: 'Assicurazioni',
  equipment: 'Attrezzature e materiali',
  staff: 'Personale',
  other: 'Altro',
}

export type Recurrence = 'once' | 'monthly' | 'quarterly' | 'yearly'

export const RECURRENCE_LABELS: Record<Recurrence, string> = {
  once: 'Una volta',
  monthly: 'Ogni mese',
  quarterly: 'Ogni tre mesi',
  yearly: 'Ogni anno',
}

export interface CompanyExpense {
  id: string
  category: ExpenseCategory
  description: string
  amount: number
  expense_date: string
  recurrence: Recurrence
  end_date: string | null
  notes: string
}

export interface BankBalance {
  id: string
  account: string
  balance_date: string
  amount: number
  notes: string
}

export interface BalanceInvoice {
  id: string
  direction: 'in' | 'out'
  status: string
  doc_type: string
  number: string
  invoice_date: string | null
  counterpart_name: string
  taxable: number | null
  total: number | null
  paid_at: string | null
}

export interface BalanceInvoiceCourse {
  invoice_id: string
  course_id: string
  kind: string
  amount: number | null
}

export interface BalanceCourse {
  id: string
  code: string
  name: string
  edition: string
  end_date: string | null
}

export interface BalanceStaff {
  course_id: string
  person_id: string
  hours: number | null
  hourly_rate: number | null
}

export interface BalanceContract {
  id: string
  person_id: string
  gross_amount: number | null
  status: ContractStatus
}

export type BalancePayment = Pick<
  CoursePayment,
  'id' | 'course_id' | 'direction' | 'person_id' | 'amount' | 'paid_on' | 'period' | 'contract_id'
> & { budget_line_id?: string | null }

export interface InternalBalanceInput {
  courses: BalanceCourse[]
  invoices: BalanceInvoice[]
  invoiceCourses: BalanceInvoiceCourse[]
  payments: BalancePayment[]
  contracts: BalanceContract[]
  staff: BalanceStaff[]
  /** Nome per esteso (cognome e nome) delle persone, per id. */
  people: Record<string, string>
  reports: Pick<CourseReportLine, 'course_id' | 'amount_budget' | 'amount_recognized' | 'protocol_date'>[]
  budgets: Pick<CourseBudget, 'course_id' | 'approved_amount' | 'total_amount'>[]
  budgetLines: CourseBudgetLine[]
  charges: BudgetCharge[]
  expenses: CompanyExpense[]
  bankBalances: BankBalance[]
}

export interface BalanceItem {
  key: string
  label: string
  amount: number
  detail?: string
  to?: string
}

export interface CourseBalance {
  course: BalanceCourse
  label: string
  /** Importo del corso: fatturato, oppure erogato/approvato se non ancora fatturato. */
  revenue: number | null
  invoiced: boolean
  hasPlan: boolean
  /** Costi noti: righe del piano, oppure incarichi con ore e tariffa e quota FormAres. */
  costs: number
  charges: number
  /** Importo meno costi e oneri; null se manca il piano o l'importo. */
  margin: number | null
}

export interface InternalBalance {
  /** Anni con documenti, dal più recente. */
  years: number[]
  certain: {
    courseRevenue: number
    otherRevenue: number
    revenue: number
    invoices: number
    staff: number
    expenses: number
    costs: number
    result: number
  }
  committed: { contracts: BalanceItem[]; courseCosts: BalanceItem[]; expenses: BalanceItem[]; costs: number }
  estimated: { revenue: BalanceItem[]; revenueTotal: number; charges: BalanceItem[]; costs: number }
  /** Certo meno impegnato. */
  afterCommitted: number
  /** Certo meno impegnato, più ricavi e meno costi stimati. */
  afterEstimated: number
  /** Indennità degli allievi fatturate (partita di giro). */
  allowances: number
  cash: {
    accounts: BankBalance[]
    bank: number | null
    receivable: BalanceItem[]
    receivableTotal: number
    /** Indennità ancora da incassare e da girare agli allievi. */
    allowancesToReceive: number
    toPay: number
  }
  courses: CourseBalance[]
  warnings: { key: string; text: string; to?: string }[]
}

const num = (v: number | string | null | undefined): number => (v == null ? 0 : Number(v))
const sum = <T,>(list: T[], pick: (x: T) => number): number => round2(list.reduce((n, x) => n + pick(x), 0))
const near = (a: number, b: number) => Math.abs(a - b) < 0.015
const yearOf = (date: string | null | undefined): number | null => (date ? Number(date.slice(0, 4)) : null)
const sign = (inv: Pick<BalanceInvoice, 'doc_type'>) => (inv.doc_type === 'TD04' ? -1 : 1)

/** Date in cui cade la spesa, fino a `until` compreso (YYYY-MM-DD). */
export function expenseDates(
  e: Pick<CompanyExpense, 'expense_date' | 'recurrence' | 'end_date'>,
  until: string,
): string[] {
  const limit = e.end_date && e.end_date < until ? e.end_date : until
  if (e.recurrence === 'once') return e.expense_date <= until ? [e.expense_date] : []
  const step = { monthly: 1, quarterly: 3, yearly: 12 }[e.recurrence]
  const [y, m, d] = e.expense_date.split('-').map(Number)
  const dates: string[] = []
  for (let i = 0; ; i += step) {
    const month = m - 1 + i
    const year = y + Math.floor(month / 12)
    const mm = month % 12
    // Il 31 cade sull'ultimo giorno dei mesi più corti
    const day = Math.min(d, new Date(Date.UTC(year, mm + 1, 0)).getUTCDate())
    const date = `${year}-${String(mm + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    if (date > limit) return dates
    dates.push(date)
  }
}

export function courseLabel(c: BalanceCourse): string {
  return [c.code, c.name, formatCourseEdition(c.edition)].filter(Boolean).join(' · ')
}

/**
 * Bilancio di un anno (`year`) o di tutto il periodo (`null`).
 * `today` è il giorno locale in formato YYYY-MM-DD.
 */
export function computeInternalBalance(
  input: InternalBalanceInput,
  year: number | null,
  today: string,
): InternalBalance {
  const currentYear = Number(today.slice(0, 4))
  const inYear = (date: string | null | undefined) => year == null || yearOf(date) === year
  // Quello che deve ancora avvenire si vede solo nell'anno in corso (o su tutto il periodo)
  const showFuture = year == null || year === currentYear
  const warnings: InternalBalance['warnings'] = []

  const invoices = input.invoices.filter((i) => i.status !== 'draft')
  const issued = invoices.filter((i) => i.direction === 'out')
  const received = invoices.filter((i) => i.direction === 'in')
  const linksOf = new Map<string, BalanceInvoiceCourse[]>()
  for (const l of input.invoiceCourses) linksOf.set(l.invoice_id, [...(linksOf.get(l.invoice_id) ?? []), l])

  // ---- Ricavi certi ----
  const allowanceOf = (inv: BalanceInvoice) =>
    sum((linksOf.get(inv.id) ?? []).filter((l) => l.kind === 'allowance'), (l) => num(l.amount))
  const revenueOf = (inv: BalanceInvoice) =>
    round2(sign(inv) * (num(inv.taxable ?? inv.total) - allowanceOf(inv)))
  const hasCourse = (inv: BalanceInvoice) => (linksOf.get(inv.id) ?? []).length > 0
  const issuedInYear = issued.filter((i) => inYear(i.invoice_date))
  const courseRevenue = sum(issuedInYear.filter(hasCourse), revenueOf)
  const otherRevenue = sum(issuedInYear.filter((i) => !hasCourse(i)), revenueOf)
  const revenue = round2(courseRevenue + otherRevenue)
  const allowances = sum(issuedInYear, (i) => sign(i) * allowanceOf(i))

  // ---- Costi certi ----
  const costOf = (inv: BalanceInvoice) => round2(sign(inv) * num(inv.total ?? inv.taxable))
  const invoiceCosts = sum(received.filter((i) => inYear(i.invoice_date)), costOf)

  const lineById = new Map(input.budgetLines.map((l) => [l.id, l]))
  const personName = (id: string | null) => (id ? (input.people[id] ?? '') : '')
  /** Chi fattura: i suoi compensi sono già nelle fatture ricevute. */
  const invoicesOf = (name: string) =>
    name.trim() ? received.filter((i) => i.doc_type !== 'TD04' && matchesSearch(i.counterpart_name, name)) : []
  const validContracts = input.contracts.filter((c) => c.status === 'firmato' || c.status === 'concluso')
  const contractPeople = new Set(validContracts.map((c) => c.person_id))
  const outgoing = input.payments.filter((p) => p.direction === 'out')
  const isPayslip = (p: BalancePayment) => Boolean(p.contract_id || p.period)
  const paidByInvoice = (p: BalancePayment) => {
    if (isPayslip(p)) return false
    const line = p.budget_line_id ? lineById.get(p.budget_line_id) : undefined
    if (line && (line.invoice_id || line.supplier_id || line.contract_type === 'invoice')) return true
    return !(p.person_id && contractPeople.has(p.person_id)) && invoicesOf(personName(p.person_id)).length > 0
  }
  const staffPayments = outgoing.filter((p) => !paidByInvoice(p))
  const paymentDate = (p: BalancePayment) => p.period ?? p.paid_on
  const staffCosts = sum(staffPayments.filter((p) => inYear(paymentDate(p))), (p) => num(p.amount))

  const endOfYear = `${currentYear}-12-31`
  const dueExpenses = input.expenses.flatMap((e) =>
    expenseDates(e, endOfYear).map((date) => ({ e, date, amount: num(e.amount) })),
  )
  const pastExpenses = dueExpenses.filter((x) => x.date <= today && inYear(x.date))
  const expenseCosts = sum(pastExpenses, (x) => x.amount)
  const certainCosts = round2(invoiceCosts + staffCosts + expenseCosts)

  // ---- Impegnato: contratti ----
  const contractCount = new Map<string, number>()
  for (const c of validContracts) contractCount.set(c.person_id, (contractCount.get(c.person_id) ?? 0) + 1)
  const contracts: (BalanceItem & { personId: string })[] = []
  for (const c of validContracts) {
    if (c.gross_amount == null) {
      warnings.push({
        key: `contract-${c.id}`,
        text: `Il contratto di ${personName(c.person_id) || 'una persona'} non ha il compenso: non è contato.`,
        to: '/contratti',
      })
      continue
    }
    const paid = sum(
      outgoing.filter(
        (p) =>
          p.contract_id === c.id ||
          (!p.contract_id && p.person_id === c.person_id && contractCount.get(c.person_id) === 1),
      ),
      (p) => num(p.amount),
    )
    const rest = round2(Math.max(0, num(c.gross_amount) - paid))
    if (rest > 0) {
      contracts.push({
        key: c.id,
        personId: c.person_id,
        label: personName(c.person_id) || 'Contratto',
        amount: rest,
        detail: `contratto ${fmt(num(c.gross_amount))}, già registrati ${fmt(paid)}`,
        to: '/contratti',
      })
    }
  }

  // ---- Corsi: piano, incarichi, importi non fatturati, FormAres ----
  const issuedIds = new Map(issued.map((i) => [i.id, i]))
  const courseInvoiced = new Map<string, number>()
  for (const l of input.invoiceCourses) {
    const inv = issuedIds.get(l.invoice_id)
    if (!inv || l.kind === 'allowance') continue
    courseInvoiced.set(l.course_id, round2((courseInvoiced.get(l.course_id) ?? 0) + sign(inv) * num(l.amount)))
  }

  const usedInvoices = new Set<string>()
  for (const l of input.budgetLines) if (l.invoice_id) usedInvoices.add(l.invoice_id)

  const courseCosts: BalanceItem[] = []
  const courseRows: CourseBalance[] = []
  const estimatedRevenue: BalanceItem[] = []
  /** Compensi co.co.co. ancora da pagare di chi non ha un contratto registrato, per la stima dei contributi. */
  const looseCococo: { personId: string | null; amount: number }[] = []
  /** Righe del piano che sono già oneri (es. INAIL): si tolgono dalla stima dei contributi. */
  let plannedCharges = 0
  const formaresOpen: { course: BalanceCourse; amount: number }[] = []

  for (const course of input.courses) {
    const label = courseLabel(course)
    const to = `/corsi/${course.id}`
    const lines = input.budgetLines.filter((l) => l.course_id === course.id)
    const budget = input.budgets.find((b) => b.course_id === course.id)
    const report = input.reports
      .filter((r) => r.course_id === course.id && (r.amount_recognized != null || r.amount_budget != null))
      .sort((a, b) => (b.protocol_date ?? '').localeCompare(a.protocol_date ?? ''))[0]
    const approved = budget?.approved_amount ?? report?.amount_budget ?? null
    const actual = budget?.total_amount ?? report?.amount_recognized ?? null
    const invoiced = courseInvoiced.get(course.id) ?? 0
    const expected = actual ?? approved
    const toInvoice = expected == null ? 0 : round2(Math.max(0, num(expected) - invoiced))
    // Oltre un euro: sotto sono arrotondamenti tra verbale e fattura
    if (toInvoice > 1) {
      estimatedRevenue.push({
        key: `rev-${course.id}`,
        label,
        amount: toInvoice,
        detail: actual != null ? 'riconosciuto, non ancora fatturato' : 'approvato, non ancora riconosciuto',
        to,
      })
    }
    const courseRevenueTotal = invoiced > 0 ? round2(invoiced + (toInvoice > 1 ? toInvoice : 0)) : expected

    const pool = staffPayments.filter((p) => p.course_id === course.id && !(p.person_id && contractPeople.has(p.person_id)))
    const paidTo = (personId: string | null) =>
      personId ? sum(pool.filter((p) => p.person_id === personId && !p.budget_line_id), (p) => num(p.amount)) : 0

    if (lines.length) {
      const ratio = budgetBases(approved, actual).ratio
      const total = expected == null ? null : num(expected)
      const unlinkedLeft = new Map<string, number>()
      for (const l of lines) {
        const amount = lineAmount(l, total, ratio)
        const name = personName(l.person_id) || l.payee || l.label
        if (l.person_id && contractPeople.has(l.person_id)) continue
        if (l.invoice_id) continue
        const surname = name.split(/\s+/)[0]
        const match = received.find(
          (i) =>
            !usedInvoices.has(i.id) &&
            i.doc_type !== 'TD04' &&
            near(num(i.total), amount) &&
            Boolean(surname) &&
            matchesSearch(i.counterpart_name, surname),
        )
        if (match) {
          usedInvoices.add(match.id)
          warnings.push({
            key: `link-${l.id}`,
            text: `${label}: la fattura ${match.number} di ${match.counterpart_name} corrisponde alla riga ${l.item_code}, ma non è collegata nel piano.`,
            to,
          })
          continue
        }
        let paid = sum(outgoing.filter((p) => p.budget_line_id === l.id), (p) => num(p.amount))
        if (l.person_id) {
          const left = unlinkedLeft.get(l.person_id) ?? paidTo(l.person_id)
          const used = Math.min(left, Math.max(0, amount - paid))
          unlinkedLeft.set(l.person_id, round2(left - used))
          paid += used
        }
        const rest = round2(Math.max(0, amount - paid))
        if (!l.person_id && /\b(inail|inps|irap)\b/i.test(`${l.payee} ${l.label}`)) plannedCharges += rest
        if (rest > 0) {
          courseCosts.push({ key: l.id, label: name || l.item_code, amount: rest, detail: `${label} · ${l.item_code}`, to })
          const type = effectiveContract(l)
          if (type === 'cococo' || type === 'cococo_reduced') looseCococo.push({ personId: l.person_id, amount: rest })
        }
      }
      const summary = computeBudget({
        charges: input.charges,
        approved,
        total: actual,
        lines,
        shares: [],
        caps: [],
        program: '',
        bands: {},
        payments: [],
        durationHours: null,
      })
      courseRows.push({
        course,
        label,
        revenue: courseRevenueTotal,
        invoiced: invoiced > 0,
        hasPlan: true,
        costs: summary.assigned,
        charges: summary.chargesTotal,
        margin: courseRevenueTotal == null ? null : round2(courseRevenueTotal - summary.assigned - summary.chargesTotal),
      })
    } else {
      let known = 0
      for (const s of input.staff.filter((x) => x.course_id === course.id)) {
        if (s.hours == null || s.hourly_rate == null) continue
        const planned = round2(num(s.hours) * num(s.hourly_rate))
        known += planned
        const name = personName(s.person_id)
        if (contractPeople.has(s.person_id) || invoicesOf(name).length) continue
        const rest = round2(Math.max(0, planned - paidTo(s.person_id)))
        if (rest > 0) {
          courseCosts.push({
            key: `staff-${course.id}-${s.person_id}-${courseCosts.length}`,
            label: name || 'Incarico',
            amount: rest,
            detail: `${label} · ${num(s.hours)} h × ${fmt(num(s.hourly_rate))}`,
            to,
          })
        }
      }
      if (courseRevenueTotal != null) {
        const quota = round2((num(courseRevenueTotal) * FORMARES_PERCENT) / 100)
        known += quota
        formaresOpen.push({ course, amount: quota })
        warnings.push({ key: `plan-${course.id}`, text: `${label}: manca il piano finanziario.`, to })
      } else {
        warnings.push({
          key: `amount-${course.id}`,
          text: `${label}: manca l’importo approvato, quindi il corso non entra nella stima.`,
          to,
        })
      }
      courseRows.push({
        course,
        label,
        revenue: courseRevenueTotal,
        invoiced: invoiced > 0,
        hasPlan: false,
        costs: round2(known),
        charges: 0,
        margin: null,
      })
    }
    if (lines.length && courseRevenueTotal != null && !lines.some((l) => l.item_code === DESIGN_ITEM)) {
      formaresOpen.push({ course, amount: round2((num(courseRevenueTotal) * FORMARES_PERCENT) / 100) })
    }
  }

  // Quota FormAres già fatturata: una fattura vale il 7% di un corso, o di due insieme
  const takeInvoice = (amount: number) => {
    const inv = received.find((i) => !usedInvoices.has(i.id) && i.doc_type !== 'TD04' && near(num(i.total), amount))
    if (inv) usedInvoices.add(inv.id)
    return Boolean(inv)
  }
  let open = formaresOpen.filter((x) => x.amount > 0 && !takeInvoice(x.amount))
  for (let i = 0; i < open.length; i++) {
    for (let j = i + 1; j < open.length; j++) {
      if (takeInvoice(round2(open[i].amount + open[j].amount))) {
        const [a, b] = [open[i], open[j]]
        open = open.filter((x) => x !== a && x !== b)
        i = -1
        break
      }
    }
  }

  // ---- Contributi e IRAP stimati ----
  const reduced = new Set(
    input.budgetLines.filter((l) => l.contract_type === 'cococo_reduced' && l.person_id).map((l) => l.person_id!),
  )
  const cococo = [
    ...staffPayments
      .filter((p) => (isPayslip(p) || (p.person_id && contractPeople.has(p.person_id))) && inYear(paymentDate(p)))
      .map((p) => ({ personId: p.person_id, amount: num(p.amount) })),
    ...(showFuture ? contracts : []),
    ...(showFuture ? looseCococo : []),
  ]
  const isReduced = (personId: string | null) => Boolean(personId && reduced.has(personId))
  const bases = {
    cococo: sum(cococo.filter((x) => !isReduced(x.personId)), (x) => x.amount),
    cococo_reduced: sum(cococo.filter((x) => isReduced(x.personId)), (x) => x.amount),
  }
  const active = input.charges.filter((c) => c.active)
  const registered = (category: ExpenseCategory) =>
    sum(pastExpenses.filter((x) => x.e.category === category), (x) => x.amount) +
    (showFuture
      ? sum(dueExpenses.filter((x) => x.date > today && x.e.category === category), (x) => x.amount)
      : 0)
  const contributions = round2(
    Math.max(
      0,
      sum(
        active.filter((c) => c.base === 'cococo' || c.base === 'cococo_reduced'),
        (c) => (bases[c.base as 'cococo' | 'cococo_reduced'] * num(c.rate)) / 100,
      ) -
        registered('contributions') -
        (showFuture ? plannedCharges : 0),
    ),
  )

  const revenueItems = showFuture ? estimatedRevenue : []
  const revenueTotal = sum(revenueItems, (x) => x.amount)
  const formares = showFuture ? sum(open, (x) => x.amount) : 0
  const irapRate = sum(active.filter((c) => c.base === 'irap'), (c) => num(c.rate))
  const deductible = sum(
    pastExpenses.filter((x) => !['contributions', 'taxes', 'staff'].includes(x.e.category)),
    (x) => x.amount,
  )
  const irapBase = Math.max(0, revenue + revenueTotal - invoiceCosts - formares - deductible)
  const irap = round2(Math.max(0, (irapBase * irapRate) / 100 - registered('taxes')))

  const charges: BalanceItem[] = [
    {
      key: 'contributions',
      label: 'Contributi INPS e INAIL a carico della società',
      amount: contributions,
      detail: 'sui compensi co.co.co., al netto di quelli già registrati',
    },
    { key: 'irap', label: 'IRAP', amount: irap, detail: 'su ricavi meno fatture e spese deducibili; da confermare col commercialista' },
    {
      key: 'formares',
      label: `Quota FormAres (${FORMARES_PERCENT}%)`,
      amount: formares,
      detail: open.length ? `non ancora fatturata per ${open.length} corsi` : 'già tutta fatturata',
    },
  ].filter((x) => x.amount > 0)

  const futureExpenses: BalanceItem[] = showFuture
    ? dueExpenses
        .filter((x) => x.date > today)
        .map((x) => ({
          key: `${x.e.id}-${x.date}`,
          label: x.e.description,
          amount: x.amount,
          detail: `scadenza ${x.date.split('-').reverse().join('/')}`,
        }))
    : []
  const contractItems: BalanceItem[] = showFuture ? contracts : []
  const courseCostItems = showFuture ? courseCosts : []
  const committedCosts = round2(
    sum(contractItems, (x) => x.amount) + sum(courseCostItems, (x) => x.amount) + sum(futureExpenses, (x) => x.amount),
  )
  const estimatedCosts = sum(charges, (x) => x.amount)
  const result = round2(revenue - certainCosts)
  const afterCommitted = round2(result - committedCosts)

  // ---- Cassa (sempre alla data di oggi, non per anno) ----
  const accounts = new Map<string, BankBalance>()
  for (const b of input.bankBalances) {
    const last = accounts.get(b.account)
    if (!last || b.balance_date > last.balance_date) accounts.set(b.account, b)
  }
  const accountList = [...accounts.values()].sort((a, b) => a.account.localeCompare(b.account, 'it'))
  const cashedByCourse = new Map<string, number>()
  for (const p of input.payments) {
    if (p.direction === 'in') cashedByCourse.set(p.course_id, (cashedByCourse.get(p.course_id) ?? 0) + num(p.amount))
  }
  const receivable: BalanceItem[] = []
  let allowancesToReceive = 0
  for (const inv of issued.filter((i) => !i.paid_at)) {
    allowancesToReceive += sign(inv) * allowanceOf(inv)
    let due = revenueOf(inv)
    for (const l of linksOf.get(inv.id) ?? []) {
      if (l.kind === 'allowance' || due <= 0) continue
      const used = Math.min(cashedByCourse.get(l.course_id) ?? 0, num(l.amount), due)
      cashedByCourse.set(l.course_id, (cashedByCourse.get(l.course_id) ?? 0) - used)
      due = round2(due - used)
    }
    if (due !== 0) {
      receivable.push({
        key: inv.id,
        label: `${inv.number} · ${inv.counterpart_name}`,
        amount: due,
        detail: inv.invoice_date ? `del ${inv.invoice_date.split('-').reverse().join('/')}` : undefined,
        to: `/fatturazione/${inv.id}`,
      })
    }
  }

  if (!input.bankBalances.length) {
    warnings.unshift({ key: 'bank', text: 'Nessun saldo in banca inserito: la cassa è incompleta.' })
  }
  if (!input.expenses.length) {
    warnings.unshift({
      key: 'expenses',
      text: 'Nessuna spesa generale inserita (affitto, commercialista, F24…): il risultato è più alto del reale.',
    })
  }
  const unpaidPeople = validContracts.filter((c) => !outgoing.some((p) => p.person_id === c.person_id))
  for (const c of unpaidPeople) {
    warnings.push({
      key: `payslip-${c.id}`,
      text: `${personName(c.person_id) || 'Una persona'} ha un contratto ma nessun cedolino registrato.`,
      to: `/personale/${c.person_id}`,
    })
  }

  const years = new Set<number>([currentYear])
  for (const d of [
    ...invoices.map((i) => i.invoice_date),
    ...outgoing.map(paymentDate),
    ...dueExpenses.map((x) => x.date),
  ]) {
    const y = yearOf(d)
    if (y) years.add(y)
  }

  return {
    years: [...years].sort((a, b) => b - a),
    certain: {
      courseRevenue,
      otherRevenue,
      revenue,
      invoices: invoiceCosts,
      staff: staffCosts,
      expenses: expenseCosts,
      costs: certainCosts,
      result,
    },
    committed: { contracts: contractItems, courseCosts: courseCostItems, expenses: futureExpenses, costs: committedCosts },
    estimated: { revenue: revenueItems, revenueTotal, charges, costs: estimatedCosts },
    afterCommitted,
    afterEstimated: round2(afterCommitted + revenueTotal - estimatedCosts),
    allowances,
    cash: {
      accounts: accountList,
      bank: accountList.length ? sum(accountList, (a) => num(a.amount)) : null,
      receivable,
      receivableTotal: sum(receivable, (x) => x.amount),
      allowancesToReceive: round2(allowancesToReceive),
      toPay: round2(sum(contracts, (x) => x.amount) + sum(courseCosts, (x) => x.amount)),
    },
    courses: courseRows.sort((a, b) => (b.course.end_date ?? '').localeCompare(a.course.end_date ?? '')),
    warnings,
  }
}
