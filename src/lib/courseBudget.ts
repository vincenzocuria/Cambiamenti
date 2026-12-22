import { formatEuro } from './euroInWords'
import type { CourseStaffRole } from '../types/db'

/**
 * Piano finanziario di rendicontazione del corso (scheda finanziaria B1–B4).
 *
 * Ogni riga assegna una voce del piano costi regionale a una persona (o a un fornitore/costo)
 * con una percentuale dell'importo erogato oppure un importo fisso. Qui ci sono solo i calcoli:
 * importi delle righe, totali per macrovoce, differenza col totale, controlli sui massimali
 * per figura (Circ. Min. Lavoro 2/2009), quote obiettivo delle persone (es. quota socio),
 * pagato e residuo.
 */

export type PayBand = 'A' | 'B' | 'C'

export type BudgetFigure =
  | 'teacher'
  | 'tutor'
  | 'tutor_fad'
  | 'coordinator'
  | 'director'
  | 'consultant'
  | 'admin'
  | 'designer'
  | 'supplier'
  | 'cost'
  | 'other'

export type CapFigure = Exclude<BudgetFigure, 'supplier' | 'cost' | 'other'> | 'cococo'
export type CapUnit = 'hour' | 'day' | 'month'

export interface CourseBudget {
  course_id: string
  /** Importo approvato (preventivo): base del piano prima del corso. */
  approved_amount: number | null
  /** Importo realmente erogato (consuntivo), uguale o minore dell'approvato. */
  total_amount: number | null
  template_name: string
  notes: string
  updated_at: string
}

export type ContractType = 'cococo' | 'cococo_reduced' | 'occasional' | 'invoice' | 'employee' | 'other'

export const CONTRACT_LABELS: Record<ContractType, string> = {
  cococo: 'Co.co.co.',
  cococo_reduced: 'Co.co.co. (pensionato / altra cassa)',
  occasional: 'Prestazione occasionale',
  invoice: 'Fattura (P.IVA / fornitore)',
  employee: 'Dipendente',
  other: 'Altro',
}

export interface Supplier {
  id: string
  name: string
  vat_number: string
  tax_code: string
  email: string
  related_party: boolean
  notes: string
  created_at: string
}

export type ChargeBase = 'cococo' | 'cococo_reduced' | 'irap' | 'total'

export const CHARGE_BASE_LABELS: Record<ChargeBase, string> = {
  cococo: 'compensi co.co.co.',
  cococo_reduced: 'compensi co.co.co. ridotti',
  irap: 'base IRAP stimata',
  total: 'totale',
}

export interface BudgetCharge {
  id: string
  code: string
  label: string
  rate: number
  base: ChargeBase
  to_confirm: boolean
  source: string
  active: boolean
  sort: number
}

export interface CourseBudgetLine {
  id: string
  course_id: string
  item_code: string
  label: string
  person_id: string | null
  payee: string
  supplier_id?: string | null
  invoice_id?: string | null
  contract_type?: ContractType | null
  figure: BudgetFigure
  percent: number | null
  amount: number | null
  hours: number | null
  days: number | null
  sort: number
  notes: string
  created_at: string
}

export interface CourseBudgetShare {
  course_id: string
  person_id: string
  percent: number
  notes: string
}

export interface RateCap {
  id: string
  program: string
  figure: CapFigure
  band: '' | PayBand
  unit: CapUnit
  max_amount: number
  max_days_month: number | null
  source: string
}

/** Riga di un modello: come una riga del piano, senza corso. */
export type TemplateLine = Pick<
  CourseBudgetLine,
  | 'item_code'
  | 'label'
  | 'person_id'
  | 'payee'
  | 'supplier_id'
  | 'contract_type'
  | 'figure'
  | 'percent'
  | 'amount'
  | 'hours'
  | 'days'
  | 'notes'
>
export type TemplateShare = Pick<CourseBudgetShare, 'person_id' | 'percent' | 'notes'>

export interface BudgetTemplate {
  id: string
  name: string
  lines: TemplateLine[]
  shares: TemplateShare[]
  created_at: string
  updated_at: string
}

/** Pagamento (uscita) del corso, ridotto ai campi che servono qui. */
export interface BudgetPayment {
  id: string
  course_id: string
  person_id: string | null
  amount: number
  paid_on: string
  reference: string
  budget_line_id: string | null
  period?: string | null
}

export interface CostItem {
  code: string
  label: string
}

export interface CostMacro {
  code: 'B1' | 'B2' | 'B3' | 'B4'
  label: string
  items: CostItem[]
}

