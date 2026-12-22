import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { KpiCards } from '../components/KpiCards'
import { DangerButton, SecondaryButton } from '../components/Buttons'
import { fieldInputClass } from '../components/Field'
import { BankBalanceForm, ExpenseForm } from '../components/InternalBalanceForms'
import { fmtDate } from '../lib/format'
import { euro } from '../lib/paymentsSummary'
import { calendarDateIso } from '../lib/studentDocumentStatus'
import {
  computeInternalBalance,
  EXPENSE_CATEGORY_LABELS,
  RECURRENCE_LABELS,
  type BalanceItem,
  type CompanyExpense,
  type InternalBalance,
} from '../lib/internalBalance'
import {
  deleteBankBalance,
  deleteExpense,
  loadInternalBalance,
  type InternalBalanceData,
} from '../services/internalBalance'

function Section({ title, hint, action, children }: { title: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-800">{title}</h2>
          {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function Row({ label, value, strong, minus }: { label: string; value: number; strong?: boolean; minus?: boolean }) {
  return (
    <div
      className={
        'flex items-baseline justify-between gap-3 py-1.5 text-sm ' +
        (strong ? 'border-t border-slate-300 font-semibold text-slate-900' : 'text-slate-700')
      }
    >
      <span>{label}</span>
      <span className={`whitespace-nowrap tabular-nums ${value < 0 ? 'text-red-700' : ''}`}>
        {minus && value > 0 ? '− ' : ''}
        {euro(value)}
      </span>
    </div>
  )
}

/** Totale che si apre per vedere da quali voci è fatto. */
function Details({ label, items, minus }: { label: string; items: BalanceItem[]; minus?: boolean }) {
  const total = items.reduce((n, x) => n + x.amount, 0)
  if (!items.length) return <Row label={label} value={0} />
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-baseline justify-between gap-3 py-1.5 text-sm text-slate-700 hover:text-indigo-700">
        <span>
          <span aria-hidden className="mr-1 inline-block text-slate-400 transition group-open:rotate-90">
            ›
          </span>
          {label} <span className="text-xs text-slate-400">({items.length})</span>
        </span>
        <span className="whitespace-nowrap tabular-nums">
          {minus ? '− ' : ''}
          {euro(total)}
        </span>
      </summary>
      <ul className="mb-2 space-y-1 border-l-2 border-slate-100 pl-3 text-xs text-slate-600">
        {items.map((x) => (
          <li key={x.key} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0">
              {x.to ? (
                <Link to={x.to} className="text-indigo-600 hover:underline">
                  {x.label}
                </Link>
              ) : (
                x.label
              )}
              {x.detail && <span className="text-slate-400"> · {x.detail}</span>}
            </span>
            <span className="whitespace-nowrap tabular-nums">{euro(x.amount)}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}

function ResultColumns({ b }: { b: InternalBalance }) {
  const box = 'rounded-xl border border-slate-100 bg-slate-50 p-3'
  const title = 'mb-1 text-sm font-semibold text-slate-800'
  const sub = 'mb-2 text-xs text-slate-500'
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div className={box}>
        <h3 className={title}>Certo</h3>
        <p className={sub}>Fatture, compensi e spese già registrati</p>
        <Row label="Corsi regionali fatturati" value={b.certain.courseRevenue} />
        <Row label="Altre vendite (EIPASS privati)" value={b.certain.otherRevenue} />
        <Row label="Fatture ricevute, IVA compresa" value={b.certain.invoices} minus />
        <Row label="Compensi registrati" value={b.certain.staff} minus />
        <Row label="Spese generali" value={b.certain.expenses} minus />
        <Row label="Resta" value={b.certain.result} strong />
      </div>
      <div className={box}>
        <h3 className={title}>Impegnato</h3>
        <p className={sub}>Quello che è già promesso e va ancora pagato</p>
        <Details label="Contratti co.co.co. ancora da pagare" items={b.committed.contracts} minus />
        <Details label="Altri incarichi e voci dei corsi" items={b.committed.courseCosts} minus />
        <Details label="Spese generali fino a fine anno" items={b.committed.expenses} minus />
        <Row label="Resta dopo gli impegni" value={b.afterCommitted} strong />
      </div>
      <div className={box}>
        <h3 className={title}>Stimato</h3>
        <p className={sub}>Importi calcolati, da confermare</p>
        <Details label="Corsi ancora da fatturare" items={b.estimated.revenue} />
        <Details label="Oneri e quota FormAres" items={b.estimated.charges} minus />
        <Row label="Resta da assegnare" value={b.afterEstimated} strong />
      </div>
    </div>
  )
}

/** Bilancio interno della società: solo amministratori, non è un documento contabile. */
export function InternalBalancePage() {
  const [data, setData] = useState<InternalBalanceData | null>(null)
  const [error, setError] = useState('')
  const [year, setYear] = useState<number | null>(null)
  const [expense, setExpense] = useState<CompanyExpense | 'new' | null>(null)
  const [bankOpen, setBankOpen] = useState(false)
  const [allWarnings, setAllWarnings] = useState(false)

  const load = useCallback(() => {
    loadInternalBalance()
      .then((next) => {
        setData(next)
        setError('')
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Errore caricamento bilancio'))
  }, [])

  useEffect(load, [load])

  const balance = useMemo(
    () => (data ? computeInternalBalance(data.input, year, calendarDateIso()) : null),
    [data, year],
  )

  async function remove(message: string, action: () => Promise<void>) {
    if (!window.confirm(message)) return
    try {
      await action()
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Eliminazione non riuscita')
    }
  }

  if (!data || !balance) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-slate-800">Bilancio interno</h1>
        <p className={`mt-3 text-sm ${error ? 'text-red-600' : 'text-slate-500'}`}>{error || 'Caricamento…'}</p>
      </div>
    )
  }

  const { expenses, bankBalances } = data.input
  const { cash } = balance
  const shownWarnings = allWarnings ? balance.warnings : balance.warnings.slice(0, 6)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Bilancio interno</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Stima a uso interno, visibile solo agli amministratori. Non sostituisce il bilancio del commercialista.
          </p>
        </div>
        <label className="w-44">
          <span className="mb-1 block text-xs font-medium text-slate-600">Periodo</span>
          <select
            className={fieldInputClass}
            value={year ?? ''}
            onChange={(e) => setYear(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Tutti gli anni</option>
            {balance.years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {!data.enabled && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Per inserire spese generali e saldi in banca va applicata la migrazione 0048.
        </p>
      )}

      <KpiCards
        className=""
        compact
        items={[
          { key: 'rev', label: 'Ricavi certi', value: euro(balance.certain.revenue), hint: 'Senza le indennità degli allievi' },
          { key: 'cost', label: 'Costi certi', value: euro(balance.certain.costs), hint: 'Fatture, compensi e spese' },
          {
            key: 'after',
            label: 'Resta dopo gli impegni',
            value: euro(balance.afterCommitted),
            hint: `Ancora da pagare ${euro(balance.committed.costs)}`,
            tone: balance.afterCommitted < 0 ? 'warn' : 'default',
          },
          {
            key: 'est',
            label: 'Resta da assegnare',
            value: euro(balance.afterEstimated),
            hint: 'Stima, non è utile',
            tone: 'warn',
          },
        ]}
      />

      <Section
        title="Risultato"
        hint="Il certo segue la data dei documenti. Impegnato e stimato stanno nell’anno in corso. Apri le voci per vedere da cosa sono fatte."
      >
        <ResultColumns b={balance} />
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          «Resta da assegnare» non è un utile: i corsi regionali devono chiudere in pareggio, quindi questa cifra copre
          i compensi e le spese che mancano ancora nel gestionale.
        </p>
        {balance.allowances > 0 && (
          <p className="mt-2 text-xs text-slate-500">
            Indennità degli allievi fatturate: {euro(balance.allowances)}. Sono partite di giro e non entrano nel
            risultato.
          </p>
        )}
      </Section>

      <Section
        title="Cassa di oggi"
        hint="Non cambia con il periodo scelto"
        action={
          data.enabled && (
            <SecondaryButton size="sm" onClick={() => setBankOpen(true)}>
              Inserisci saldo in banca
            </SecondaryButton>
          )
        }
      >
        <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-2">
          <div>
            {cash.bank == null ? (
              <p className="py-1.5 text-sm text-amber-800">Saldo in banca non inserito</p>
            ) : (
              cash.accounts.map((a) => (
                <Row key={a.id} label={`${a.account} al ${fmtDate(a.balance_date)}`} value={a.amount} />
              ))
            )}
            <Details label="Da incassare" items={cash.receivable} />
            <Row label="Contratti e incarichi da pagare" value={cash.toPay} minus />
            <Row
              label={cash.bank == null ? 'Saldo previsto, banca esclusa' : 'Saldo previsto'}
              value={(cash.bank ?? 0) + cash.receivableTotal - cash.toPay}
              strong
            />
          </div>
          <div className="mt-3 space-y-2 text-xs text-slate-500 lg:mt-1">
            <p>
              Indennità da incassare e girare agli allievi: {euro(cash.allowancesToReceive)}, fuori dal conto.
            </p>
            <p>
              Gli incassi arrivano dalle fatture segnate pagate su Aruba e da{' '}
              <Link to="/pagamenti" className="text-indigo-600 hover:underline">
                Pagamenti
              </Link>
              . Aruba non dice se le fatture ricevute sono state pagate: quelle ancora aperte non sono tolte qui.
            </p>
          </div>
        </div>
        {bankBalances.length > 0 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-xs text-indigo-600">Saldi inseriti ({bankBalances.length})</summary>
            <ul className="mt-2 divide-y divide-slate-100">
              {bankBalances.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-3 py-1.5">
                  <span className="min-w-0 flex-1 text-slate-600">
                    {b.account} · {fmtDate(b.balance_date)}
                  </span>
                  <span className="tabular-nums">{euro(b.amount)}</span>
                  <DangerButton
                    onClick={() =>
                      remove(`Eliminare il saldo ${b.account} del ${fmtDate(b.balance_date)}?`, () => deleteBankBalance(b.id))
                    }
                  >
                    Elimina
                  </DangerButton>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Section>

      <Section
        title="Corso per corso"
        hint="Il margine si calcola solo con il piano finanziario compilato. Senza piano si vedono i soli costi noti. Tutti gli anni."
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="py-1 pr-3 font-medium">Corso</th>
                <th className="py-1 pr-3 text-right font-medium">Importo</th>
                <th className="py-1 pr-3 text-right font-medium">Costi</th>
                <th className="py-1 pr-3 text-right font-medium">Oneri stimati</th>
                <th className="py-1 text-right font-medium">Resta</th>
              </tr>
            </thead>
            <tbody>
              {balance.courses.map((c) => (
                <tr key={c.course.id} className="border-t border-slate-200">
                  <td className="py-1.5 pr-3">
                    <Link to={`/corsi/${c.course.id}`} className="font-medium text-indigo-700 hover:underline">
                      {c.label}
                    </Link>
                  </td>
                  <td className="whitespace-nowrap py-1.5 pr-3 text-right tabular-nums">
                    {c.revenue == null ? <span className="text-xs text-amber-700">manca</span> : euro(c.revenue)}
                    {c.revenue != null && !c.invoiced && <div className="text-xs text-slate-400">da fatturare</div>}
                  </td>
                  <td className="whitespace-nowrap py-1.5 pr-3 text-right tabular-nums">
                    {euro(c.costs)}
                    {!c.hasPlan && <div className="text-xs text-slate-400">solo quelli noti</div>}
                  </td>
                  <td className="whitespace-nowrap py-1.5 pr-3 text-right tabular-nums">
                    {c.hasPlan ? euro(c.charges) : '—'}
                  </td>
                  <td
                    className={
                      'whitespace-nowrap py-1.5 text-right font-semibold tabular-nums ' +
                      (c.margin != null && c.margin < 0 ? 'text-red-700' : 'text-slate-800')
                    }
                  >
                    {c.margin == null ? (
                      <span className="text-xs font-normal text-amber-700">
                        {c.hasPlan ? 'manca l’importo' : 'manca il piano'}
                      </span>
                    ) : (
                      euro(c.margin)
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        title="Spese generali"
        hint="Solo ciò che non arriva come fattura su Aruba: affitto, F24, banca, assicurazioni…"
        action={
          data.enabled && (
            <SecondaryButton size="sm" onClick={() => setExpense('new')}>
              Aggiungi spesa
            </SecondaryButton>
          )
        }
      >
        {expenses.length === 0 ? (
          <p className="text-sm text-slate-500">Nessuna spesa inserita.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {expenses.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="min-w-0 flex-1">
                  <span className="font-medium text-slate-800">{e.description}</span>
                  <span className="block text-xs text-slate-500">
                    {EXPENSE_CATEGORY_LABELS[e.category]} · {RECURRENCE_LABELS[e.recurrence].toLowerCase()}
                    {e.recurrence === 'once' ? ', ' : ' dal '}
                    {fmtDate(e.expense_date)}
                    {e.end_date ? ` al ${fmtDate(e.end_date)}` : ''}
                    {e.notes ? ` · ${e.notes}` : ''}
                  </span>
                </span>
                <span className="font-medium tabular-nums">{euro(e.amount)}</span>
                <SecondaryButton size="sm" onClick={() => setExpense(e)}>
                  Modifica
                </SecondaryButton>
                <DangerButton onClick={() => remove(`Eliminare la spesa «${e.description}»?`, () => deleteExpense(e.id))}>
                  Elimina
                </DangerButton>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {balance.warnings.length > 0 && (
        <Section title={`Cosa manca (${balance.warnings.length})`} hint="Più dati ci sono, più la stima è vicina alla realtà">
          <ul className="space-y-1.5 text-sm text-slate-700">
            {shownWarnings.map((w) => (
              <li key={w.key} className="flex gap-2">
                <span aria-hidden className="text-amber-600">
                  •
                </span>
                <span>
                  {w.text}{' '}
                  {w.to && (
                    <Link to={w.to} className="text-indigo-600 hover:underline">
                      Apri
                    </Link>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {balance.warnings.length > 6 && (
            <button
              type="button"
              className="mt-2 text-sm text-indigo-600 hover:underline"
              onClick={() => setAllWarnings((v) => !v)}
            >
              {allWarnings ? 'Mostra meno' : `Mostra tutti (${balance.warnings.length})`}
            </button>
          )}
        </Section>
      )}

      {expense && (
        <ExpenseForm
          expense={expense === 'new' ? null : expense}
          onClose={() => setExpense(null)}
          onSaved={() => {
            setExpense(null)
            load()
          }}
        />
      )}
      {bankOpen && (
        <BankBalanceForm
          accounts={[...new Set(bankBalances.map((b) => b.account))]}
          onClose={() => setBankOpen(false)}
          onSaved={() => {
            setBankOpen(false)
            load()
          }}
        />
      )}
    </div>
  )
}
