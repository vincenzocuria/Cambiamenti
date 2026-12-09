import { describe, expect, it } from 'vitest'
import { deriveBankInfo, normalizeIban } from '../lib/iban'

function foreignIban(country: string, bban: string): string {
  const conv = (s: string) => [...s].map((c) => (c >= 'A' && c <= 'Z' ? String(c.charCodeAt(0) - 55) : c)).join('')
  let r = 0
  for (const ch of conv(bban + country + '00')) r = (r * 10 + Number(ch)) % 97
  return `${country}${String(98 - r).padStart(2, '0')}${bban}`
}

describe('archivio banche', () => {
  it('riconosce Revolut con IBAN italiano', () => {
    const info = deriveBankInfo(normalizeIban('0366901600123456789012'))
    expect(info).toMatchObject({ valid: true, abi: '03669', bic: 'REVOITM2' })
    expect(info.bankName).toContain('Revolut')
  })

  it('riconosce Revolut con IBAN lituano', () => {
    const bban = '3250012345678901'
    let r = 0
    for (const ch of bban + '2129' + '00') r = (r * 10 + Number(ch)) % 97 // L=21, T=29
    const iban = `LT${String(98 - r).padStart(2, '0')}${bban}`
    expect(deriveBankInfo(iban)).toMatchObject({ valid: true, country: 'LT', bic: 'REVOLT21' })
  })

  it('riconosce Credito Cooperativo Mediocrati', () => {
    const info = deriveBankInfo(normalizeIban('0706280600000000123456'))
    expect(info).toMatchObject({ valid: true, abi: '07062', bankName: 'Credito Cooperativo Mediocrati' })
  })

  it('lascia invariate le banche esistenti', () => {
    expect(deriveBankInfo(normalizeIban('0306901600123456789012')).bankName).toBe('Intesa Sanpaolo')
  })

  it('riconosce isybank ("Easybank") con IBAN italiano', () => {
    const info = deriveBankInfo(normalizeIban('0338501601100000247791'))
    expect(info).toMatchObject({ valid: true, abi: '03385', bic: 'ISYBITMM' })
    expect(info.bankName).toContain('isybank')
  })

  it('riconosce easybank austriaca', () => {
    expect(deriveBankInfo(foreignIban('AT', '1420012345678901'))).toMatchObject({ valid: true, bic: 'BAWAATWW' })
  })

  it('riconosce le neobanche con IBAN estero', () => {
    expect(deriveBankInfo(foreignIban('DE', '100110011234567890')).bic).toBe('NTSBDEB1')
    expect(deriveBankInfo(foreignIban('BE', '967123456789')).bic).toBe('TRWIBEB1')
    expect(deriveBankInfo(foreignIban('NL', 'BUNQ1234567890')).bic).toBe('BUNQNL2A')
  })

  it('riconosce le banche italiane non curate a mano dall\'anagrafica completa', () => {
    expect(deriveBankInfo(normalizeIban('0364601600123456789012'))).toMatchObject({ valid: true, bic: 'NTSBITM1' })
    expect(deriveBankInfo(normalizeIban('3677201600123456789012'))).toMatchObject({ bankName: 'Hype', bic: 'HYEEIT22' })
    expect(deriveBankInfo(normalizeIban('0825801600123456789012')).bankName).toContain('Calabria')
  })
})
