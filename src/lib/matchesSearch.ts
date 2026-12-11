/** Minuscolo e senza accenti, così «Nicolò» si trova anche scrivendo «nicolo». */
function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/**
 * Confronta un testo concatenato con la query di ricerca (maiuscole e accenti non contano).
 * Ogni parola della query deve comparire nel testo, in qualunque ordine: così
 * «Fiorentino Mariangela» (cognome prima) trova lo stesso record di «Mariangela Fiorentino».
 */
export function matchesSearch(haystack: string, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const text = fold(haystack)
  return words.every((w) => text.includes(w))
}
