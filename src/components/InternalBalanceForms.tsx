import { useState, type FormEvent } from 'react'
import { Modal } from './Modal'
import { SelectField, TextField } from './Field'
import { PrimaryButton, SecondaryButton } from './Buttons'
import { formatEuro } from '../lib/euroInWords'
import { parseEuroInput } from '../lib/paymentsSummary'
import { calendarDateIso } from '../lib/studentDocumentStatus'
import {
  EXPENSE_CATEGORY_LABELS,
  RECURRENCE_LABELS,
  type CompanyExpense,
  type ExpenseCategory,
  type Recurrence,
} from '../lib/internalBalance'
import { saveBankBalance, saveExpense } from '../services/internalBalance'

const CATEGORY_HINTS: Partial<Record<ExpenseCategory, string>> = {
  contributions: 'Solo la quota a carico della società: le trattenute sul cedolino sono già nel lordo.',
  taxes: 'IRAP, IRES, diritti camerali. L’IRPEF trattenuta sui cedolini è già nel lordo.',
  staff: 'Solo compensi non registrati in Pagamenti.',
}

function Footer({ saving, error, onClose }: { saving: boolean; error: string; onClose: () => void }) {
  return (
    <>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2 pt-1">
        <SecondaryButton type="button" onClick={onClose}>
          Annulla
        </SecondaryButton>
        <PrimaryButton type="submit" disabled={saving}>
          {saving ? 'Salvataggio…' : 'Salva'}
        </PrimaryButton>
      </div>
    </>
  )
}

/** Spesa generale che non arriva come fattura su Aruba (affitto, F24, banca…). */
export function ExpenseForm({
  expense,
  onClose,
  onSaved,
}: {
  expense: CompanyExpense | null
  onClose: () => void
  onSaved: () => void
}) {
  const [category, setCategory] = useState<ExpenseCategory>(expense?.category ?? 'rent')
  const [description, setDescription] = useState(expense?.description ?? '')
  const [amount, setAmount] = useState(expense ? formatEuro(expense.amount) : '')
  const [date, setDate] = useState(expense?.expense_date ?? calendarDateIso())
  const [recurrence, setRecurrence] = useState<Recurrence>(expense?.recurrence ?? 'once')
  const [endDate, setEndDate] = useState(expense?.end_date ?? '')
  const [notes, setNotes] = useState(expense?.notes ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const value = parseEuroInput(amount)
    if (value == null || value <= 0) return setError('Inserisci un importo maggiore di zero.')
    if (!description.trim()) return setError('Scrivi una descrizione.')
    const end = recurrence === 'once' ? null : endDate || null
    if (end && end < date) return setError('L’ultima scadenza viene prima della prima.')
    setSaving(true)
    setError('')
    try {
      await saveExpense(
        {
          category,
          description: description.trim(),
          amount: value,
          expense_date: date,
          recurrence,
          end_date: end,
          notes: notes.trim(),
        },
        expense?.id,
      )
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Salvataggio non riuscito')
      setSaving(false)
    }
  }

  return (
    <Modal title={expense ? 'Modifica spesa generale' : 'Nuova spesa generale'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        <p className="text-sm text-slate-600">
          Inserisci solo ciò che non arriva come fattura su Aruba: quelle ricevute sono già contate.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <SelectField
            label="Categoria"
            hint={CATEGORY_HINTS[category]}
            value={category}
            onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
          >
            {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Importo (€)"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
          <div className="sm:col-span-2">
            <TextField
              label="Descrizione"
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
          </div>
          <SelectField label="Si ripete" value={recurrence} onChange={(e) => setRecurrence(e.target.value as Recurrence)}>
            {Object.entries(RECURRENCE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </SelectField>
          <TextField
            label={recurrence === 'once' ? 'Data' : 'Prima scadenza'}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
          {recurrence !== 'once' && (
            <TextField
              label="Ultima scadenza"
              hint="Vuoto se continua"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          )}
          <TextField label="Note" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <Footer saving={saving} error={error} onClose={onClose} />
      </form>
    </Modal>
  )
}

/** Saldo del conto letto dall'estratto conto; può essere negativo. */
export function BankBalanceForm({
  accounts,
  onClose,
  onSaved,
}: {
  accounts: string[]
  onClose: () => void
  onSaved: () => void
}) {
  const [account, setAccount] = useState(accounts[0] ?? '')
  const [date, setDate] = useState(calendarDateIso())
  const [amount, setAmount] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const value = parseEuroInput(amount)
    if (value == null) return setError('Inserisci il saldo.')
    if (!account.trim()) return setError('Scrivi il nome del conto.')
    setSaving(true)
    setError('')
    try {
      await saveBankBalance({ account: account.trim(), balance_date: date, amount: value, notes: '' })
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Salvataggio non riuscito')
      setSaving(false)
    }
  }

  return (
    <Modal title="Saldo in banca" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField
            label="Conto"
            hint="Es. BPER"
            list="bank-accounts"
            maxLength={100}
            value={account}
            onChange={(e) => setAccount(e.target.value)}
            required
          />
          <datalist id="bank-accounts">
            {accounts.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
          <TextField label="Data del saldo" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          <TextField
            label="Saldo (€)"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
        </div>
        <Footer saving={saving} error={error} onClose={onClose} />
      </form>
    </Modal>
  )
}
