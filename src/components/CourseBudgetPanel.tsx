import { useCallback, useEffect, useMemo, useState } from 'react'
import { DangerButton, PrimaryButton, SecondaryButton } from './Buttons'
import { fieldInputClass } from './Field'
import { euro, parseEuroInput } from '../lib/paymentsSummary'
import { fmtDate, fullName } from '../lib/format'
import { exportExcel } from '../lib/exportExcel'
import {
  CAP_FIGURE_LABELS,
  CHARGE_BASE_LABELS,
  CONTRACT_LABELS,
  COST_ITEMS,
  COST_MACROS,
  DEFAULT_ITEM_FOR_FIGURE,
  FIGURE_LABELS,
  UNIT_LABELS,
  budgetExportRows,
  cococoMonthlyOverruns,
  computeBudget,
  costItemLabel,
  figureHasBands,
  figureUnit,
  macroOf,
  type BudgetCharge,
  type BudgetFigure,
  type ChargeRow,
  type ContractType,
  type Supplier,
  type BudgetRow,
  type BudgetSummary,
  type CourseBudgetLine,
  type PayBand,
  type RateCap,
} from '../lib/courseBudget'
import {
  addBudgetLine,
  addProgramCap,
  createSupplier,
  deleteSupplier,
  updateBudgetCharge,
  updateSupplier,
  type PassiveInvoice,
  type SupplierInput,
  applyBudgetTemplate,
  createLinePayment,
  deleteBudgetLine,
  deleteBudgetShare,
  deleteRateCap,
  linkPaymentToLine,
  loadCourseBudget,
  saveBudgetHeader,
  saveBudgetTemplate,
  setPersonBand,
  updateBudgetLine,
  updateRateCap,
  upsertBudgetShare,
  type CourseBudgetData,
} from '../services/courseBudget'
import { listPeople } from '../services/people'
import type { Course, Person } from '../types/db'

const smallInput = fieldInputClass.replace('px-3 py-2', 'px-2 py-1')
const FIGURES = Object.keys(FIGURE_LABELS) as BudgetFigure[]
const pct = (n: number | null) => (n == null ? '' : `${n.toFixed(2).replace('.', ',')}%`)
const numText = (n: number | null) => (n == null ? '' : String(n).replace('.', ','))
const parseNum = (s: string): number | null => {
  const v = s.trim().replace('%', '').replace(',', '.')
  if (v === '') return null
  const n = Number(v)
  return Number.isNaN(n) ? null : n
}

export interface BudgetBadge {
  text: string
  tone: 'ok' | 'warn' | 'muted'
}