/** Voci del piano costi regionale (scheda finanziaria). */
export const COST_MACROS: CostMacro[] = [
  {
    code: 'B1',
    label: 'Preparazione',
    items: [
      { code: 'B.1.1', label: 'Indagine preliminare di mercato' },
      { code: 'B.1.2', label: 'Ideazione e progettazione' },
      { code: 'B.1.3', label: 'Pubblicizzazione e promozione del progetto' },
      { code: 'B.1.4', label: 'Selezione e orientamento partecipanti' },
      { code: 'B.1.5', label: 'Elaborazione materiale didattico' },
      { code: 'B.1.6', label: 'Formazione personale docente' },
      { code: 'B.1.7', label: 'Determinazione del prototipo' },
      { code: 'B.1.8', label: 'Altro (Preparazione)' },
    ],
  },
  {
    code: 'B2',
    label: 'Realizzazione',
    items: [
      { code: 'B.2.1', label: 'Docenza' },
      { code: 'B.2.2', label: "Attività di sostegno all'utenza svantaggiata: docenza di supporto, ecc." },
      {
        code: 'B.2.3',
        label: 'Azioni di sostegno agli utenti del servizio (mobilità geografica, esiti assunzione, creazione d’impresa ecc.)',
      },
      {
        code: 'B.2.4',
        label: "Attività di sostegno all'utenza (indennità partecipanti, trasporto, vitto, alloggio, assicurazioni ecc.)",
      },
      { code: 'B.2.5', label: 'Tutoraggio' },
      { code: 'B.2.6', label: 'Esami: gettoni presenza rimborso spese viaggi vitto e alloggio Commissione' },
      {
        code: 'B.2.7',
        label: 'Spese per Certificazione rilasciata da soggetti esterni (es. ECDL – Lingue straniere, ecc)',
      },
      { code: 'B.2.8', label: "Utilizzo locali e attrezzature per l'attività programmata" },
      { code: 'B.2.9', label: "Utilizzo materiali di consumo per l'attività programmata" },
    ],
  },
  {
    code: 'B3',
    label: 'Diffusione risultati',
    items: [
      { code: 'B.3.1', label: 'Incontri e seminari' },
      { code: 'B.3.2', label: 'Elaborazione reports e studi' },
      { code: 'B.3.3', label: 'Pubblicazioni finali' },
    ],
  },
  {
    code: 'B4',
    label: 'Direzione e controllo interno',
    items: [
      { code: 'B.4.1', label: "Direzione e valutazione finale dell'operazione o del progetto" },
      { code: 'B.4.2', label: 'Coordinamento e segreteria tecnica organizzativa' },
      { code: 'B.4.3', label: 'Monitoraggio fisico-procedurale' },
      { code: 'B.4.4', label: 'Altro (Direzione e controllo interno)' },
    ],
  },
]

export const COST_ITEMS: CostItem[] = COST_MACROS.flatMap((m) => m.items)

export function costItemLabel(code: string): string {
  return COST_ITEMS.find((i) => i.code === code)?.label ?? code
}

export function macroOf(code: string): CostMacro['code'] | null {
  const m = /^B\.([1-4])\./.exec(code)
  return m ? (`B${m[1]}` as CostMacro['code']) : null
}

export const FIGURE_LABELS: Record<BudgetFigure, string> = {
  teacher: 'Docente',
  tutor: 'Tutor d’aula',
  tutor_fad: 'Tutor FAD',
  coordinator: 'Coordinatore',
  director: 'Direttore',
  consultant: 'Consulente',
  admin: 'Segreteria / amministrazione',
  designer: 'Progettista',
  supplier: 'Fornitore',
  cost: 'Costo (non persona)',
  other: 'Altro',
}

export const CAP_FIGURE_LABELS: Record<CapFigure, string> = {
  ...(Object.fromEntries(
    Object.entries(FIGURE_LABELS).filter(([k]) => !['supplier', 'cost', 'other'].includes(k)),
  ) as Record<Exclude<CapFigure, 'cococo'>, string>),
  cococo: 'Co.co.co. (mensile)',
}

export const UNIT_LABELS: Record<CapUnit, string> = { hour: '€/ora', day: '€/giorno', month: '€/mese' }

/** Voce suggerita per figura quando si aggiunge una riga. */
export const DEFAULT_ITEM_FOR_FIGURE: Partial<Record<BudgetFigure, string>> = {
  teacher: 'B.2.1',
  tutor: 'B.2.5',
  tutor_fad: 'B.2.5',
  designer: 'B.1.2',
  director: 'B.4.1',
  coordinator: 'B.4.2',
  admin: 'B.4.2',
}

