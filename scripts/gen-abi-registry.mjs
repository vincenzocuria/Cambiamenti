// Rigenera src/data/abiRegistry.ts dall'anagrafica banche italiane (ABI -> denominazione, BIC)
// pubblicata con la libreria Python "schwifty" (fonte: Banca d'Italia / registri SEPA).
//
// Uso:
//   python3 -m venv /tmp/sw && /tmp/sw/bin/pip install schwifty
//   node scripts/gen-abi-registry.mjs /tmp/sw/lib/python3.*/site-packages/schwifty/bank_registry
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.argv[2]
if (!dir) {
  console.error('Indicare la cartella bank_registry di schwifty')
  process.exit(1)
}

const load = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))
const entries = [...load('generated_it.json'), ...load('manual_it.json')] // manual vince

const KEEP_UPPER = new Set(['BCC', 'BPER', 'BPM', 'BNL', 'BDM', 'UBI', 'CR', 'BCE', 'SGR', 'SIM', 'IMI', 'UAB', 'SE', 'BV', 'AG', 'SA', 'II', 'III'])
function prettyName(raw) {
  return raw
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/[a-zà-ü0-9]+/gi, (w) => (KEEP_UPPER.has(w.toUpperCase()) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .replace(/\bS\.p\.a\.?/gi, 'S.p.A.')
    .replace(/\bS\.P\.A\b\.?/g, 'S.p.A.')
    .replace(/\b(Di|Del|Della|Delle|Dei|Degli|Dello|E|Ed|In|Per|Con|Da|Dal|Sul|Al|Alla|Ai)\b/g, (w, _m, i) => (i === 0 ? w : w.toLowerCase()))
    .replace(/'([A-Z])/g, (_, c) => `'${c}`)
}

const map = new Map()
for (const e of entries) {
  if (!/^\d{5}$/.test(e.bank_code ?? '')) continue
  const bic = (e.bic ?? '').trim().toUpperCase().replace(/XXX$/, '')
  const name = prettyName(e.short_name || e.name || '')
  if (!name) continue
  map.set(e.bank_code, [name, bic])
}

const lines = [...map.entries()]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([abi, [name, bic]]) => `  '${abi}': [${JSON.stringify(name)}, '${bic}'],`)

const out = `// GENERATO da scripts/gen-abi-registry.mjs: non modificare a mano.
// Anagrafica completa ABI -> [denominazione, BIC] delle banche italiane (fonte: registro schwifty,
// derivato da Banca d'Italia / SEPA). Le correzioni manuali vanno in ABI_BANKS (src/data/banks.ts).
export const ABI_REGISTRY: Record<string, readonly [name: string, bic: string]> = {
${lines.join('\n')}
}
`
writeFileSync(new URL('../src/data/abiRegistry.ts', import.meta.url), out)
console.log(`Scritte ${lines.length} banche in src/data/abiRegistry.ts`)
