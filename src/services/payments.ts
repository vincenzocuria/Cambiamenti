import { supabase } from '../lib/supabase'
import { getPreviewUrl, uploadDocument } from './documents'
import {
  summarizeCoursePayments,
  type CoursePaymentSummary,
  type PaymentsCourse,
  type PaymentsInvoiceLine,
  type PaymentsStaffRow,
} from '../lib/paymentsSummary'
import type {
  CoursePayment,
  CoursePaymentDirection,
  CoursePaymentKind,
  CourseReportLine,
  CourseStaffRole,
  DocumentRow,
} from '../types/db'

export interface PaymentsData {
  rows: CoursePaymentSummary[]
  /** false se la tabella dei pagamenti non esiste ancora (migrazione 0025 non applicata). */
  paymentsEnabled: boolean
}

type StaffQueryRow = {
  course_id: string
  person_id: string
  role: CourseStaffRole
  hours: number | null
  hourly_rate: number | null
  people: { first_name: string; last_name: string } | { first_name: string; last_name: string }[] | null
}

type InvoiceRef = { doc_type: string; status: string; paid_at: string | null; direction: string }
type InvoiceLineRow = {
  course_id: string
  kind: string
  amount: number | string | null
  invoices: InvoiceRef | InvoiceRef[] | null
}

/** Corsi con importi dei verbali, incassi dalla Regione e compensi del personale. */
export async function fetchPaymentsData(): Promise<PaymentsData> {
  const [coursesRes, linesRes, staffRes, paymentsRes, invoicesRes] = await Promise.all([
    supabase.from('courses').select('id, name, edition, status').order('name'),
    supabase.from('course_report_lines').select('*'),
    supabase
      .from('course_staff')
      .select('course_id, person_id, role, hours, hourly_rate, people(first_name, last_name)'),
    supabase.from('course_payments').select('*').order('paid_on', { ascending: false }),
    supabase
      .from('invoice_courses')
      .select('course_id, kind, amount, invoices (doc_type, status, paid_at, direction)'),
  ])
  if (coursesRes.error) throw coursesRes.error
  if (linesRes.error) throw linesRes.error
  if (staffRes.error) throw staffRes.error

  const paymentsEnabled = !paymentsRes.error
  // Note di debito collegate ai corsi: se la tabella manca, si va avanti senza
  const invoiceLines: PaymentsInvoiceLine[] = ((invoicesRes.data ?? []) as unknown as InvoiceLineRow[])
    .map((r) => {
      const inv = Array.isArray(r.invoices) ? r.invoices[0] : r.invoices
      if (!inv || inv.direction !== 'out') return null
      return {
        course_id: r.course_id,
        kind: r.kind,
        amount: r.amount == null ? null : Number(r.amount),
        doc_type: inv.doc_type,
        status: inv.status,
        paid_at: inv.paid_at,
      }
    })
    .filter((l): l is PaymentsInvoiceLine => l != null)
  const payments = (paymentsRes.data ?? []) as CoursePayment[]

  const staff: PaymentsStaffRow[] = ((staffRes.data ?? []) as StaffQueryRow[]).map((s) => {
    const person = Array.isArray(s.people) ? s.people[0] : s.people
    return {
      course_id: s.course_id,
      person_id: s.person_id,
      role: s.role,
      hours: s.hours,
      hourly_rate: s.hourly_rate,
      first_name: person?.first_name ?? '',
      last_name: person?.last_name ?? '',
    }
  })

  return {
    rows: summarizeCoursePayments(
      (coursesRes.data ?? []) as PaymentsCourse[],
      (linesRes.data ?? []) as CourseReportLine[],
      staff,
      payments,
      invoiceLines,
    ),
    paymentsEnabled,
  }
}

export interface NewCoursePayment {
  course_id: string
  direction: CoursePaymentDirection
  kind: CoursePaymentKind
  person_id?: string | null
  role?: CourseStaffRole | null
  amount: number
  paid_on: string
  reference?: string
  notes?: string
  /** Dati del cedolino (solo compensi al personale). */
  payslip?: PayslipData | null
}

export interface PayslipData {
  /** Mese di competenza, primo giorno del mese (YYYY-MM-01). */
  period: string | null
  /** Es. «AGG. 1» per i cedolini aggiuntivi dello stesso mese. */
  label: string
  net_amount: number | null
  irpef: number | null
  social_security: number | null
  inail: number | null
  contract_id: string | null
  /** File del cedolino da archiviare tra i documenti della persona (collegato al corso). */
  file: File | null
}

export async function createCoursePayment(payment: NewCoursePayment): Promise<void> {
  const { payslip, ...rest } = payment
  let documentId: string | null = null
  if (payslip?.file && payment.person_id) {
    const month = payslip.period ? formatPeriod(payslip.period) : ''
    const doc = await uploadDocument({
      personType: 'staff',
      personId: payment.person_id,
      courseId: payment.course_id,
      category: 'payslip',
      title: ['Cedolino', month, payslip.label.trim()].filter(Boolean).join(' '),
      file: payslip.file,
    })
    documentId = doc.id
  }
  const { error } = await supabase.from('course_payments').insert({
    ...rest,
    person_id: payment.person_id ?? null,
    role: payment.role ?? null,
    reference: payment.reference?.trim() ?? '',
    notes: payment.notes?.trim() ?? '',
    ...(payslip
      ? {
          period: payslip.period,
          payslip_label: payslip.label.trim(),
          net_amount: payslip.net_amount,
          irpef: payslip.irpef,
          social_security: payslip.social_security,
          inail: payslip.inail,
          contract_id: payslip.contract_id,
          document_id: documentId,
        }
      : {}),
  })
  if (error) throw error
}

/** «2026-11-01» → «Novembre 2026». */
export function formatPeriod(period: string): string {
  const [y, m] = period.split('-').map(Number)
  if (!y || !m) return period
  const name = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('it-IT', { month: 'long', timeZone: 'UTC' })
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${y}`
}

export interface PersonPayment extends CoursePayment {
  course: { id: string; name: string; edition: string | null; code: string | null } | null
}

/** Compensi erogati a una persona (cedolini compresi), dal più recente. */
export async function listPersonPayments(personId: string): Promise<PersonPayment[]> {
  const { data, error } = await supabase
    .from('course_payments')
    .select('*, course:courses(id, name, edition, code)')
    .eq('person_id', personId)
    .eq('direction', 'out')
    .order('period', { ascending: false, nullsFirst: false })
    .order('paid_on', { ascending: false })
  if (error) throw error
  return (data ?? []) as unknown as PersonPayment[]
}

/** Apre in una nuova scheda il file del cedolino. */
export async function openPayslip(documentId: string): Promise<void> {
  const win = window.open('', '_blank')
  const { data, error } = await supabase.from('documents').select('*').eq('id', documentId).single()
  if (error) {
    win?.close()
    throw error
  }
  const url = await getPreviewUrl(data as DocumentRow)
  if (win) win.location.href = url
  else window.location.href = url
}

export async function deleteCoursePayment(id: string): Promise<void> {
  const { error } = await supabase.from('course_payments').delete().eq('id', id)
  if (error) throw error
}