/** Unità con cui si misura l'impegno di una figura per il massimale. */
export function figureUnit(figure: BudgetFigure): 'hour' | 'day' | null {
  if (figure === 'teacher' || figure === 'tutor' || figure === 'tutor_fad') return 'hour'
  if (figure === 'coordinator' || figure === 'consultant') return 'day'
  if (figure === 'director' || figure === 'admin' || figure === 'designer') return 'hour'
  return null
}

/** Ruolo da scrivere sul pagamento (course_payments.role) per la figura della riga. */
export function paymentRoleFor(figure: BudgetFigure): CourseStaffRole | null {
  if (figure === 'teacher') return 'teacher'
  if (figure === 'tutor' || figure === 'tutor_fad') return 'tutor'
  if (figure === 'coordinator' || figure === 'director' || figure === 'admin') return 'admin_staff'
  if (figure === 'supplier' || figure === 'cost') return null
  return 'external'
}

export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100

/**
 * Importo della riga: percentuale del totale se c'è, altrimenti importo fisso.
 * `ratio` (erogato / approvato) riporta gli importi fissi del preventivo sul consuntivo.
 */
export function lineAmount(
  line: Pick<CourseBudgetLine, 'percent' | 'amount'>,
  total: number | null,
  ratio = 1,
): number {
  if (line.percent != null) return total == null ? 0 : round2((total * Number(line.percent)) / 100)
  return round2(Number(line.amount ?? 0) * ratio)
}

/**
 * Basi del piano: preventivo sull'approvato, consuntivo sull'erogato (mai superiore).
 * Senza erogato si lavora sul preventivo; senza approvato l'erogato fa da base unica.
 */
export function budgetBases(approved: number | null, erogato: number | null) {
  const planned = approved ?? erogato
  const actual = erogato ?? approved
  const ratio = planned && actual != null ? actual / planned : 1
  return { planned, actual, ratio, isFinal: erogato != null }
}

/** Percentuale di un importo sul totale (per mostrarla accanto agli importi fissi). */
export function percentOf(amount: number, total: number | null): number | null {
  if (!total) return null
  return (amount / total) * 100
}

/**
 * Massimale applicabile: prima quelli dell'avviso del corso, poi quelli generali;
 * a parità, quello della fascia della persona prima di quello senza fascia.
 */
export function findCap(
  caps: RateCap[],
  figure: CapFigure,
  unit: CapUnit,
  band: PayBand | null,
  program: string,
): RateCap | null {
  const prog = program.trim()
  const candidates = caps.filter(
    (c) => c.figure === figure && c.unit === unit && (c.band === '' || c.band === band),
  )
  const rank = (c: RateCap) => (prog && c.program === prog ? 0 : c.program === '' ? 2 : 9) + (c.band ? 0 : 1)
  const usable = candidates.filter((c) => rank(c) < 9).sort((a, b) => rank(a) - rank(b))
  return usable[0] ?? null
}

/** La figura ha massimali a fasce (docenti, consulenti)? */
export function figureHasBands(caps: RateCap[], figure: BudgetFigure): boolean {
  return caps.some((c) => c.figure === figure && c.band !== '')
}

export type CapStatus = 'ok' | 'over' | 'missing_qty' | 'missing_band' | 'no_cap' | 'not_applicable'

export interface CapCheck {
  status: CapStatus
  cap: RateCap | null
  unit: 'hour' | 'day' | null
  /** Ore o giorni della riga. */
  qty: number | null
  /** Compenso risultante per ora/giorno. */
  rate: number | null
  /** Importo massimo consentito con le ore/giorni indicati. */
  maxAmount: number | null
  /** Spazio rimasto sotto il massimale (negativo se si sfora). */
  room: number | null
  message: string
}

