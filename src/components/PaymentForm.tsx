import { useEffect, useState, type FormEvent } from 'react'
import { Modal } from './Modal'
import { SelectField, TextField } from './Field'
import { PrimaryButton, SecondaryButton } from './Buttons'
import { formatEuro } from '../lib/euroInWords'
import { createCoursePayment } from '../services/payments'
import { listContracts } from '../services/collaborationContracts'
import type { CollaborationContract } from '../lib/collaborationContract'
import { parseEuroInput } from '../lib/paymentsSummary'
import { calendarDateIso } from '../lib/studentDocumentStatus'
import type { CoursePaymentDirection, CoursePaymentKind, CourseStaffRole } from '../types/db'

export interface PaymentFormTarget {
  courseId: string
  courseLabel: string
  direction: CoursePaymentDirection
  /** Solo per i compensi al personale. */
  personId?: string
  personName?: string
  role?: CourseStaffRole
  /** Importo proposto: saldo da ricevere o compenso da erogare. */
  suggested: number
}

// Giorno locale (non UTC): dopo mezzanotte in Italia non propone la data di ieri
const today = () => calendarDateIso()

/** Registra un incasso dalla Regione o un compenso pagato al personale. */
export function PaymentForm({
  target,
  onClose,
  onSaved,
}: {
  target: PaymentFormTarget
  onClose: () => void
  onSaved: () => void
}) {
  const incoming = target.direction === 'in'
  const [kind, setKind] = useState<CoursePaymentKind>(incoming ? 'saldo' : 'compenso')
  const [amount, setAmount] = useState(target.suggested > 0 ? formatEuro(target.suggested) : '')
  const [paidOn, setPaidOn] = useState(today())
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  // Cedolino (solo compensi al personale)
  const canPayslip = !incoming && !!target.personId
  const [withPayslip, setWithPayslip] = useState(false)
  const [period, setPeriod] = useState(today().slice(0, 7))
  const [label, setLabel] = useState('')
  const [net, setNet] = useState('')
  const [irpef, setIrpef] = useState('')
  const [ivs, setIvs] = useState('')
  const [inail, setInail] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [contracts, setContracts] = useState<CollaborationContract[]>([])
  const [contractId, setContractId] = useState('')

  useEffect(() => {
    if (!canPayslip || !target.personId) return
    listContracts({ personId: target.personId })
      .then((list) => {
        setContracts(list)
        const active = list.find((c) => c.status !== 'risolto' && c.status !== 'bozza') ?? list[0]
        if (active) setContractId(active.id)
      })
      .catch(() => setContracts([]))
  }, [canPayslip, target.personId])

  const optionalEuro = (v: string) => (v.trim() === '' ? null : parseEuroInput(v))

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const value = parseEuroInput(amount)
    if (value == null || value <= 0) {
      setError('Inserisci un importo maggiore di zero.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await createCoursePayment({
        course_id: target.courseId,
        direction: target.direction,
        kind,
        person_id: target.personId ?? null,
        role: target.role ?? null,
        amount: value,
        paid_on: paidOn || today(),
        reference,
        notes,
        payslip:
          canPayslip && withPayslip
            ? {
                period: period ? `${period}-01` : null,
                label,
                net_amount: optionalEuro(net),
                irpef: optionalEuro(irpef),
                social_security: optionalEuro(ivs),
                inail: optionalEuro(inail),
                contract_id: contractId || null,
                file,
              }
            : null,
      })
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Salvataggio non riuscito')
      setSaving(false)
    }
  }

  const title = incoming ? 'Registra incasso dalla Regione' : 'Registra compenso erogato o cedolino'

  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        <p className="text-sm text-slate-600">
          {target.courseLabel}
          {target.personName ? ` · ${target.personName}` : ''}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {incoming ? (
            <SelectField
              label="Tipo"
              value={kind}
              onChange={(e) => setKind(e.target.value as CoursePaymentKind)}
            >
              <option value="saldo">Saldo</option>
              <option value="anticipo">Anticipo</option>
              <option value="altro">Altro</option>
            </SelectField>
          ) : (
            <SelectField
              label="Tipo"
              value={kind}
              onChange={(e) => setKind(e.target.value as CoursePaymentKind)}
            >
              <option value="compenso">Compenso</option>
              <option value="anticipo">Acconto</option>
              <option value="altro">Altro</option>
            </SelectField>
          )}
          <TextField
            label={incoming ? 'Importo (€)' : 'Importo lordo (€)'}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
          <TextField
            label={incoming ? 'Data incasso' : 'Data pagamento'}
            type="date"
            value={paidOn}
            onChange={(e) => setPaidOn(e.target.value)}
            required
          />
          <TextField
            label="Riferimento"
            placeholder={incoming ? 'Mandato, decreto…' : 'Bonifico, CRO…'}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
          />
        </div>
        <TextField label="Note" value={notes} onChange={(e) => setNotes(e.target.value)} />
        {canPayslip && (
          <div className="rounded-lg border border-slate-200 p-3">
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={withPayslip}
                onChange={(e) => setWithPayslip(e.target.checked)}
              />
              Compenso con cedolino (co.co.co.)
            </label>
            {withPayslip && (
              <div className="mt-3 space-y-3">
                <p className="text-xs text-slate-500">
                  L’importo sopra è il lordo (totale competenze). Il file del cedolino va tra i
                  documenti della persona, collegato a questo corso per la rendicontazione.
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <TextField
                    label="Mese di competenza"
                    type="month"
                    value={period}
                    onChange={(e) => setPeriod(e.target.value)}
                  />
                  <TextField
                    label="Cedolino aggiuntivo"
                    placeholder="es. AGG. 1"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                  />
                  <TextField label="Netto (€)" inputMode="decimal" value={net} onChange={(e) => setNet(e.target.value)} />
                  <TextField label="Ritenute IRPEF (€)" inputMode="decimal" value={irpef} onChange={(e) => setIrpef(e.target.value)} />
                  <TextField
                    label="Contributo IVS a carico (€)"
                    inputMode="decimal"
                    value={ivs}
                    onChange={(e) => setIvs(e.target.value)}
                  />
                  <TextField label="Contributo INAIL (€)" inputMode="decimal" value={inail} onChange={(e) => setInail(e.target.value)} />
                  {contracts.length > 0 && (
                    <SelectField
                      label="Contratto"
                      value={contractId}
                      onChange={(e) => setContractId(e.target.value)}
                    >
                      <option value="">—</option>
                      {contracts.map((c) => (
                        <option key={c.id} value={c.id}>
                          dal {c.start_date.split('-').reverse().join('/')} · {c.status}
                        </option>
                      ))}
                    </SelectField>
                  )}
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600">File del cedolino</span>
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                      className="block w-full text-sm"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        )}
        {incoming && (
          <p className="text-xs text-slate-500">
            Le note di debito segnate come incassate su Aruba sono già contate: registra qui solo
            gli incassi che non passano da una nota.
          </p>
        )}
        {incoming && kind === 'anticipo' && (
          <p className="text-xs text-slate-500">
            L’anticipo non riduce il saldo da ricevere del verbale, che lo ha già detratto.
          </p>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <SecondaryButton type="button" onClick={onClose}>
            Annulla
          </SecondaryButton>
          <PrimaryButton type="submit" disabled={saving}>
            {saving ? 'Salvataggio…' : 'Registra'}
          </PrimaryButton>
        </div>
      </form>
    </Modal>
  )
}
