import { describe, expect, it } from 'vitest'
import { matchesSearch } from '../lib/matchesSearch'

describe('matchesSearch', () => {
  const row = 'Mariangela Fiorentino FRNMNG88P53D005R mariangela@example.com'

  it('query vuota trova tutto', () => {
    expect(matchesSearch(row, '   ')).toBe(true)
  })

  it('trova nome e cognome in qualunque ordine', () => {
    expect(matchesSearch(row, 'Mariangela Fiorentino')).toBe(true)
    expect(matchesSearch(row, 'fiorentino mariangela')).toBe(true)
    expect(matchesSearch(row, '  Fiorentino   Mari ')).toBe(true)
  })

  it('ignora gli accenti', () => {
    expect(matchesSearch('Nicolò Rossi', 'nicolo')).toBe(true)
    expect(matchesSearch('Nicolo Rossi', 'nicolò')).toBe(true)
  })

  it('tutte le parole devono esserci', () => {
    expect(matchesSearch(row, 'Fiorentino Rossi')).toBe(false)
  })

  it('codice fiscale in minuscolo', () => {
    expect(matchesSearch(row, 'frnmng88')).toBe(true)
  })
})