/** Piano finanziario di rendicontazione del corso (voci B1–B4, persone, quote, pagamenti). */
export function CourseBudgetPanel({
  course,
  recognized,
  approvedFromReport,
  onSummary,
}: {
  course: Course
  /** Importo riconosciuto dai verbali: erogato predefinito (consuntivo). */
  recognized: number | null
  /** Importo a preventivo letto dai verbali: approvato predefinito. */
  approvedFromReport: number | null
  onSummary?: (badge: BudgetBadge) => void
}) {
  const [data, setData] = useState<CourseBudgetData | null>(null)
  const [people, setPeople] = useState<Person[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [openPayments, setOpenPayments] = useState<string | null>(null)

  const reload = useCallback(() => {
    loadCourseBudget(course.id)
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [course.id])

  useEffect(() => {
    reload()
    listPeople('staff')
      .then(setPeople)
      .catch(() => setPeople([]))
  }, [reload])

  const run = useCallback(
    async (fn: () => Promise<void>) => {
      setBusy(true)
      setError(null)
      try {
        await fn()
        reload()
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setBusy(false)
      }
    },
    [reload],
  )

  const total = data?.budget?.total_amount ?? recognized ?? null
  const approved = data?.budget?.approved_amount ?? approvedFromReport ?? null
  const program = course.funding_program ?? ''
  const summary: BudgetSummary | null = useMemo(
    () =>
      data
        ? computeBudget({
            approved,
            total,
            lines: data.lines,
            shares: data.shares,
            caps: data.caps,
            program,
            bands: data.bands,
            payments: data.payments,
            durationHours: course.duration_hours,
            charges: data.charges,
            suppliers: data.suppliers,
          })
        : null,
    [data, approved, total, program, course.duration_hours],
  )
  const monthly = useMemo(
    () => (data ? cococoMonthlyOverruns(data.monthlyPayments, data.caps, data.bands, program) : []),
    [data, program],
  )
  const nameOf = useCallback(
    (id: string) => {
      const p = people.find((x) => x.id === id)
      return p ? fullName(p) : 'Persona'
    },
    [people],
  )

  useEffect(() => {
    if (!summary || !onSummary) return
    if (!summary.rows.length) onSummary({ text: 'da compilare', tone: 'muted' })
    else if (summary.warnings.length || monthly.length) onSummary({ text: `${summary.warnings.length + monthly.length} avvisi`, tone: 'warn' })
    else onSummary({ text: euro(summary.assigned), tone: 'ok' })
  }, [summary, monthly, onSummary])

  if (error && !data) return <p className="text-sm text-red-600">{error}</p>
  if (!data || !summary) return <p className="text-sm text-slate-400">Caricamento…</p>
  if (!data.enabled) {
    return (
      <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">
        Il piano finanziario sarà disponibile dopo l’aggiornamento del database (migrazione 0046).
      </p>
    )
  }

  const addLine = (itemCode: string) =>
    run(() =>
      addBudgetLine({
        course_id: course.id,
        item_code: itemCode,
        label: '',
        person_id: null,
        payee: '',
        figure: (Object.entries(DEFAULT_ITEM_FOR_FIGURE).find(([, c]) => c === itemCode)?.[0] as BudgetFigure) ?? 'other',
        percent: null,
        amount: null,
        hours: null,
        days: null,
        sort: data.lines.length,
        notes: '',
      }),
    )

  const exportXls = () => {
    const { headers, rows } = budgetExportRows(
      summary,
      nameOf,
      (id) => data.suppliers.find((x) => x.id === id)?.name ?? '',
    )
    exportExcel({ title: `Piano finanziario (uso interno) ${course.name} ${course.edition}`.trim(), headers, rows })
  }

  return (
    <div className="space-y-4">
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <HeaderCard
        key={data.budget?.updated_at ?? 'new'}
        summary={summary}
        storedTotal={data.budget?.total_amount ?? null}
        recognized={recognized}
        storedApproved={data.budget?.approved_amount ?? null}
        approvedFromReport={approvedFromReport}
        onSaveApproved={(v) => run(() => saveBudgetHeader(course.id, { approved_amount: v }))}
        templateName={data.budget?.template_name ?? ''}
        templates={data.templates}
        busy={busy}
        onSaveTotal={(v) => run(() => saveBudgetHeader(course.id, { total_amount: v }))}
        onApplyTemplate={(id) => {
          const tpl = data.templates.find((t) => t.id === id)
          if (!tpl) return
          if (data.lines.length && !window.confirm(`Sostituire le ${data.lines.length} righe del piano con il modello «${tpl.name}»?`)) return
          void run(() => applyBudgetTemplate(course.id, tpl))
        }}
        onSaveTemplate={(name, keepPeople) => run(() => saveBudgetTemplate(name, data.lines, data.shares, keepPeople))}
        onExport={exportXls}
      />

      {(summary.warnings.length > 0 || monthly.length > 0) && (
        <ul className="space-y-1 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          {summary.warnings.map((w) => (
            <li key={w}>• {w}</li>
          ))}
          {monthly.map((m) => (
            <li key={`${m.personId}${m.period}`}>
              • {nameOf(m.personId)}: compensi di {m.period.split('-').reverse().join('/')} {euro(m.total)} su tutti i
              corsi, oltre il massimale co.co.co. ({m.capLabel}, {euro(m.cap)}/mese).
            </li>
          ))}
        </ul>
      )}

      {COST_MACROS.map((macro) => {
        const rows = summary.rows.filter((r) => macroOf(r.line.item_code) === macro.code)
        const m = summary.macros.find((x) => x.code === macro.code)!
        return (
          <div key={macro.code} className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
              <h4 className="text-sm font-semibold text-slate-800">
                {macro.code.replace('B', 'B')} · {macro.label}
                <span className="ml-2 font-normal text-slate-500">
                  {euro(m.amount)} {m.percent != null && `· ${pct(m.percent)}`}
                </span>
              </h4>
              <select
                className={`${smallInput} w-auto`}
                value=""
                disabled={busy}
                onChange={(e) => e.target.value && void addLine(e.target.value)}
                aria-label={`Aggiungi riga in ${macro.code}`}
              >
                <option value="">+ Aggiungi riga…</option>
                {macro.items.map((i) => (
                  <option key={i.code} value={i.code}>
                    {i.code} {i.label}
                  </option>
                ))}
              </select>
            </div>
            {rows.length ? (
              <table className="w-full min-w-[64rem] text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-medium text-slate-500">
                    <th className="px-3 py-2">Voce</th>
                    <th className="px-3 py-2">Chi</th>
                    <th className="px-3 py-2">Figura</th>
                    <th className="px-3 py-2">%</th>
                    <th className="px-3 py-2">Importo</th>
                    <th className="px-3 py-2">Ore / gg</th>
                    <th className="px-3 py-2">Massimale</th>
                    <th className="px-3 py-2 text-right">Pagato</th>
                    <th className="px-3 py-2 text-right">Residuo</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <LineRow
                      key={`${r.line.id}${r.line.percent}${r.line.amount}${r.line.person_id}${r.line.figure}${r.line.hours}${r.line.days}${r.line.item_code}${r.line.supplier_id}`}
                      row={r}
                      people={people}
                      suppliers={data.suppliers}
                      invoices={data.invoices}
                      band={r.line.person_id ? (data.bands[r.line.person_id] ?? null) : null}
                      showBand={figureHasBands(data.caps, r.line.figure)}
                      busy={busy}
                      paymentsOpen={openPayments === r.line.id}
                      onTogglePayments={() => setOpenPayments((v) => (v === r.line.id ? null : r.line.id))}
                      onChange={(patch) => run(() => updateBudgetLine(r.line.id, patch))}
                      onBand={(b) => r.line.person_id && run(() => setPersonBand(r.line.person_id!, b))}
                      onDelete={() => {
                        if (window.confirm('Eliminare questa riga del piano? I pagamenti collegati restano, scollegati.')) {
                          void run(() => deleteBudgetLine(r.line.id))
                        }
                      }}
                      unlinked={summary.unlinked.filter((p) => !r.line.person_id || p.person_id === r.line.person_id)}
                      onAddPayment={(p) => run(() => createLinePayment(r.line, p))}
                      onLink={(paymentId, lineId) => run(() => linkPaymentToLine(paymentId, lineId))}
                    />
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="px-4 py-3 text-xs text-slate-400">Nessuna riga.</p>
            )}
          </div>
        )
      })}

      <SharesCard
        summary={summary}
        data={data}
        people={people}
        nameOf={nameOf}
        busy={busy}
        onSave={(personId, percent) =>
          run(() => upsertBudgetShare({ course_id: course.id, person_id: personId, percent, notes: '' }))
        }
        onDelete={(personId) => run(() => deleteBudgetShare(course.id, personId))}
      />

      {summary.unlinked.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
          <h4 className="font-semibold text-slate-800">Pagamenti del corso non collegati al piano</h4>
          <p className="mt-1 text-xs text-slate-500">
            Collegali alla riga giusta da «Pagamenti» nella riga, così pagato e residuo tornano.
          </p>
          <ul className="mt-2 space-y-1">
            {summary.unlinked.map((p) => (
              <li key={p.id} className="text-slate-700">
                {fmtDate(p.paid_on)} · {p.person_id ? nameOf(p.person_id) : 'Costo'} · {euro(p.amount)}
                {p.reference && ` · ${p.reference}`}
              </li>
            ))}
          </ul>
        </div>
      )}

      <ChargesCard
        summary={summary}
        busy={busy}
        onUpdate={(id, patch) => run(() => updateBudgetCharge(id, patch))}
      />

      <SuppliersCard
        suppliers={data.suppliers}
        busy={busy}
        onCreate={(input) => run(async () => void (await createSupplier(input)))}
        onUpdate={(id, patch) => run(() => updateSupplier(id, patch))}
        onDelete={(id) => {
          if (window.confirm('Eliminare questo fornitore? Le righe che lo usano restano, senza fornitore.')) {
            void run(() => deleteSupplier(id))
          }
        }}
      />

      <CapsCard
        caps={data.caps}
        program={program}
        busy={busy}
        onUpdate={(id, v) => run(() => updateRateCap(id, v))}
        onAdd={(cap) => run(() => addProgramCap(cap))}
        onDelete={(id) => run(() => deleteRateCap(id))}
      />
    </div>
  )
}

