import { ABI_REGISTRY } from './abiRegistry'

// Archivio ABI -> banca e BIC/SWIFT (sede centrale) delle principali banche italiane, con nomi
// curati a mano. Ha la precedenza sull'anagrafica completa generata (ABI_REGISTRY, ~1000 banche).
// Estendibile: aggiungere una riga per ogni nuova banca (fonte: Albo Banca d'Italia / sito banca).
export interface BankInfo {
  name: string
  bic: string
}

export const ABI_BANKS: Record<string, BankInfo> = {
  '01005': { name: 'Banca Nazionale del Lavoro (BNP Paribas)', bic: 'BNLIITRR' },
  '01030': { name: 'Banca Monte dei Paschi di Siena', bic: 'PASCITM1' },
  '02008': { name: 'UniCredit', bic: 'UNCRITMM' },
  '03015': { name: 'FinecoBank', bic: 'FEBIITM1' },
  '03032': { name: 'Credem — Credito Emiliano', bic: 'BACRIT22' },
  '03062': { name: 'Banca Mediolanum', bic: 'MEDBITMM' },
  '03069': { name: 'Intesa Sanpaolo', bic: 'BCITITMM' },
  '03104': { name: 'Deutsche Bank S.p.A.', bic: 'DEUTITMM' },
  '03268': { name: 'Banca Sella', bic: 'SELBIT2B' },
  // isybank: banca digitale di Intesa Sanpaolo, spesso chiamata "Easybank"
  '03385': { name: 'isybank (Intesa Sanpaolo)', bic: 'ISYBITMM' },
  '03395': { name: 'illimity Bank', bic: 'ITTPIT2M' },
  '03442': { name: 'Banca Widiba', bic: 'WIDIITMM' },
  '03475': { name: 'ING Bank Italia', bic: 'INGBITMM' },
  '03669': { name: 'Revolut Bank UAB — Succursale italiana', bic: 'REVOITM2' },
  '05034': { name: 'Banco BPM', bic: 'BAPPIT22' },
  '05387': { name: 'BPER Banca', bic: 'BPMOIT22' },
  '05696': { name: 'Banca Popolare di Sondrio', bic: 'POSOIT22' },
  '06230': { name: 'Crédit Agricole Italia', bic: 'CRPPIT2P' },
  // BCC con ABI fuori dalla serie 08xxx: instradamento tramite Iccrea Banca
  '07062': { name: 'Credito Cooperativo Mediocrati', bic: 'ICRAITRR' },
  '07601': { name: 'Poste Italiane — BancoPosta', bic: 'BPPIITRR' },
  '36003': { name: 'Flowe (Banca Mediolanum)', bic: 'MDDLITM2' },
  '36772': { name: 'Hype', bic: 'HYEEIT22' },
  '36081': { name: 'Postepay S.p.A. (es. Postepay Evolution)', bic: 'PPAYITR1' },
}

// IBAN esteri riconoscibili dal codice banca (es. conti Revolut aperti prima dell'IBAN italiano,
// easybank austriaca, neobanche con IBAN estero)
const FOREIGN_BANKS: Record<string, BankInfo> = {
  'LT:32500': { name: 'Revolut Bank UAB', bic: 'REVOLT21' },
  // easybank AG è confluita in BAWAG P.S.K.: il codice 14200 resta negli IBAN AT easybank
  'AT:14200': { name: 'easybank (BAWAG P.S.K., Austria)', bic: 'BAWAATWW' },
  'DE:10011001': { name: 'N26 Bank (Germania)', bic: 'NTSBDEB1' },
  'BE:967': { name: 'Wise Europe (Belgio)', bic: 'TRWIBEB1' },
  'NL:BUNQ': { name: 'bunq (Paesi Bassi)', bic: 'BUNQNL2A' },
  'FR:16958': { name: 'Qonto (Francia)', bic: 'QNTOFRP1' },
}

/** Lunghezza del codice banca all'inizio del BBAN, per i paesi gestiti. */
const FOREIGN_BANK_CODE_LENGTH: Record<string, number> = { LT: 5, AT: 5, DE: 8, BE: 3, NL: 4, FR: 5 }

export function lookupForeignBank(iban: string): BankInfo | null {
  const country = iban.slice(0, 2)
  const len = FOREIGN_BANK_CODE_LENGTH[country]
  if (!len) return null
  return FOREIGN_BANKS[`${country}:${iban.slice(4, 4 + len)}`] ?? null
}

export function lookupAbi(abi: string): BankInfo | null {
  const exact = ABI_BANKS[abi]
  if (exact) return exact
  const registered = ABI_REGISTRY[abi]
  if (registered) {
    const [name, bic] = registered
    // Alcune BCC non hanno BIC in anagrafica: instradamento generalmente tramite Iccrea Banca
    return { name, bic: bic || (abi.startsWith('08') || abi.startsWith('07') ? 'ICRAITRR' : '') }
  }
  // Le BCC (ABI 08xxx) instradano generalmente tramite Iccrea Banca
  if (abi.startsWith('08')) {
    return { name: 'Banca di Credito Cooperativo (verificare denominazione)', bic: 'ICRAITRR' }
  }
  return null
}