export function checkLineCap(
  line: Pick<CourseBudgetLine, 'figure' | 'hours' | 'days' | 'person_id'>,
  amount: number,
  caps: RateCap[],
  band: PayBand | null,
  program: string,
): CapCheck {
  const unit = figureUnit(line.figure)
  const base = { cap: null, unit, qty: null, rate: null, maxAmount: null, room: null }
  if (!unit || !line.person_id) return { ...base, status: 'not_applicable', message: '' }
  const capFigure = line.figure as CapFigure
  if (figureHasBands(caps, line.figure) && !band) {
    return { ...base, status: 'missing_band', message: 'Manca la fascia (A/B/C) della persona' }
  }
  const cap = findCap(caps, capFigure, unit, band, program)
  const qty = unit === 'hour' ? line.hours : line.days
  const qtyNum = qty == null ? null : Number(qty)
  const rate = qtyNum ? round2(amount / qtyNum) : null
  if (!cap) {
    return {
      ...base,
      qty: qtyNum,
      rate,
      status: 'no_cap',
      message: 'Nessun massimale per questa figura',
    }
  }
  if (!qtyNum) {
    return {
      ...base,
      cap,
      status: 'missing_qty',
      message: unit === 'hour' ? 'Indica le ore per controllare il massimale' : 'Indica i giorni per controllare il massimale',
    }
  }
  const maxAmount = round2(Number(cap.max_amount) * qtyNum)
  const room = round2(maxAmount - amount)
  const unitLabel = unit === 'hour' ? 'ora' : 'giorno'
  if (room < 0) {
    return {
      cap,
      unit,
      qty: qtyNum,
      rate,
      maxAmount,
      room,
      status: 'over',
      message: `${formatEuro(rate ?? 0)} €/${unitLabel}: supera il massimale di ${formatEuro(Number(cap.max_amount))} €/${unitLabel} di ${formatEuro(-room)} €`,
    }
  }
  return {
    cap,
    unit,
    qty: qtyNum,
    rate,
    maxAmount,
    room,
    status: 'ok',
    message: `${formatEuro(rate ?? 0)} €/${unitLabel} (massimo ${formatEuro(Number(cap.max_amount))})`,
  }
}

export interface BudgetRow {
  line: CourseBudgetLine
  /** Lordo al collaboratore (per i co.co.co. è l'importo senza gli oneri dell'ente). */
  gross: number
  /** Importo a preventivo (sull'approvato). */
  planned: number
  /** Importo attuale: consuntivo sull'erogato se c'è, altrimenti preventivo. */
  amount: number
  percent: number | null
  check: CapCheck
  payments: BudgetPayment[]
  paid: number
  residual: number
}

export interface MacroTotal {
  code: CostMacro['code']
  label: string
  amount: number
  percent: number | null
}

export interface PersonRoom {
  lineId: string
  itemCode: string
  figure: BudgetFigure
  amount: number
  room: number | null
  status: CapStatus
}

export interface PersonSummary {
  personId: string
  /** Quota obiettivo in percentuale (null se la persona non ha una quota). */
  targetPercent: number | null
  target: number | null
  assigned: number
  /** Quota obiettivo meno assegnato: positivo = manca, negativo = eccede. */
  gap: number | null
  /** Spazio sotto i massimali nei suoi incarichi (solo righe con massimale e ore/giorni). */
  room: number
  lines: PersonRoom[]
  paid: number
  advice: string
}

/** Tipo di rapporto della riga: i fornitori e i costi sono fatture se non indicato. */
export function effectiveContract(line: Pick<CourseBudgetLine, 'contract_type' | 'figure'>): ContractType | null {
  if (line.contract_type) return line.contract_type
  if (line.figure === 'supplier' || line.figure === 'cost') return 'invoice'
  return null
}

export interface ChargeRow {
  charge: BudgetCharge
  base: number
  amount: number
  /**
   * true per INPS e INAIL dei co.co.co.: gli importi delle righe sono il costo totale per l'ente,
   * quindi l'onere è già dentro la riga (lordo al collaboratore + oneri) e non riduce il margine.
   */
  included: boolean
}

/** Oneri compresi nell'importo della riga (costo totale): quelli sui compensi co.co.co. */
export const isIncludedBase = (base: ChargeBase): boolean => base === 'cococo' || base === 'cococo_reduced'

/** Somma delle aliquote comprese nella riga per il tipo di rapporto (es. 23,35 + 2,09). */
export function includedRate(charges: BudgetCharge[], contract: ContractType | null): number {
  if (contract !== 'cococo' && contract !== 'cococo_reduced') return 0
  return charges.filter((c) => c.active && c.base === contract).reduce((n, c) => n + Number(c.rate), 0)
}

/** Lordo al collaboratore da un costo totale per l'ente: costo / (1 + aliquote). */
export function grossFromCost(cost: number, ratePercent: number): number {
  return ratePercent ? round2((cost * 100) / (100 + ratePercent)) : cost
}

