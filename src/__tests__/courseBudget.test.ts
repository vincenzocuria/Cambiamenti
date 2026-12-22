import { describe, expect, it } from 'vitest'
import {
  budgetExportRows,
  checkLineCap,
  cococoMonthlyOverruns,
  computeBudget,
  findCap,
  lineAmount,
  linesFromTemplate,
  toTemplate,
  type CourseBudgetLine,
  type RateCap,
} from '../lib/courseBudget'

const caps: RateCap[] = [
  ['teacher', 'A', 'hour', 100],
  ['teacher', 'B', 'hour', 80],
  ['teacher', 'C', 'hour', 50],
  ['tutor', '', 'hour', 30],
  ['tutor_fad', '', 'hour', 50],
  ['coordinator', '', 'day', 150],
  ['cococo', 'A', 'month', 3000],
  ['cococo', 'C', 'month', 1200],
  ['cococo', '', 'month', 5000],
].map(([figure, band, unit, max], i) => ({
  id: `cap${i}`,
  program: '',
  figure,
  band,
  unit,
  max_amount: max,
  max_days_month: null,
  source: 'Circ. 2/2009',
})) as RateCap[]

let seq = 0
const line = (over: Partial<CourseBudgetLine>): CourseBudgetLine => ({
  id: `l${++seq}`,
  course_id: 'c1',
  item_code: 'B.2.1',
  label: '',
  person_id: null,
  payee: '',
  figure: 'other',
  percent: null,
  amount: null,
  hours: null,
  days: null,
  sort: 0,
  notes: '',
  created_at: '',
  ...over,
})

/** Scheda finanziaria EIPASS 7 moduli ED1 (totale 26.051,40). */
const ed1 = [
  line({ item_code: 'B.1.2', person_id: 'diiuri', figure: 'designer', amount: 1823.6 }),
  line({ item_code: 'B.1.4', payee: 'ACUS', figure: 'supplier', amount: 733.31, label: 'Selezione e orientamento' }),
  line({ item_code: 'B.1.4', person_id: 'bonafede', figure: 'other', amount: 1400 }),
  line({ item_code: 'B.1.6', person_id: 'curia', figure: 'other', amount: 1600 }),
  line({ item_code: 'B.2.1', person_id: 'derosis', figure: 'teacher', amount: 1800, hours: 35.06 }),
  line({ item_code: 'B.2.1', person_id: 'demarte', figure: 'teacher', amount: 1800 }),
  line({ item_code: 'B.2.4', payee: 'INAIL', figure: 'cost', amount: 250 }),
  line({ item_code: 'B.2.4', person_id: 'curia', figure: 'tutor_fad', amount: 1164.4, label: 'Assistenza FAD' }),
  line({ item_code: 'B.2.5', person_id: 'manuel', figure: 'tutor', amount: 5295.53, hours: 179.75 }),
  line({ item_code: 'B.2.6', payee: 'Gettoni presenza', figure: 'cost', amount: 105 }),
  line({ item_code: 'B.4.1', person_id: 'giordano', figure: 'director', amount: 3891.78 }),
  line({ item_code: 'B.4.2', person_id: 'tarantino', figure: 'admin', amount: 2801.79 }),
  line({ item_code: 'B.4.2', person_id: 'derosis', figure: 'admin', amount: 2817.36 }),
  line({ item_code: 'B.4.3', person_id: 'busa', figure: 'other', amount: 568.63 }),
]

const base = {
  total: 26051.4,
  lines: ed1,
  shares: [],
  caps,
  program: '',
  bands: { derosis: 'B' as const },
  payments: [],
  durationHours: 180,
}

