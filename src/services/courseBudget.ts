import { supabase } from '../lib/supabase'
import {
  linesFromTemplate,
  paymentRoleFor,
  toTemplate,
  type BudgetCharge,
  type BudgetPayment,
  type BudgetTemplate,
  type Supplier,
  type CourseBudget,
  type CourseBudgetLine,
  type CourseBudgetShare,
  type PayBand,
  type RateCap,
} from '../lib/courseBudget'

export interface CourseBudgetData {
  budget: CourseBudget | null
  lines: CourseBudgetLine[]
  shares: CourseBudgetShare[]
  caps: RateCap[]
  templates: BudgetTemplate[]
  /** Uscite del corso (compensi e costi). */
  payments: BudgetPayment[]
  /** Compensi con mese di competenza delle persone del piano, su tutti i corsi (controllo co.co.co.). */
  monthlyPayments: Pick<BudgetPayment, 'person_id' | 'amount' | 'period'>[]
  bands: Record<string, PayBand | null>
  suppliers: Supplier[]
  charges: BudgetCharge[]
  /** Fatture ricevute (passive), per collegarle alle righe dei fornitori. */
  invoices: PassiveInvoice[]
  /** false se la migrazione 0046 non è ancora applicata. */
  enabled: boolean
}

export interface PassiveInvoice {
  id: string
  number: string
  invoice_date: string | null
  counterpart_name: string
  counterpart_vat: string
  total: number | null
  paid_at: string | null
}

const num = (v: unknown): number | null => (v == null || v === '' ? null : Number(v))

function normLine(r: CourseBudgetLine): CourseBudgetLine {
  return { ...r, percent: num(r.percent), amount: num(r.amount), hours: num(r.hours), days: num(r.days) }
}

export async function loadCourseBudget(courseId: string): Promise<CourseBudgetData> {
  const [budgetRes, linesRes, sharesRes, capsRes, tplRes, payRes] = await Promise.all([
    supabase.from('course_budgets').select('*').eq('course_id', courseId).maybeSingle(),
    supabase.from('course_budget_lines').select('*').eq('course_id', courseId).order('sort'),
    supabase.from('course_budget_shares').select('*').eq('course_id', courseId),
    supabase.from('rate_caps').select('*').order('figure').order('band'),
    supabase.from('budget_templates').select('*').order('name'),
    supabase
      .from('course_payments')
      .select('id, course_id, person_id, amount, paid_on, reference, budget_line_id, period')
      .eq('course_id', courseId)
      .eq('direction', 'out')
      .order('paid_on'),
  ])
  if (linesRes.error) {
    return {
      budget: null,
      lines: [],
      shares: [],
      caps: [],
      templates: [],
      payments: [],
      monthlyPayments: [],
      bands: {},
      suppliers: [],
      charges: [],
      invoices: [],
      enabled: false,
    }
  }
  for (const r of [budgetRes, sharesRes, capsRes, tplRes, payRes]) if (r.error) throw r.error

  const lines = ((linesRes.data ?? []) as CourseBudgetLine[]).map(normLine)
  const shares = ((sharesRes.data ?? []) as CourseBudgetShare[]).map((s) => ({ ...s, percent: Number(s.percent) }))
  const personIds = [
    ...new Set([...lines.map((l) => l.person_id), ...shares.map((s) => s.person_id)].filter((x): x is string => !!x)),
  ]

  let bands: Record<string, PayBand | null> = {}
  let monthlyPayments: CourseBudgetData['monthlyPayments'] = []
  if (personIds.length) {
    const [peopleRes, monthRes] = await Promise.all([
      supabase.from('people').select('id, pay_band').in('id', personIds),
      supabase
        .from('course_payments')
        .select('person_id, amount, period')
        .in('person_id', personIds)
        .eq('direction', 'out')
        .not('period', 'is', null),
    ])
    if (peopleRes.error) throw peopleRes.error
    bands = Object.fromEntries(
      ((peopleRes.data ?? []) as { id: string; pay_band: PayBand | null }[]).map((p) => [p.id, p.pay_band]),
    )
    monthlyPayments = ((monthRes.data ?? []) as { person_id: string; amount: number; period: string }[]).map((p) => ({
      ...p,
      amount: Number(p.amount),
    }))
  }

  // Fornitori, oneri e fatture passive (migrazione 0047): se mancano si va avanti senza
  const [supRes, chargeRes, invRes] = await Promise.all([
    supabase.from('suppliers').select('*').order('name'),
    supabase.from('budget_charges').select('*').order('sort'),
    supabase
      .from('invoices')
      .select('id, number, invoice_date, counterpart_name, counterpart_vat, total, paid_at')
      .eq('direction', 'in')
      .order('invoice_date', { ascending: false })
      .limit(500),
  ])

  const budget = budgetRes.data as CourseBudget | null
  return {
    budget: budget
      ? { ...budget, approved_amount: num(budget.approved_amount), total_amount: num(budget.total_amount) }
      : null,
    lines,
    shares,
    caps: ((capsRes.data ?? []) as RateCap[]).map((c) => ({ ...c, max_amount: Number(c.max_amount) })),
    templates: (tplRes.data ?? []) as BudgetTemplate[],
    payments: ((payRes.data ?? []) as BudgetPayment[]).map((p) => ({ ...p, amount: Number(p.amount) })),
    monthlyPayments,
    bands,
    suppliers: supRes.error ? [] : ((supRes.data ?? []) as Supplier[]),
    charges: chargeRes.error
      ? []
      : ((chargeRes.data ?? []) as BudgetCharge[]).map((c) => ({ ...c, rate: Number(c.rate) })),
    invoices: invRes.error
      ? []
      : ((invRes.data ?? []) as PassiveInvoice[]).map((i) => ({ ...i, total: num(i.total) })),
    enabled: true,
  }
}