function HeaderCard({
  summary,
  storedTotal,
  recognized,
  storedApproved,
  approvedFromReport,
  onSaveApproved,
  templateName,
  templates,
  busy,
  onSaveTotal,
  onApplyTemplate,
  onSaveTemplate,
  onExport,
}: {
  summary: BudgetSummary
  storedTotal: number | null
  recognized: number | null
  storedApproved: number | null
  approvedFromReport: number | null
  onSaveApproved: (v: number | null) => void
  templateName: string
  templates: CourseBudgetData['templates']
  busy: boolean
  onSaveTotal: (v: number | null) => void
  onApplyTemplate: (id: string) => void
  onSaveTemplate: (name: string, keepPeople: boolean) => void
  onExport: () => void
}) {
  const [totalText, setTotalText] = useState(storedTotal == null ? '' : numText(storedTotal))
  const [approvedText, setApprovedText] = useState(storedApproved == null ? '' : numText(storedApproved))
  const [tplName, setTplName] = useState(templateName)
  const [keepPeople, setKeepPeople] = useState(true)
  const diff = summary.difference
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <p className="mb-3 text-xs text-slate-500">
        <span className="mr-1 rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600">Uso interno</span>
        Simulatore della ripartizione, non va alla Regione.{' '}
        {summary.isFinal
          ? 'Consuntivo: gli importi sono riportati sull’importo erogato (le percentuali si ricalcolano, gli importi fissi si riducono in proporzione). Le ore restano quelle svolte.'
          : 'Preventivo: ripartizione dell’importo approvato, da fare prima del corso. A consuntivo indica l’importo erogato e gli importi si adeguano.'}
      </p>
      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-500">Importo approvato</span>
          <input
            className={fieldInputClass}
            value={approvedText}
            placeholder={approvedFromReport != null ? `Dai verbali: ${euro(approvedFromReport)}` : 'Preventivo'}
            onChange={(e) => setApprovedText(e.target.value)}
            onBlur={() => {
              const v = parseEuroInput(approvedText)
              if (v !== storedApproved) onSaveApproved(v)
            }}
          />
          <span className="mt-1 block text-xs text-slate-400">Base del preventivo</span>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-500">Importo erogato</span>
          <input
            className={fieldInputClass}
            value={totalText}
            placeholder={recognized != null ? `Dai verbali: ${euro(recognized)}` : 'Es. 26.051,40'}
            onChange={(e) => setTotalText(e.target.value)}
            onBlur={() => {
              const v = parseEuroInput(totalText)
              if (v !== storedTotal) onSaveTotal(v)
            }}
          />
          <span className="mt-1 block text-xs text-slate-400">
            {storedTotal == null && recognized != null ? 'Si usa il riconosciuto dei verbali' : 'Base del consuntivo'}
          </span>
        </label>
        <Stat label="Assegnato" value={euro(summary.assigned)} />
        <Stat
          label={diff != null && diff < 0 ? 'Eccedenza' : 'Da recuperare'}
          value={diff == null ? '—' : euro(Math.abs(diff))}
          tone={diff == null || Math.abs(diff) < 0.01 ? 'ok' : 'warn'}
        />
        <Stat label="Pagato" value={euro(summary.paid)} />
        <Stat label="Residuo da pagare" value={euro(summary.residual)} />
      </div>
      {summary.charges.length > 0 && (
        <div className="mt-4 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Oneri compresi nelle righe (INPS, INAIL)" value={euro(summary.includedTotal)} />
          <Stat label="Oneri fuori dalle righe (IRAP…)" value={euro(summary.chargesTotal)} />
          <Stat
            label="Da assegnare dopo gli oneri"
            value={summary.margin == null ? '—' : euro(summary.margin)}
            tone={summary.margin != null && summary.margin < -0.005 ? 'warn' : undefined}
          />
        </div>
      )}

      <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">Parti da un modello</span>
            <select
              className={`${fieldInputClass} w-56`}
              value=""
              disabled={busy || !templates.length}
              onChange={(e) => e.target.value && onApplyTemplate(e.target.value)}
            >
              <option value="">{templates.length ? 'Scegli modello…' : 'Nessun modello salvato'}</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.lines.length} righe)
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">Salva come modello</span>
            <input
              className={`${fieldInputClass} w-56`}
              value={tplName}
              placeholder="Es. EIPASS 7 moduli"
              onChange={(e) => setTplName(e.target.value)}
            />
          </label>
          <label className="flex items-center gap-1.5 pb-2 text-xs text-slate-600">
            <input type="checkbox" checked={keepPeople} onChange={(e) => setKeepPeople(e.target.checked)} />
            con le persone
          </label>
          <SecondaryButton
            disabled={busy || !tplName.trim() || !summary.rows.length}
            onClick={() => onSaveTemplate(tplName, keepPeople)}
          >
            Salva modello
          </SecondaryButton>
        </div>
        <SecondaryButton onClick={onExport} disabled={!summary.rows.length}>
          Esporta Excel
        </SecondaryButton>
      </div>
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'ok' | 'warn' }) {
  const color = tone === 'warn' ? 'text-amber-700' : tone === 'ok' ? 'text-emerald-700' : 'text-slate-900'
  return (
    <div>
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={`mt-1 text-lg font-semibold ${color}`}>{value}</div>
    </div>
  )
}