/** Base di calcolo di un onere sulle righe del piano. */
export function chargeBase(base: ChargeBase, rows: BudgetRow[], total: number | null): number {
  const sumOf = (pred: (r: BudgetRow) => boolean) => round2(rows.filter(pred).reduce((n, r) => n + r.amount, 0))
  if (base === 'cococo') return sumOf((r) => effectiveContract(r.line) === 'cococo')
  if (base === 'cococo_reduced') return sumOf((r) => effectiveContract(r.line) === 'cococo_reduced')
  if (base === 'total') return total ?? 0
  // IRAP: valore della produzione ≈ ricavi meno costi deducibili (fatture di fornitori e professionisti);
  // compensi co.co.co., occasionali e relativi contributi non si deducono.
  const deductible = sumOf((r) => effectiveContract(r.line) === 'invoice')
  return round2(Math.max(0, (total ?? 0) - deductible))
}

export function computeCharges(charges: BudgetCharge[], rows: BudgetRow[], total: number | null): ChargeRow[] {
  return charges
    .filter((c) => c.active)
    .sort((a, b) => a.sort - b.sort)
    .map((charge) => {
      const base = chargeBase(charge.base, rows, total)
      if (isIncludedBase(charge.base)) {
        // base = costo totale delle righe: la quota di questo onere è costo × r / (100 + R)
        const R = charges.filter((c) => c.active && c.base === charge.base).reduce((n, c) => n + Number(c.rate), 0)
        return { charge, base, amount: round2((base * Number(charge.rate)) / (100 + R)), included: true }
      }
      return { charge, base, amount: round2((base * Number(charge.rate)) / 100), included: false }
    })
}

export interface BudgetInput {
  /** Oneri a carico dell'ente da stimare (INPS, INAIL, IRAP). */
  charges?: BudgetCharge[]
  /** Fornitori, per segnalare quelli collegati. */
  suppliers?: Supplier[]
  /** Importo approvato (preventivo). */
  approved?: number | null
  /** Importo erogato (consuntivo); null = non ancora erogato. */
  total: number | null
  lines: CourseBudgetLine[]
  shares: CourseBudgetShare[]
  caps: RateCap[]
  program: string
  bands: Record<string, PayBand | null>
  payments: BudgetPayment[]
  durationHours: number | null
}

export interface BudgetSummary {
  /** Base attuale: erogato se c'è, altrimenti approvato. */
  total: number | null
  approved: number | null
  /** true quando gli importi sono riportati sull'erogato (consuntivo). */
  isFinal: boolean
  plannedTotal: number
  rows: BudgetRow[]
  macros: MacroTotal[]
  assigned: number
  /** Totale meno assegnato: positivo = da assegnare/recuperare, negativo = si supera il totale. */
  difference: number | null
  paid: number
  residual: number
  /** Oneri stimati a carico dell'ente. */
  charges: ChargeRow[]
  /** Oneri fuori dalle righe (IRAP…): riducono il margine. */
  chargesTotal: number
  /** Oneri già compresi negli importi delle righe (INPS e INAIL dei co.co.co.). */
  includedTotal: number
  /** Totale meno righe meno oneri: quello che resta a Cambia-Menti. */
  margin: number | null
  people: PersonSummary[]
  /** Pagamenti del corso non collegati a una riga del piano. */
  unlinked: BudgetPayment[]
  warnings: string[]
}

const sumBy = <T,>(list: T[], f: (x: T) => number) => round2(list.reduce((n, x) => n + f(x), 0))