export async function saveBudgetHeader(
  courseId: string,
  patch: Partial<Pick<CourseBudget, 'approved_amount' | 'total_amount' | 'template_name' | 'notes'>>,
): Promise<void> {
  const { error } = await supabase
    .from('course_budgets')
    .upsert({ course_id: courseId, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'course_id' })
  if (error) throw error
}

export type BudgetLineInput = Omit<CourseBudgetLine, 'id' | 'created_at'>

export async function addBudgetLine(input: BudgetLineInput): Promise<void> {
  const { error } = await supabase.from('course_budget_lines').insert(input)
  if (error) throw error
}

export async function updateBudgetLine(id: string, patch: Partial<BudgetLineInput>): Promise<void> {
  const { error } = await supabase.from('course_budget_lines').update(patch).eq('id', id)
  if (error) throw error
}

export async function deleteBudgetLine(id: string): Promise<void> {
  const { error } = await supabase.from('course_budget_lines').delete().eq('id', id)
  if (error) throw error
}

export async function upsertBudgetShare(share: CourseBudgetShare): Promise<void> {
  const { error } = await supabase
    .from('course_budget_shares')
    .upsert(share, { onConflict: 'course_id,person_id' })
  if (error) throw error
}

export async function deleteBudgetShare(courseId: string, personId: string): Promise<void> {
  const { error } = await supabase
    .from('course_budget_shares')
    .delete()
    .eq('course_id', courseId)
    .eq('person_id', personId)
  if (error) throw error
}

export async function setPersonBand(personId: string, band: PayBand | null): Promise<void> {
  const { error } = await supabase.from('people').update({ pay_band: band }).eq('id', personId)
  if (error) throw error
}