describe('piano finanziario', () => {
  it('ricostruisce i totali della scheda ED1', () => {
    const s = computeBudget(base)
    expect(s.assigned).toBe(26051.4)
    expect(s.difference).toBe(0)
    expect(s.macros.map((m) => m.amount)).toEqual([5556.91, 10414.93, 0, 10079.56])
    expect(s.warnings).toEqual([])
  })

  it('calcola le righe in percentuale sull’importo erogato', () => {
    expect(lineAmount({ percent: 10, amount: null }, 26051.4)).toBe(2605.14)
    expect(lineAmount({ percent: 10, amount: 999 }, null)).toBe(0)
    expect(lineAmount({ percent: null, amount: 1800 }, 26051.4)).toBe(1800)
  })

  it('controlla il massimale orario per figura e fascia', () => {
    const teacher = { figure: 'teacher' as const, hours: 35.06, days: null, person_id: 'p' }
    expect(checkLineCap(teacher, 1800, caps, 'B', '').status).toBe('ok')
    const c = checkLineCap(teacher, 1800, caps, 'C', '')
    expect(c.status).toBe('over')
    expect(c.rate).toBe(51.34)
    expect(checkLineCap(teacher, 1800, caps, null, '').status).toBe('missing_band')
    const tutor = checkLineCap({ figure: 'tutor', hours: 179.75, days: null, person_id: 'p' }, 5295.53, caps, null, '')
    expect(tutor.status).toBe('ok')
    expect(tutor.rate).toBe(29.46)
    expect(checkLineCap({ figure: 'tutor', hours: null, days: null, person_id: 'p' }, 100, caps, null, '').status).toBe(
      'missing_qty',
    )
  })

  it('controlla il massimale sul lordo del co.co.co., senza gli oneri dell’ente', () => {
    const inps = { id: 'a', code: 'inps_gs', label: 'INPS', rate: 23.3533, base: 'cococo' as const, to_confirm: false, source: '', active: true, sort: 1 }
    const s = computeBudget({
      ...base,
      total: 10000,
      lines: [line({ item_code: 'B.2.5', person_id: 'm', figure: 'tutor', amount: 3500, hours: 100, contract_type: 'cococo' })],
      charges: [inps],
      bands: {},
    })
    // 3.500 di costo → 2.837,40 lordi → 28,37 €/ora, sotto i 30
    expect(s.rows[0].check.status).toBe('ok')
    expect(s.rows[0].check.rate).toBe(28.37)
  })

  it('preferisce i massimali dell’avviso a quelli generali', () => {
    const own: RateCap = { ...caps[3], id: 'x', program: 'GOL', max_amount: 25 }
    expect(findCap([...caps, own], 'tutor', 'hour', null, 'GOL')?.max_amount).toBe(25)
    expect(findCap([...caps, own], 'tutor', 'hour', null, 'Skills')?.max_amount).toBe(30)
  })

  it('segnala la differenza col totale e lo sforamento del massimale', () => {
    const s = computeBudget({ ...base, lines: ed1.slice(1), bands: { derosis: 'C' } })
    expect(s.difference).toBe(1823.6)
    expect(s.warnings.some((w) => w.includes('da recuperare'))).toBe(true)
    expect(s.warnings.some((w) => w.includes('supera il massimale'))).toBe(true)
  })

  it('quota socio: mostra quanto manca e lo spazio negli incarichi', () => {
    const lines = [
      line({ person_id: 'curia', figure: 'teacher', amount: 1000, hours: 20 }),
      line({ item_code: 'B.4.2', person_id: 'curia', figure: 'coordinator', amount: 300, days: 4 }),
    ]
    const s = computeBudget({
      ...base,
      total: 20000,
      lines,
      bands: { curia: 'C' },
      shares: [{ course_id: 'c1', person_id: 'curia', percent: 10, notes: '' }],
    })
    const p = s.people.find((x) => x.personId === 'curia')!
    expect(p.target).toBe(2000)
    expect(p.assigned).toBe(1300)
    expect(p.gap).toBe(700)
    // docente fascia C: 20 h × 50 = 1.000 (pieno); coordinatore: 4 gg × 150 = 600, spazio 300
    expect(p.room).toBe(300)
    expect(p.advice).toContain('Serve un altro incarico')
    expect(s.warnings.some((w) => w.includes('Quota non coperta'))).toBe(true)
  })

  it('pagato e residuo per riga, pagamenti non collegati', () => {
    const manuel = ed1[8]
    const s = computeBudget({
      ...base,
      payments: [
        { id: 'p1', course_id: 'c1', person_id: 'manuel', amount: 5295.33, paid_on: '2026-11-30', reference: 'Bonifico', budget_line_id: manuel.id },
        { id: 'p2', course_id: 'c1', person_id: 'curia', amount: 500, paid_on: '2026-11-30', reference: '', budget_line_id: null },
      ],
    })
    const row = s.rows.find((r) => r.line.id === manuel.id)!
    expect(row.paid).toBe(5295.33)
    expect(row.residual).toBe(0.2)
    expect(s.unlinked.map((p) => p.id)).toEqual(['p2'])
  })

  it('avvisa se le ore di docenza superano la durata del corso', () => {
    const s = computeBudget({
      ...base,
      lines: [line({ person_id: 'a', figure: 'teacher', amount: 100, hours: 120 }), line({ person_id: 'b', figure: 'teacher', amount: 100, hours: 70 })],
      total: 200,
      bands: { a: 'A', b: 'A' },
    })
    expect(s.warnings.some((w) => w.includes('superano la durata'))).toBe(true)
  })

  it('co.co.co.: segnala i mesi oltre il massimale su tutti i corsi', () => {
    const over = cococoMonthlyOverruns(
      [
        { person_id: 'manuel', amount: 800, period: '2026-11-01' },
        { person_id: 'manuel', amount: 600, period: '2026-11-01' },
        { person_id: 'manuel', amount: 900, period: '2026-12-01' },
      ],
      caps,
      { manuel: 'C' },
      '',
    )
    expect(over).toEqual([{ personId: 'manuel', period: '2026-11', total: 1400, cap: 1200, capLabel: 'fascia C' }])
  })

  it('oneri stimati dal tipo di rapporto e margine', () => {
    const charges = [
      { id: 'a', code: 'inps_gs', label: 'INPS', rate: 23.3533, base: 'cococo' as const, to_confirm: false, source: '', active: true, sort: 1 },
      { id: 'b', code: 'inps_r', label: 'INPS rid.', rate: 16, base: 'cococo_reduced' as const, to_confirm: false, source: '', active: true, sort: 2 },
      { id: 'c', code: 'irap', label: 'IRAP', rate: 3.9, base: 'irap' as const, to_confirm: true, source: '', active: true, sort: 3 },
      { id: 'd', code: 'off', label: 'Spento', rate: 50, base: 'total' as const, to_confirm: true, source: '', active: false, sort: 4 },
    ]
    const lines = [
      line({ item_code: 'B.2.5', person_id: 'manuel', figure: 'tutor', amount: 3000, contract_type: 'cococo' }),
      line({ item_code: 'B.1.6', person_id: 'curia', figure: 'other', amount: 1000, contract_type: 'cococo_reduced' }),
      line({ item_code: 'B.2.8', payee: 'Noleggio PC', figure: 'supplier', amount: 2000 }),
      line({ item_code: 'B.4.1', person_id: 'giordano', figure: 'director', amount: 1000 }),
    ]
    const s = computeBudget({ ...base, total: 10000, lines, charges, bands: {} })
    // co.co.co.: importo = costo totale, l'onere è dentro la riga (3000 × 23,3533 / 123,3533)
    expect(s.charges.map((c) => [c.charge.code, c.base, c.amount, c.included])).toEqual([
      ['inps_gs', 3000, 567.96, true],
      ['inps_r', 1000, 137.93, true],
      ['irap', 8000, 312, false],
    ])
    expect(s.includedTotal).toBe(705.89)
    expect(s.chargesTotal).toBe(312)
    expect(s.margin).toBe(2688)
    expect(s.rows.find((r) => r.line.person_id === 'manuel')?.gross).toBe(2432.04)
    expect(s.warnings.some((w) => w.includes('tipo di rapporto'))).toBe(true)
  })

  it('segnala il fornitore collegato', () => {
    const s = computeBudget({
      ...base,
      lines: [line({ item_code: 'B.2.8', figure: 'supplier', supplier_id: 's1', amount: 500 })],
      suppliers: [{ id: 's1', name: 'Multimedia Services', vat_number: '', tax_code: '', email: '', related_party: true, notes: '', created_at: '' }],
    })
    expect(s.warnings.some((w) => w.includes('fornitore collegato'))).toBe(true)
  })

  it('modelli: senza persone e riapplicati a un altro corso', () => {
    const tpl = toTemplate(ed1, [{ course_id: 'c1', person_id: 'curia', percent: 10, notes: '' }], false)
    expect(tpl.lines).toHaveLength(14)
    expect(tpl.lines.every((l) => l.person_id == null)).toBe(true)
    expect(tpl.shares).toEqual([])
    const rows = linesFromTemplate('c2', tpl)
    expect(rows[0]).toMatchObject({ course_id: 'c2', item_code: 'B.1.2', sort: 0 })
  })

  it('esporta nello schema della scheda', () => {
    const s = computeBudget(base)
    const { rows } = budgetExportRows(s, (id) => id.toUpperCase())
    expect(rows.find((r) => r[1] === 'TOTALE B2')?.[6]).toBe('10.414,93')
    expect(rows.at(-1)).toEqual(['', 'Da recuperare', '', '', '', '', '0,00', '', '', '', '', ''])
  })

  it('preventivo sull’approvato, consuntivo sull’erogato minore', () => {
    const lines = [
      line({ person_id: 'a', figure: 'other', percent: 10 }),
      line({ item_code: 'B.4.1', person_id: 'b', figure: 'director', amount: 9000 }),
    ]
    const s = computeBudget({ ...base, lines, approved: 30000, total: 27000 })
    expect(s.isFinal).toBe(true)
    expect(s.rows.map((r) => [r.planned, r.amount])).toEqual([
      [3000, 2700],
      [9000, 8100],
    ])
    expect(s.plannedTotal).toBe(12000)
    const pre = computeBudget({ ...base, lines, approved: 30000, total: null })
    expect(pre.isFinal).toBe(false)
    expect(pre.rows[0].amount).toBe(3000)
    const over = computeBudget({ ...base, lines, approved: 30000, total: 31000 })
    expect(over.warnings.some((w) => w.includes('supera l’approvato'))).toBe(true)
  })
})