export function computeBudget(input: BudgetInput): BudgetSummary {
  const { lines, shares, caps, program, bands, payments, durationHours } = input
  const bases = budgetBases(input.approved ?? null, input.total)
  const total = bases.actual
  const sorted = [...lines].sort(
    (a, b) => a.item_code.localeCompare(b.item_code, 'it', { numeric: true }) || a.sort - b.sort,
  )
  const lineIds = new Set(lines.map((l) => l.id))

  const rows: BudgetRow[] = sorted.map((line) => {
    const amount = lineAmount(line, total, bases.ratio)
    const planned = lineAmount(line, bases.planned, 1)
    const gross = grossFromCost(amount, includedRate(input.charges ?? [], effectiveContract(line)))
    const linked = payments.filter((p) => p.budget_line_id === line.id)
    const paid = sumBy(linked, (p) => Number(p.amount))
    return {
      line,
      planned,
      amount,
      percent: line.percent != null ? Number(line.percent) : percentOf(amount, total),
      gross,
      // I massimali sono al lordo IRPEF e al netto dei contributi a carico del committente
      check: checkLineCap(line, gross, caps, line.person_id ? (bands[line.person_id] ?? null) : null, program),
      payments: linked,
      paid,
      residual: round2(amount - paid),
    }
  })

  const assigned = sumBy(rows, (r) => r.amount)
  const macros: MacroTotal[] = COST_MACROS.map((m) => {
    const amount = sumBy(
      rows.filter((r) => macroOf(r.line.item_code) === m.code),
      (r) => r.amount,
    )
    return { code: m.code, label: m.label, amount, percent: percentOf(amount, total) }
  })

  const personIds = [
    ...new Set([...shares.map((s) => s.person_id), ...lines.map((l) => l.person_id).filter((x): x is string => !!x)]),
  ]
  const people: PersonSummary[] = personIds.map((personId) => {
    const share = shares.find((s) => s.person_id === personId)
    const mine = rows.filter((r) => r.line.person_id === personId)
    const assignedP = sumBy(mine, (r) => r.amount)
    const targetPercent = share ? Number(share.percent) : null
    const target = share && total != null ? round2((total * Number(share.percent)) / 100) : null
    const gap = target == null ? null : round2(target - assignedP)
    const room = sumBy(
      mine.filter((r) => r.check.room != null && r.check.room > 0),
      (r) => r.check.room ?? 0,
    )
    return {
      personId,
      targetPercent,
      target,
      assigned: assignedP,
      gap,
      room,
      lines: mine.map((r) => ({
        lineId: r.line.id,
        itemCode: r.line.item_code,
        figure: r.line.figure,
        amount: r.amount,
        room: r.check.room,
        status: r.check.status,
      })),
      paid: sumBy(mine, (r) => r.paid),
      advice: shareAdvice(gap, room),
    }
  })

  const warnings: string[] = []
  const difference = total == null ? null : round2(total - assigned)
  if (total == null) warnings.push('Manca l’importo approvato o erogato: le righe in percentuale valgono 0.')
  if (input.approved != null && input.total != null && input.total > input.approved + 0.005) {
    warnings.push(
      `L’erogato (${formatEuro(input.total)} €) supera l’approvato (${formatEuro(input.approved)} €): controlla gli importi.`,
    )
  }
  else if (difference != null && Math.abs(difference) >= 0.01) {
    warnings.push(
      difference > 0
        ? `Restano da assegnare ${formatEuro(difference)} € (da recuperare).`
        : `Le righe superano l’importo erogato di ${formatEuro(-difference)} €.`,
    )
  }
  const percentSum = lines.reduce((n, l) => n + Number(l.percent ?? 0), 0)
  if (percentSum > 100.0001) warnings.push(`Le percentuali sommano al ${percentSum.toFixed(2).replace('.', ',')}%.`)

  for (const r of rows) {
    if (r.check.status === 'over') {
      warnings.push(`${r.line.item_code} ${FIGURE_LABELS[r.line.figure]}: ${r.check.message}.`)
    }
    if (r.residual < -0.005) {
      warnings.push(`${r.line.item_code}: pagato ${formatEuro(r.paid)} € più del previsto (${formatEuro(r.amount)} €).`)
    }
  }
  if (durationHours) {
    for (const fig of ['teacher', 'tutor'] as const) {
      const hours = rows
        .filter((r) => r.line.figure === fig || (fig === 'tutor' && r.line.figure === 'tutor_fad'))
        .reduce((n, r) => n + Number(r.line.hours ?? 0), 0)
      if (hours > durationHours + 0.001) {
        warnings.push(
          `Le ore di ${fig === 'teacher' ? 'docenza' : 'tutoraggio'} (${hours}) superano la durata del corso (${durationHours} ore).`,
        )
      }
    }
  }
  for (const p of people) {
    if (p.gap != null && p.gap > 0.005 && p.room + 0.005 < p.gap) {
      warnings.push(
        `Quota non coperta per una persona: mancano ${formatEuro(p.gap)} € e nei suoi incarichi c’è spazio solo per ${formatEuro(p.room)} €.`,
      )
    }
  }

  const charges = computeCharges(input.charges ?? [], rows, total)
  const chargesTotal = sumBy(
    charges.filter((c) => !c.included),
    (c) => c.amount,
  )
  const includedTotal = sumBy(
    charges.filter((c) => c.included),
    (c) => c.amount,
  )
  const noContract = rows.filter((r) => r.line.person_id && !effectiveContract(r.line)).length
  if (total != null && charges.length && chargesTotal > 0.005 && total - assigned - chargesTotal < -0.005) {
    warnings.push(
      `Entra 100 esce 100: gli oneri fuori dalle righe (${formatEuro(chargesTotal)} €, es. IRAP) non sono coperti. Riduci le righe o prevedi la quota nel piano.`,
    )
  }
  if (noContract && charges.length) {
    warnings.push(
      `${noContract} ${noContract === 1 ? 'riga con persona non ha' : 'righe con persona non hanno'} il tipo di rapporto: i loro oneri non sono stimati.`,
    )
  }
  for (const r of rows) {
    const sup = r.line.supplier_id ? input.suppliers?.find((x) => x.id === r.line.supplier_id) : null
    if (sup?.related_party) {
      warnings.push(
        `${r.line.item_code}: ${sup.name} è un fornitore collegato. Servizio reale, a prezzo di mercato, con il parere del commercialista.`,
      )
    }
  }

  const unlinked = payments.filter((p) => !p.budget_line_id || !lineIds.has(p.budget_line_id))
  const paid = sumBy(rows, (r) => r.paid)
  return {
    total,
    approved: input.approved ?? null,
    isFinal: bases.isFinal && input.approved != null,
    plannedTotal: sumBy(rows, (r) => r.planned),
    rows,
    macros,
    assigned,
    difference,
    paid,
    residual: round2(assigned - paid),
    charges,
    chargesTotal,
    includedTotal,
    margin: total == null ? null : round2(total - assigned - chargesTotal),
    people,
    unlinked,
    warnings,
  }
}