function LineRow({
  row,
  people,
  suppliers,
  invoices,
  band,
  showBand,
  busy,
  paymentsOpen,
  onTogglePayments,
  onChange,
  onBand,
  onDelete,
  unlinked,
  onAddPayment,
  onLink,
}: {
  row: BudgetRow
  people: Person[]
  suppliers: Supplier[]
  invoices: PassiveInvoice[]
  band: PayBand | null
  showBand: boolean
  busy: boolean
  paymentsOpen: boolean
  onTogglePayments: () => void
  onChange: (patch: Partial<CourseBudgetLine>) => void
  onBand: (b: PayBand | null) => void
  onDelete: () => void
  unlinked: BudgetSummary['unlinked']
  onAddPayment: (p: { amount: number; paid_on: string; reference: string }) => void
  onLink: (paymentId: string, lineId: string | null) => void
}) {
  const { line, check } = row
  const [label, setLabel] = useState(line.label)
  const [payee, setPayee] = useState(line.payee)
  const [percent, setPercent] = useState(numText(line.percent))
  const [amount, setAmount] = useState(line.percent == null ? numText(line.amount) : '')
  const unit = figureUnit(line.figure)
  const [qty, setQty] = useState(numText(unit === 'day' ? line.days : line.hours))
  const isPerson = line.figure !== 'supplier' && line.figure !== 'cost'
  const checkColor =
    check.status === 'over'
      ? 'text-red-700'
      : check.status === 'ok'
        ? 'text-emerald-700'
        : check.status === 'missing_band' || check.status === 'missing_qty'
          ? 'text-amber-700'
          : 'text-slate-400'

  return (
    <>
      <tr className="border-b border-slate-100 align-top last:border-0">
        <td className="px-3 py-2">
          <select
            className={`${smallInput} w-28`}
            value={line.item_code}
            disabled={busy}
            onChange={(e) => onChange({ item_code: e.target.value })}
            title={costItemLabel(line.item_code)}
          >
            {COST_ITEMS.map((i) => (
              <option key={i.code} value={i.code}>
                {i.code} {i.label.slice(0, 40)}
              </option>
            ))}
          </select>
          <input
            className={`${smallInput} mt-1 w-44`}
            value={label}
            placeholder={costItemLabel(line.item_code).slice(0, 30)}
            onChange={(e) => setLabel(e.target.value)}
            onBlur={() => label !== line.label && onChange({ label })}
            title="Sottovoce (es. Assistenza FAD)"
          />
        </td>
        <td className="px-3 py-2">
          {isPerson ? (
            <>
              <select
                className={`${smallInput} w-48`}
                value={line.person_id ?? ''}
                disabled={busy}
                onChange={(e) => onChange({ person_id: e.target.value || null })}
              >
                <option value="">— persona —</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.last_name} {p.first_name}
                  </option>
                ))}
              </select>
              {!line.person_id && (
                <input
                  className={`${smallInput} mt-1 w-48`}
                  value={payee}
                  placeholder="o nome (se non in anagrafica)"
                  onChange={(e) => setPayee(e.target.value)}
                  onBlur={() => payee !== line.payee && onChange({ payee })}
                />
              )}
              {showBand && line.person_id && (
                <select
                  className={`${smallInput} mt-1 w-28`}
                  value={band ?? ''}
                  disabled={busy}
                  onChange={(e) => onBand((e.target.value || null) as PayBand | null)}
                  title="Fascia della persona (vale per tutti i corsi)"
                >
                  <option value="">Fascia?</option>
                  <option value="A">Fascia A</option>
                  <option value="B">Fascia B</option>
                  <option value="C">Fascia C</option>
                </select>
              )}
            </>
          ) : (
            <>
              {line.figure === 'supplier' && (
                <select
                  className={`${smallInput} mb-1 w-48`}
                  value={line.supplier_id ?? ''}
                  disabled={busy}
                  onChange={(e) => onChange({ supplier_id: e.target.value || null })}
                >
                  <option value="">— fornitore —</option>
                  {suppliers.map((sup) => (
                    <option key={sup.id} value={sup.id}>
                      {sup.name}
                      {sup.related_party ? ' (collegato)' : ''}
                    </option>
                  ))}
                </select>
              )}
              {!line.supplier_id && (
                <input
                  className={`${smallInput} w-48`}
                  value={payee}
                  placeholder={line.figure === 'supplier' ? 'o nome libero' : 'Costo (es. INAIL)'}
                  onChange={(e) => setPayee(e.target.value)}
                  onBlur={() => payee !== line.payee && onChange({ payee })}
                />
              )}
            </>
          )}
        </td>
        <td className="px-3 py-2">
          <select
            className={`${smallInput} w-40`}
            value={line.figure}
            disabled={busy}
            onChange={(e) => {
              const figure = e.target.value as BudgetFigure
              onChange(figure === 'supplier' || figure === 'cost' ? { figure, person_id: null } : { figure })
            }}
          >
            {FIGURES.map((f) => (
              <option key={f} value={f}>
                {FIGURE_LABELS[f]}
              </option>
            ))}
          </select>
          <select
            className={`${smallInput} mt-1 w-40`}
            value={line.contract_type ?? ''}
            disabled={busy}
            onChange={(e) => onChange({ contract_type: (e.target.value || null) as ContractType | null })}
            title="Tipo di rapporto, per stimare gli oneri"
          >
            <option value="">{isPerson ? 'Rapporto?' : 'Fattura (predefinito)'}</option>
            {(Object.keys(CONTRACT_LABELS) as ContractType[]).map((c) => (
              <option key={c} value={c}>
                {CONTRACT_LABELS[c]}
              </option>
            ))}
          </select>
        </td>
        <td className="px-3 py-2">
          <input
            className={`${smallInput} w-20`}
            value={percent}
            placeholder={row.percent != null && line.percent == null ? pct(row.percent) : '%'}
            onChange={(e) => setPercent(e.target.value)}
            onBlur={() => {
              const v = parseNum(percent)
              if (v !== line.percent) onChange(v == null ? { percent: null, amount: row.amount } : { percent: v, amount: null })
            }}
          />
        </td>
        <td className="px-3 py-2">
          <input
            className={`${smallInput} w-28`}
            value={amount}
            placeholder={line.percent != null ? euro(row.amount) : '€'}
            onChange={(e) => setAmount(e.target.value)}
            onBlur={() => {
              const v = parseEuroInput(amount)
              if (v != null && (line.percent != null || v !== line.amount)) onChange({ amount: v, percent: null })
            }}
          />
          <div className="mt-1 text-xs font-medium text-slate-700">{euro(row.amount)}</div>
          {Math.abs(row.gross - row.amount) >= 0.01 && (
            <div className="text-xs text-slate-500" title="Costo totale meno INPS e INAIL a carico dell'ente">
              lordo {euro(row.gross)}
            </div>
          )}
          {Math.abs(row.planned - row.amount) >= 0.01 && (
            <div className="text-xs text-slate-400">prev. {euro(row.planned)}</div>
          )}
        </td>
        <td className="px-3 py-2">
          {unit ? (
            <input
              className={`${smallInput} w-20`}
              value={qty}
              placeholder={unit === 'day' ? 'giorni' : 'ore'}
              onChange={(e) => setQty(e.target.value)}
              onBlur={() => {
                const v = parseNum(qty)
                const cur = unit === 'day' ? line.days : line.hours
                if (v !== cur) onChange(unit === 'day' ? { days: v } : { hours: v })
              }}
            />
          ) : (
            <span className="text-xs text-slate-300">—</span>
          )}
        </td>
        <td className={`max-w-[14rem] px-3 py-2 text-xs ${checkColor}`}>{check.message}</td>
        <td className="px-3 py-2 text-right whitespace-nowrap">{euro(row.paid)}</td>
        <td className={`px-3 py-2 text-right whitespace-nowrap ${row.residual < -0.005 ? 'text-red-700' : ''}`}>
          {euro(row.residual)}
        </td>
        <td className="px-3 py-2 whitespace-nowrap">
          <SecondaryButton size="sm" onClick={onTogglePayments}>
            Pagamenti{row.payments.length ? ` (${row.payments.length})` : ''}
          </SecondaryButton>{' '}
          <DangerButton size="sm" onClick={onDelete} disabled={busy}>
            ✕
          </DangerButton>
        </td>
      </tr>
      {paymentsOpen && (
        <tr className="border-b border-slate-100 bg-slate-50">
          <td colSpan={10} className="px-3 py-3">
            {!isPerson && (
              <InvoiceLink
                line={line}
                supplier={suppliers.find((x) => x.id === line.supplier_id) ?? null}
                invoices={invoices}
                busy={busy}
                onChange={(invoice_id) => onChange({ invoice_id })}
              />
            )}
            <LinePayments row={row} unlinked={unlinked} busy={busy} onAdd={onAddPayment} onLink={onLink} />
          </td>
        </tr>
      )}
    </>
  )
}

