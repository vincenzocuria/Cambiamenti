// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import type { RateCap } from '../lib/courseBudget'
import type { Course } from '../types/db'

vi.mock('../lib/supabase', () => ({ supabase: {} }))

const caps: RateCap[] = [
  { id: 'c1', program: '', figure: 'tutor', band: '', unit: 'hour', max_amount: 30, max_days_month: null, source: '' },
]

vi.mock('../services/people', () => ({
  listPeople: async () => [{ id: 'manuel', first_name: 'Manuel', last_name: 'Basile' }],
}))
vi.mock('../services/courseBudget', () => ({
  loadCourseBudget: async () => ({
    budget: { course_id: 'k', approved_amount: null, total_amount: 26051.4, template_name: '', notes: '', updated_at: 'x' },
    lines: [
      {
        id: 'l1', course_id: 'k', item_code: 'B.2.5', label: '', person_id: 'manuel', payee: '', figure: 'tutor',
        percent: null, amount: 5295.53, hours: 179.75, days: null, sort: 0, notes: '', created_at: '',
      },
    ],
    shares: [{ course_id: 'k', person_id: 'manuel', percent: 25, notes: '' }],
    caps,
    templates: [],
    payments: [],
    monthlyPayments: [],
    bands: {},
    enabled: true,
  }),
}))

import { CourseBudgetPanel } from '../components/CourseBudgetPanel'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('CourseBudgetPanel', () => {
  it('mostra voci, controllo massimale, quota e differenza', async () => {
    const el = document.createElement('div')
    const course = { id: 'k', name: 'EIPASS 7 moduli', edition: 'ED1', funding_program: '', duration_hours: 180 } as Course
    await act(async () => {
      createRoot(el).render(<CourseBudgetPanel course={course} recognized={null} approvedFromReport={null} />)
    })
    await act(async () => {})
    const text = el.textContent ?? ''
    for (const s of ['Preparazione', 'Realizzazione', 'Direzione e controllo interno', '29,46 €/ora', 'Da recuperare', '20.755,87', 'Quote delle persone', 'Mancano 1.217,32']) {
      expect(text).toContain(s)
    }
  })
})