function shareAdvice(gap: number | null, room: number): string {
  if (gap == null) return ''
  if (Math.abs(gap) < 0.01) return 'Quota coperta'
  if (gap < 0) return `Supera la quota di ${formatEuro(-gap)} €`
  if (room + 0.005 >= gap) {
    return `Mancano ${formatEuro(gap)} €: c’è spazio sotto i massimali dei suoi incarichi (${formatEuro(room)} €)`
  }
  return `Mancano ${formatEuro(gap)} €: i suoi incarichi arrivano al massimale (spazio ${formatEuro(room)} €). Serve un altro incarico davvero svolto, con lettera e ore.`
}

export interface MonthlyCheck {
  personId: string
  period: string
  total: number
  cap: number
  capLabel: string
}

/**
 * Co.co.co.: somma dei compensi del mese (cedolini di tutti i corsi) contro il massimale mensile
 * della fascia e il cumulo di 5.000 €/mese. Restituisce solo i mesi che sforano.
 */
export function cococoMonthlyOverruns(
  payments: Pick<BudgetPayment, 'person_id' | 'amount' | 'period'>[],
  caps: RateCap[],
  bands: Record<string, PayBand | null>,
  program: string,
): MonthlyCheck[] {
  const byKey = new Map<string, { personId: string; period: string; total: number }>()
  for (const p of payments) {
    if (!p.person_id || !p.period) continue
    const period = p.period.slice(0, 7)
    const key = `${p.person_id}|${period}`
    const cur = byKey.get(key) ?? { personId: p.person_id, period, total: 0 }
    cur.total = round2(cur.total + Number(p.amount))
    byKey.set(key, cur)
  }
  const out: MonthlyCheck[] = []
  for (const v of byKey.values()) {
    const band = bands[v.personId] ?? null
    const bandCap = band ? findCap(caps.filter((c) => c.band !== ''), 'cococo', 'month', band, program) : null
    const cumulative = findCap(caps.filter((c) => c.band === ''), 'cococo', 'month', null, program)
    const limits = [
      bandCap && { cap: Number(bandCap.max_amount), label: `fascia ${band}` },
      cumulative && { cap: Number(cumulative.max_amount), label: 'cumulo incarichi' },
    ].filter((x): x is { cap: number; label: string } => !!x)
    const hit = limits.sort((a, b) => a.cap - b.cap).find((l) => v.total > l.cap + 0.005)
    if (hit) out.push({ ...v, cap: hit.cap, capLabel: hit.label })
  }
  return out.sort((a, b) => a.period.localeCompare(b.period))
}

/** Righe e quote del corso come modello (senza persone se keepPeople è false). */
export function toTemplate(
  lines: CourseBudgetLine[],
  shares: CourseBudgetShare[],
  keepPeople: boolean,
): { lines: TemplateLine[]; shares: TemplateShare[] } {
  return {
    lines: [...lines]
      .sort((a, b) => a.item_code.localeCompare(b.item_code, 'it', { numeric: true }) || a.sort - b.sort)
      .map((l) => ({
        item_code: l.item_code,
        label: l.label,
        person_id: keepPeople ? l.person_id : null,
        payee: l.payee,
        supplier_id: l.supplier_id ?? null,
        contract_type: l.contract_type ?? null,
        figure: l.figure,
        percent: l.percent,
        amount: l.amount,
        hours: l.hours,
        days: l.days,
        notes: l.notes,
      })),
    shares: keepPeople ? shares.map((s) => ({ person_id: s.person_id, percent: s.percent, notes: s.notes })) : [],
  }
}