function LinePayments({
  row,
  unlinked,
  busy,
  onAdd,
  onLink,
}: {
  row: BudgetRow
  unlinked: BudgetSummary['unlinked']
  busy: boolean
  onAdd: (p: { amount: number; paid_on: string; reference: string }) => void
  onLink: (paymentId: string, lineId: string | null) => void
}) {
  const [amount, setAmount] = useState(row.residual > 0 ? numText(row.residual) : '')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [reference, setReference] = useState('')
  const value = parseEuroInput(amount)
  return (
    <div className="space-y-3 text-sm">
      {row.payments.length ? (
        <ul className="space-y-1">
          {row.payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 text-slate-700">
              {fmtDate(p.paid_on)} · {euro(p.amount)} {p.reference && `· ${p.reference}`}
              <button
                type="button"
                className="text-xs text-slate-500 hover:text-red-600 hover:underline"
                disabled={busy}
                onClick={() => onLink(p.id, null)}
              >
                scollega
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-slate-500">Nessun pagamento collegato.</p>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <input className={`${smallInput} w-28`} value={amount} placeholder="Importo" onChange={(e) => setAmount(e.target.value)} />
        <input className={`${smallInput} w-36`} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <input
          className={`${smallInput} w-56`}
          value={reference}
          placeholder="Titolo di pagamento (bonifico, CRO…)"
          onChange={(e) => setReference(e.target.value)}
        />
        <PrimaryButton
          className="!h-8"
          disabled={busy || !value || value <= 0 || !date}
          onClick={() => value && onAdd({ amount: value, paid_on: date, reference })}
        >
          Registra pagamento
        </PrimaryButton>
        {unlinked.length > 0 && (
          <select
            className={`${smallInput} w-auto`}
            value=""
            disabled={busy}
            onChange={(e) => e.target.value && onLink(e.target.value, row.line.id)}
          >
            <option value="">Collega un pagamento già registrato…</option>
            {unlinked.map((p) => (
              <option key={p.id} value={p.id}>
                {fmtDate(p.paid_on)} · {euro(p.amount)} {p.reference && `· ${p.reference}`}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  )
}

function SharesCard({
  summary,
  data,
  people,
  nameOf,
  busy,
  onSave,
  onDelete,
}: {
  summary: BudgetSummary
  data: CourseBudgetData
  people: Person[]
  nameOf: (id: string) => string
  busy: boolean
  onSave: (personId: string, percent: number) => void
  onDelete: (personId: string) => void
}) {
  const [personId, setPersonId] = useState('')
  const [percent, setPercent] = useState('')
  const withShare = summary.people.filter((p) => p.targetPercent != null)
  const others = summary.people.filter((p) => p.targetPercent == null && p.assigned > 0)
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:p-5">
      <h4 className="font-semibold text-slate-800">Quote delle persone</h4>
      <p className="mt-1 text-xs text-slate-500">
        Quota obiettivo (es. quota socio) in percentuale dell’importo erogato: deve risultare dalla somma dei suoi
        incarichi. Se un incarico arriva al massimale, la parte che manca va su un altro incarico davvero svolto, con
        lettera e ore: il gestionale mostra quanto manca e quanto spazio c’è, non crea incarichi da solo.
      </p>
      {withShare.length > 0 && (
        <table className="mt-3 w-full min-w-[40rem] text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
              <th className="py-2 pr-3">Persona</th>
              <th className="py-2 pr-3">Quota</th>
              <th className="py-2 pr-3 text-right">Obiettivo</th>
              <th className="py-2 pr-3 text-right">Assegnato</th>
              <th className="py-2 pr-3">Situazione</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {withShare.map((p) => (
              <tr key={p.personId} className="border-b border-slate-100 last:border-0">
                <td className="py-2 pr-3 font-medium text-slate-800">{nameOf(p.personId)}</td>
                <td className="py-2 pr-3">{pct(p.targetPercent)}</td>
                <td className="py-2 pr-3 text-right">{p.target == null ? '—' : euro(p.target)}</td>
                <td className="py-2 pr-3 text-right">{euro(p.assigned)}</td>
                <td
                  className={`py-2 pr-3 text-xs ${p.gap != null && Math.abs(p.gap) < 0.01 ? 'text-emerald-700' : 'text-amber-800'}`}
                >
                  {p.advice}
                  {p.lines.length > 0 && (
                    <div className="mt-0.5 text-slate-500">
                      {p.lines
                        .map(
                          (l) =>
                            `${l.itemCode} ${FIGURE_LABELS[l.figure]} ${euro(l.amount)}${l.room != null ? ` (spazio ${euro(Math.max(0, l.room))})` : ''}`,
                        )
                        .join(' · ')}
                    </div>
                  )}
                </td>
                <td className="py-2 text-right">
                  <DangerButton size="sm" disabled={busy} onClick={() => onDelete(p.personId)}>
                    ✕
                  </DangerButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {others.length > 0 && (
        <p className="mt-3 text-xs text-slate-500">
          Senza quota: {others.map((p) => `${nameOf(p.personId)} ${euro(p.assigned)}`).join(' · ')}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <select className={`${smallInput} w-56`} value={personId} onChange={(e) => setPersonId(e.target.value)}>
          <option value="">Persona…</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.last_name} {p.first_name}
              {data.shares.some((s) => s.person_id === p.id) ? ' (ha già una quota)' : ''}
            </option>
          ))}
        </select>
        <input className={`${smallInput} w-24`} value={percent} placeholder="%" onChange={(e) => setPercent(e.target.value)} />
        <SecondaryButton
          disabled={busy || !personId || parseNum(percent) == null}
          onClick={() => {
            const v = parseNum(percent)
            if (personId && v != null) {
              onSave(personId, v)
              setPercent('')
            }
          }}
        >
          Imposta quota
        </SecondaryButton>
      </div>
    </div>
  )
}

function CapsCard({
  caps,
  program,
  busy,
  onUpdate,
  onAdd,
  onDelete,
}: {
  caps: RateCap[]
  program: string
  busy: boolean
  onUpdate: (id: string, value: number) => void
  onAdd: (cap: Omit<RateCap, 'id'>) => void
  onDelete: (id: string) => void
}) {
  const shown = caps.filter((c) => c.program === '' || (program && c.program === program))
  const [figure, setFigure] = useState<RateCap['figure']>('teacher')
  const [band, setBand] = useState<RateCap['band']>('')
  const [unit, setUnit] = useState<RateCap['unit']>('hour')
  const [max, setMax] = useState('')
  return (
    <details className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:p-5">
      <summary className="cursor-pointer font-semibold text-slate-800">Massimali per figura</summary>
      <p className="mt-2 text-xs text-slate-500">
        Valori della Circolare del Ministero del Lavoro n. 2/2009 (lordi IRPEF, al netto di IVA e contributi a carico
        dell’ente). Si possono cambiare, o aggiungere quelli di un avviso: prevalgono su quelli generali.
      </p>
      <table className="mt-3 w-full min-w-[36rem] text-sm">
        <thead>
          <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
            <th className="py-2 pr-3">Figura</th>
            <th className="py-2 pr-3">Fascia</th>
            <th className="py-2 pr-3">Massimale</th>
            <th className="py-2 pr-3">Vale per</th>
            <th className="py-2" />
          </tr>
        </thead>
        <tbody>
          {shown.map((c) => (
            <CapRow key={`${c.id}${c.max_amount}`} cap={c} busy={busy} onUpdate={onUpdate} onDelete={onDelete} />
          ))}
        </tbody>
      </table>
      {program ? (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <span className="pb-1 text-xs text-slate-500">Aggiungi per l’avviso «{program}»:</span>
          <select className={`${smallInput} w-44`} value={figure} onChange={(e) => setFigure(e.target.value as RateCap['figure'])}>
            {(Object.keys(CAP_FIGURE_LABELS) as RateCap['figure'][]).map((f) => (
              <option key={f} value={f}>
                {CAP_FIGURE_LABELS[f]}
              </option>
            ))}
          </select>
          <select className={`${smallInput} w-24`} value={band} onChange={(e) => setBand(e.target.value as RateCap['band'])}>
            <option value="">Tutte</option>
            <option value="A">A</option>
            <option value="B">B</option>
            <option value="C">C</option>
          </select>
          <select className={`${smallInput} w-28`} value={unit} onChange={(e) => setUnit(e.target.value as RateCap['unit'])}>
            {(Object.keys(UNIT_LABELS) as RateCap['unit'][]).map((u) => (
              <option key={u} value={u}>
                {UNIT_LABELS[u]}
              </option>
            ))}
          </select>
          <input className={`${smallInput} w-24`} value={max} placeholder="€" onChange={(e) => setMax(e.target.value)} />
          <SecondaryButton
            size="sm"
            disabled={busy || parseEuroInput(max) == null}
            onClick={() => {
              const v = parseEuroInput(max)
              if (v == null) return
              onAdd({ program, figure, band, unit, max_amount: v, max_days_month: null, source: 'Avviso' })
              setMax('')
            }}
          >
            Aggiungi
          </SecondaryButton>
        </div>
      ) : (
        <p className="mt-3 text-xs text-slate-400">
          Per aggiungere massimali di un avviso, compila «Avviso/programma» nei dati del corso.
        </p>
      )}
    </details>
  )
}

function CapRow({
  cap,
  busy,
  onUpdate,
  onDelete,
}: {
  cap: RateCap
  busy: boolean
  onUpdate: (id: string, value: number) => void
  onDelete: (id: string) => void
}) {
  const [value, setValue] = useState(numText(cap.max_amount))
  return (
    <tr className="border-b border-slate-100 last:border-0">
      <td className="py-2 pr-3">{CAP_FIGURE_LABELS[cap.figure]}</td>
      <td className="py-2 pr-3">{cap.band || '—'}</td>
      <td className="py-2 pr-3">
        <input
          className={`${smallInput} inline-block w-24`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => {
            const v = parseEuroInput(value)
            if (v != null && v !== cap.max_amount) onUpdate(cap.id, v)
          }}
        />{' '}
        <span className="text-xs text-slate-500">
          {UNIT_LABELS[cap.unit]}
          {cap.max_days_month ? `, max ${cap.max_days_month} gg/mese` : ''}
        </span>
      </td>
      <td className="py-2 pr-3 text-xs text-slate-500">{cap.program || 'Tutti i corsi'}</td>
      <td className="py-2 text-right">
        {cap.program && (
          <DangerButton size="sm" disabled={busy} onClick={() => onDelete(cap.id)}>
            ✕
          </DangerButton>
        )}
      </td>
    </tr>
  )
}

function InvoiceLink({
  line,
  supplier,
  invoices,
  busy,
  onChange,
}: {
  line: CourseBudgetLine
  supplier: Supplier | null
  invoices: PassiveInvoice[]
  busy: boolean
  onChange: (invoiceId: string | null) => void
}) {
  const linked = invoices.find((i) => i.id === line.invoice_id) ?? null
  const vat = supplier?.vat_number.replace(/\D/g, '') ?? ''
  const options = vat ? invoices.filter((i) => i.counterpart_vat.replace(/\D/g, '').endsWith(vat)) : invoices
  const label = (i: PassiveInvoice) =>
    `${i.number} del ${fmtDate(i.invoice_date)} · ${i.counterpart_name} · ${i.total == null ? '' : euro(i.total)}`
  return (
    <div className="mb-3 text-sm">
      <span className="mr-2 text-xs font-medium text-slate-500">Fattura del fornitore:</span>
      {linked ? (
        <span className="text-slate-700">
          {label(linked)} {linked.paid_at ? `· pagata il ${fmtDate(linked.paid_at)}` : '· da pagare'}{' '}
          <button
            type="button"
            className="text-xs text-slate-500 hover:text-red-600 hover:underline"
            disabled={busy}
            onClick={() => onChange(null)}
          >
            scollega
          </button>
        </span>
      ) : (
        <select
          className={`${smallInput} inline-block w-auto max-w-md`}
          value=""
          disabled={busy || !options.length}
          onChange={(e) => e.target.value && onChange(e.target.value)}
        >
          <option value="">
            {options.length
              ? vat
                ? 'Collega una fattura ricevuta da questo fornitore…'
                : 'Collega una fattura ricevuta…'
              : 'Nessuna fattura ricevuta trovata'}
          </option>
          {options.map((i) => (
            <option key={i.id} value={i.id}>
              {label(i)}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}

function ChargesCard({
  summary,
  busy,
  onUpdate,
}: {
  summary: BudgetSummary
  busy: boolean
  onUpdate: (id: string, patch: Partial<Pick<BudgetCharge, 'rate' | 'active' | 'to_confirm'>>) => void
}) {
  if (!summary.charges.length) return null
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:p-5">
      <h4 className="font-semibold text-slate-800">Oneri stimati a carico di Cambia-Menti</h4>
      <p className="mt-1 text-xs text-slate-500">
        Gli importi delle righe sono costo totale per l’ente: per i co.co.co. INPS e INAIL sono già dentro la riga (si
        vede il lordo al collaboratore), mentre IRAP e gli altri oneri vanno coperti dentro il 100%. Le aliquote valgono
        per tutti i corsi; quelle «da confermare» vanno verificate col commercialista o il consulente del lavoro.
      </p>
      <table className="mt-3 w-full min-w-[40rem] text-sm">
        <thead>
          <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
            <th className="py-2 pr-3">Onere</th>
            <th className="py-2 pr-3">Aliquota</th>
            <th className="py-2 pr-3">Su</th>
            <th className="py-2 pr-3 text-right">Base</th>
            <th className="py-2 pr-3 text-right">Importo</th>
          </tr>
        </thead>
        <tbody>
          {summary.charges.map((c) => (
            <ChargeLine key={`${c.charge.id}${c.charge.rate}${c.charge.to_confirm}`} row={c} busy={busy} onUpdate={onUpdate} />
          ))}
          <tr>
            <td className="py-2 pr-3 font-semibold text-slate-800" colSpan={4}>
              Totale oneri stimati (di cui compresi nelle righe {euro(summary.includedTotal)})
            </td>
            <td className="py-2 pr-3 text-right font-semibold">{euro(summary.chargesTotal + summary.includedTotal)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

function ChargeLine({
  row,
  busy,
  onUpdate,
}: {
  row: ChargeRow
  busy: boolean
  onUpdate: (id: string, patch: Partial<Pick<BudgetCharge, 'rate' | 'active' | 'to_confirm'>>) => void
}) {
  const { charge } = row
  const [rate, setRate] = useState(numText(charge.rate))
  return (
    <tr className="border-b border-slate-100 align-top">
      <td className="py-2 pr-3">
        <div className="font-medium text-slate-800">
          {charge.label}{' '}
          {charge.to_confirm ? (
            <button
              type="button"
              className="rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
              title="Segna come confermata"
              disabled={busy}
              onClick={() => onUpdate(charge.id, { to_confirm: false })}
            >
              da confermare
            </button>
          ) : (
            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-700">confermata</span>
          )}
        </div>
        {charge.source && <div className="mt-0.5 text-xs text-slate-500">{charge.source}</div>}
      </td>
      <td className="py-2 pr-3">
        <input
          className={`${smallInput} w-20`}
          value={rate}
          onChange={(e) => setRate(e.target.value)}
          onBlur={() => {
            const v = parseNum(rate)
            if (v != null && v !== charge.rate) onUpdate(charge.id, { rate: v })
          }}
        />{' '}
        %
      </td>
      <td className="py-2 pr-3 text-xs text-slate-500">
        {CHARGE_BASE_LABELS[charge.base]}
        {row.included && <div className="text-emerald-700">compreso nelle righe</div>}
      </td>
      <td className="py-2 pr-3 text-right">{euro(row.base)}</td>
      <td className="py-2 pr-3 text-right">{euro(row.amount)}</td>
    </tr>
  )
}

const EMPTY_SUPPLIER: SupplierInput = { name: '', vat_number: '', tax_code: '', email: '', related_party: false, notes: '' }

function SuppliersCard({
  suppliers,
  busy,
  onCreate,
  onUpdate,
  onDelete,
}: {
  suppliers: Supplier[]
  busy: boolean
  onCreate: (input: SupplierInput) => void
  onUpdate: (id: string, patch: Partial<SupplierInput>) => void
  onDelete: (id: string) => void
}) {
  const [draft, setDraft] = useState<SupplierInput>(EMPTY_SUPPLIER)
  return (
    <details className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:p-5">
      <summary className="cursor-pointer font-semibold text-slate-800">Fornitori ({suppliers.length})</summary>
      <p className="mt-2 text-xs text-slate-500">
        Società che fatturano servizi o noleggi sul corso (es. noleggio PC in B.2.8). Segna «collegato» se è di soci,
        amministratori o loro familiari: il piano lo ricorda sulla riga. La fattura ricevuta si collega dalla riga, in
        «Pagamenti».
      </p>
      {suppliers.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100">
          {suppliers.map((sup) => (
            <li key={sup.id} className="flex flex-wrap items-center gap-3 py-2">
              <span className="font-medium text-slate-800">{sup.name}</span>
              {sup.vat_number && <span className="text-xs text-slate-500">P.IVA {sup.vat_number}</span>}
              <label className="flex items-center gap-1 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={sup.related_party}
                  disabled={busy}
                  onChange={(e) => onUpdate(sup.id, { related_party: e.target.checked })}
                />
                collegato
              </label>
              <DangerButton size="sm" disabled={busy} onClick={() => onDelete(sup.id)}>
                ✕
              </DangerButton>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <input
          className={`${smallInput} w-56`}
          value={draft.name}
          placeholder="Ragione sociale"
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
        <input
          className={`${smallInput} w-36`}
          value={draft.vat_number}
          placeholder="Partita IVA"
          onChange={(e) => setDraft({ ...draft, vat_number: e.target.value })}
        />
        <label className="flex items-center gap-1 pb-1 text-xs text-slate-600">
          <input
            type="checkbox"
            checked={draft.related_party}
            onChange={(e) => setDraft({ ...draft, related_party: e.target.checked })}
          />
          collegato
        </label>
        <SecondaryButton
          size="sm"
          disabled={busy || !draft.name.trim()}
          onClick={() => {
            onCreate({ ...draft, name: draft.name.trim(), vat_number: draft.vat_number.trim() })
            setDraft(EMPTY_SUPPLIER)
          }}
        >
          Aggiungi fornitore
        </SecondaryButton>
      </div>
    </details>
  )
}