/** Salva (o sovrascrive per nome) il modello con righe e quote del corso. */
export async function saveBudgetTemplate(
  name: string,
  lines: CourseBudgetLine[],
  shares: CourseBudgetShare[],
  keepPeople: boolean,
): Promise<void> {
  const tpl = toTemplate(lines, shares, keepPeople)
  const { error } = await supabase
    .from('budget_templates')
    .upsert({ name: name.trim(), ...tpl, updated_at: new Date().toISOString() }, { onConflict: 'name' })
  if (error) throw error
}

/** Sostituisce righe e quote del corso con quelle del modello. */
export async function applyBudgetTemplate(courseId: string, tpl: BudgetTemplate): Promise<void> {
  const del = await supabase.from('course_budget_lines').delete().eq('course_id', courseId)
  if (del.error) throw del.error
  const rows = linesFromTemplate(courseId, tpl)
  if (rows.length) {
    const { error } = await supabase.from('course_budget_lines').insert(rows)
    if (error) throw error
  }
  const delShares = await supabase.from('course_budget_shares').delete().eq('course_id', courseId)
  if (delShares.error) throw delShares.error
  const shares = (tpl.shares ?? []).filter((s) => s.person_id)
  if (shares.length) {
    const { error } = await supabase
      .from('course_budget_shares')
      .insert(shares.map((s) => ({ course_id: courseId, person_id: s.person_id, percent: s.percent, notes: s.notes ?? '' })))
    if (error) throw error
  }
  await saveBudgetHeader(courseId, { template_name: tpl.name })
}

/** Registra un pagamento collegato alla riga del piano. */
export async function createLinePayment(
  line: CourseBudgetLine,
  data: { amount: number; paid_on: string; reference: string },
): Promise<void> {
  const { error } = await supabase.from('course_payments').insert({
    course_id: line.course_id,
    direction: 'out',
    kind: line.person_id ? 'compenso' : 'altro',
    person_id: line.person_id,
    role: line.person_id ? paymentRoleFor(line.figure) : null,
    amount: data.amount,
    paid_on: data.paid_on,
    reference: data.reference.trim(),
    notes: line.person_id ? '' : line.payee,
    budget_line_id: line.id,
  })
  if (error) throw error
}

export async function linkPaymentToLine(paymentId: string, lineId: string | null): Promise<void> {
  const { error } = await supabase.from('course_payments').update({ budget_line_id: lineId }).eq('id', paymentId)
  if (error) throw error
}

export async function updateRateCap(id: string, maxAmount: number): Promise<void> {
  const { error } = await supabase.from('rate_caps').update({ max_amount: maxAmount }).eq('id', id)
  if (error) throw error
}

/** Massimale specifico di un avviso (prevale su quello generale). */
export async function addProgramCap(cap: Omit<RateCap, 'id'>): Promise<void> {
  const { error } = await supabase
    .from('rate_caps')
    .upsert(cap, { onConflict: 'program,figure,band,unit' })
  if (error) throw error
}

export async function deleteRateCap(id: string): Promise<void> {
  const { error } = await supabase.from('rate_caps').delete().eq('id', id)
  if (error) throw error
}

export type SupplierInput = Omit<Supplier, 'id' | 'created_at'>

export async function createSupplier(input: SupplierInput): Promise<Supplier> {
  const { data, error } = await supabase.from('suppliers').insert(input).select().single()
  if (error) throw error
  return data as Supplier
}

export async function updateSupplier(id: string, patch: Partial<SupplierInput>): Promise<void> {
  const { error } = await supabase.from('suppliers').update(patch).eq('id', id)
  if (error) throw error
}

export async function deleteSupplier(id: string): Promise<void> {
  const { error } = await supabase.from('suppliers').delete().eq('id', id)
  if (error) throw error
}

export async function updateBudgetCharge(
  id: string,
  patch: Partial<Pick<BudgetCharge, 'rate' | 'active' | 'to_confirm'>>,
): Promise<void> {
  const { error } = await supabase.from('budget_charges').update(patch).eq('id', id)
  if (error) throw error
}