/** Righe da inserire su un corso partendo da un modello. */
export function linesFromTemplate(courseId: string, tpl: { lines: TemplateLine[] }) {
  return tpl.lines.map((l, i) => ({
    course_id: courseId,
    item_code: l.item_code,
    label: l.label ?? '',
    person_id: l.person_id ?? null,
    payee: l.payee ?? '',
    supplier_id: l.supplier_id ?? null,
    contract_type: l.contract_type ?? null,
    figure: l.figure ?? 'other',
    percent: l.percent ?? null,
    amount: l.amount ?? null,
    hours: l.hours ?? null,
    days: l.days ?? null,
    notes: l.notes ?? '',
    sort: i,
  }))
}

/** Righe per l'Excel nello stesso schema della scheda finanziaria. */
export function budgetExportRows(
  summary: BudgetSummary,
  nameOf: (personId: string) => string,
  supplierName?: (supplierId: string) => string,
): { headers: string[]; rows: string[][] } {
  const headers = [
    'Voce',
    'Descrizione',
    'Figura',
    'Nominativo',
    '%',
    'Preventivo',
    'Importo',
    'Ore/giorni',
    'Titolo di pagamento',
    'Data di pagamento',
    'Totale pagato',
    'Residuo',
  ]
  const money = (n: number) => formatEuro(n)
  const rows: string[][] = []
  for (const macro of COST_MACROS) {
    rows.push([macro.code.replace('B', 'B '), macro.label.toUpperCase(), '', '', '', '', '', '', '', '', '', ''])
    for (const r of summary.rows.filter((x) => macroOf(x.line.item_code) === macro.code)) {
      const who = r.line.person_id
        ? nameOf(r.line.person_id)
        : (r.line.supplier_id && supplierName?.(r.line.supplier_id)) || r.line.payee
      const qty = r.line.hours != null ? `${r.line.hours} ore` : r.line.days != null ? `${r.line.days} gg` : ''
      rows.push([
        r.line.item_code,
        r.line.label || costItemLabel(r.line.item_code),
        FIGURE_LABELS[r.line.figure],
        who,
        r.percent == null ? '' : r.percent.toFixed(2).replace('.', ','),
        money(r.planned),
        money(r.amount),
        qty,
        r.payments.map((p) => p.reference).filter(Boolean).join('; '),
        r.payments.map((p) => p.paid_on.split('-').reverse().join('/')).join('; '),
        money(r.paid),
        money(r.residual),
      ])
    }
    const m = summary.macros.find((x) => x.code === macro.code)!
    const plannedMacro = summary.rows
      .filter((x) => macroOf(x.line.item_code) === macro.code)
      .reduce((n, x) => n + x.planned, 0)
    rows.push([
      '',
      `TOTALE ${macro.code}`,
      '',
      '',
      m.percent == null ? '' : m.percent.toFixed(2).replace('.', ','),
      money(round2(plannedMacro)),
      money(m.amount),
      '',
      '',
      '',
      '',
      '',
    ])
  }
  rows.push([
    '',
    'TOTALE COSTI DELL’OPERAZIONE',
    '',
    '',
    '',
    money(summary.plannedTotal),
    money(summary.assigned),
    '',
    '',
    '',
    money(summary.paid),
    money(summary.residual),
  ])
  if (summary.difference != null) {
    rows.push(['', 'Da recuperare', '', '', '', '', money(summary.difference), '', '', '', '', ''])
  }
  for (const c of summary.charges) {
    rows.push([
      '',
      `Onere stimato${c.included ? ' (compreso nelle righe)' : ''}: ${c.charge.label}${c.charge.to_confirm ? ' (da confermare)' : ''}`,
      '',
      '',
      c.charge.rate.toFixed(2).replace('.', ','),
      money(c.base),
      money(c.amount),
      '',
      '',
      '',
      '',
      '',
    ])
  }
  if (summary.margin != null && summary.charges.length) {
    rows.push(['', 'Margine dopo gli oneri stimati', '', '', '', '', money(summary.margin), '', '', '', '', ''])
  }
  return { headers, rows }
}
