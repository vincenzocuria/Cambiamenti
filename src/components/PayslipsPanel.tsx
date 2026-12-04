import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { DangerButton, SecondaryButton } from './Buttons'
import { SelectField } from './Field'
import { PaymentForm, type PaymentFormTarget } from './PaymentForm'
import { euro } from '../lib/paymentsSummary'
import { fmtDate } from '../lib/format'
import { supabase } from '../lib/supabase'
import {
  deleteCoursePayment,
  formatPeriod,
  listPersonPayments,
  openPayslip,
  type PersonPayment,
} from '../services/payments'
import type { CourseStaffRole, Person } from '../types/db'

type Assignment = {
  course_id: string
  role: CourseStaffRole
  label: string
}

const n = (v: number | string | null | undefined) => (v == null ? null : Number(v))

function courseLabel(c: PersonPayment['course']): string {
  if (!c) return 'Corso'
  return [c.name, c.code ? `ID ${c.code}` : '', c.edition ?? ''].filter(Boolean).join(' · ')
}

/** Cedolini e compensi erogati alla persona, con il collegamento ai corsi. */
export function PayslipsPanel({ person, onDocumentsChanged }: { person: Person; onDocumentsChanged?: () => void }) {
  const [rows, setRows] = useState<PersonPayment[]>([])
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [pick, setPick] = useState('')
  const [target, setTarget] = useState<PaymentFormTarget | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    listPersonPayments(person.id)
      .then(setRows)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
    supabase
      .from('course_staff')
      .select('course_id, role, courses(name, edition, code)')
      .eq('person_id', person.id)
      .then(({ data }) => {
        type Row = {
          course_id: string
          role: CourseStaffRole
          courses: { name: string; edition: string | null; code: string | null } | { name: string; edition: string | null; code: string | null }[] | null
        }
        setAssignments(
          ((data ?? []) as Row[])
            .map((r) => {
              const c = Array.isArray(r.courses) ? r.courses[0] : r.courses
              return { course_id: r.course_id, role: r.role, label: courseLabel(c ? { id: r.course_id, ...c } : null) }
            })
            .sort((a, b) => a.label.localeCompare(b.label)),
        )
      })
  }, [person.id])

  useEffect(load, [load])

  function openForm() {
    const a = assignments.find((x) => `${x.course_id}|${x.role}` === pick)
    if (!a) return
    setTarget({
      courseId: a.course_id,
      courseLabel: a.label,
      direction: 'out',
      personId: person.id,
      personName: `${person.last_name} ${person.first_name}`,
      role: a.role,
      suggested: 0,
    })
  }

  async function remove(p: PersonPayment) {
    if (!confirm('Eliminare questo compenso? Il file del cedolino resta tra i documenti.')) return
    try {
      await deleteCoursePayment(p.id)
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const totGross = rows.reduce((s, r) => s + Number(r.amount), 0)
  const totNet = rows.reduce((s, r) => s + (n(r.net_amount) ?? 0), 0)

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-700">Cedolini e compensi ({rows.length})</h3>
        {assignments.length > 0 && (
          <div className="flex flex-wrap items-end gap-2">
            <SelectField label="Corso" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">Scegli il corso…</option>
              {assignments.map((a) => (
                <option key={`${a.course_id}|${a.role}`} value={`${a.course_id}|${a.role}`}>
                  {a.label}
                </option>
              ))}
            </SelectField>
            <SecondaryButton size="sm" disabled={!pick} onClick={openForm}>
              + Registra cedolino
            </SecondaryButton>
          </div>
        )}
      </div>
      {error && <p className="mb-2 text-sm text-red-600">{error}</p>}
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">
          Nessun compenso registrato. Scegli il corso e registra il cedolino: il file viene
          archiviato tra i documenti della persona e collegato al corso.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="py-1 pr-3">Mese</th>
                <th className="py-1 pr-3">Corso</th>
                <th className="py-1 pr-3 text-right">Lordo</th>
                <th className="py-1 pr-3 text-right">Ritenute</th>
                <th className="py-1 pr-3 text-right">Netto</th>
                <th className="py-1" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => {
                const ritenute = [n(r.irpef), n(r.social_security), n(r.inail)].reduce<number | null>(
                  (s, v) => (v == null ? s : (s ?? 0) + v),
                  null,
                )
                return (
                  <tr key={r.id}>
                    <td className="py-1.5 pr-3 whitespace-nowrap">
                      {r.period ? formatPeriod(r.period) : fmtDate(r.paid_on)}
                      {r.payslip_label ? <span className="ml-1 text-xs text-slate-500">{r.payslip_label}</span> : null}
                    </td>
                    <td className="py-1.5 pr-3">
                      {r.course ? (
                        <Link to={`/corsi/${r.course.id}`} className="text-indigo-600 hover:underline">
                          {courseLabel(r.course)}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{euro(Number(r.amount))}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums text-slate-500">
                      {ritenute == null ? '—' : euro(ritenute)}
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">
                      {n(r.net_amount) == null ? '—' : euro(n(r.net_amount)!)}
                    </td>
                    <td className="py-1.5 text-right whitespace-nowrap">
                      {r.document_id && (
                        <button
                          type="button"
                          className="mr-2 text-xs text-indigo-600 hover:underline"
                          onClick={() => openPayslip(r.document_id!).catch((err) => setError(String(err)))}
                        >
                          Cedolino
                        </button>
                      )}
                      <DangerButton onClick={() => remove(r)}>Elimina</DangerButton>
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr className="font-medium">
                <td className="pt-2" colSpan={2}>
                  Totale
                </td>
                <td className="pt-2 pr-3 text-right tabular-nums">{euro(totGross)}</td>
                <td />
                <td className="pt-2 pr-3 text-right tabular-nums">{totNet ? euro(totNet) : '—'}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {target && (
        <PaymentForm
          target={target}
          onClose={() => setTarget(null)}
          onSaved={() => {
            setTarget(null)
            load()
            onDocumentsChanged?.()
          }}
        />
      )}
    </div>
  )
}
