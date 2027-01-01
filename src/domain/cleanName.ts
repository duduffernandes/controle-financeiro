/**
 * Nome limpo para a lista de lançamentos (só exibição: a descrição original continua guardada).
 * Tira códigos de maquininha do começo ("CP *", "PAG*"), troca "*" por espaço, arruma maiúsculas,
 * escreve "Pix · Nome" e separa a cidade quando o banco deixa um espaço largo antes dela. Pura.
 */
import { CITIES } from './cities'

const SMALL = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'a', 'o', 'p', 'p/'])
const ACRONYMS = new Set(['IOF', 'CDB', 'RDB', 'LCI', 'LCA', 'IPVA', 'IPTU', 'TED', 'DOC', 'TV', 'SA', 'S/A', 'ME', 'EPP', 'CPF', 'CNPJ', 'BB', 'XP'])
// Acentos de palavras comuns que o banco escreve sem acento
const ACCENTS: Record<string, string> = {
  farmacia: 'farmácia', drogaria: 'drogaria', sao: 'são', servico: 'serviço', servicos: 'serviços', pao: 'pão', paes: 'pães',
  acougue: 'açougue', eletronicos: 'eletrônicos', comercio: 'comércio', alimentacao: 'alimentação', joao: 'joão', conceicao: 'conceição',
  saude: 'saúde', otica: 'ótica', posto: 'posto', cafe: 'café', lanchonete: 'lanchonete', cartao: 'cartão', transferencia: 'transferência', remuneracao: 'remuneração', salario: 'salário', rendimento: 'rendimento',
}
const COUNTRY = /\s+(BRA|BR|BRASIL)\.?$/i
// Mesmo comprimento do original (uma letra por letra), para cortar no lugar certo
const plain = (x: string) => [...x].map((ch) => (ch.normalize('NFD')[0] ?? ch)).join('').toLowerCase()
const CITY_KEYS = [...CITIES].map((c) => ({ key: plain(c), name: c })).sort((a, b) => b.key.length - a.key.length)

/** Cidade + país no fim, grudados ou não ("...PRESENTESCURITIBABR", "... BARUERI BRA"). Só com o país no fim. */
function gluedCity(s: string): { rest: string; city: string } | null {
  const low = plain(s)
  const country = /(\s?)(brasil|bra|br)\.?$/.exec(low)
  if (!country) return null
  const body = low.slice(0, country.index)
  for (const c of CITY_KEYS) {
    if (!body.endsWith(c.key)) continue
    const rest = s.slice(0, body.length - c.key.length).trim()
    if (rest.replace(/[^A-Za-zÀ-ÿ]/g, '').length >= 2) return { rest, city: c.name }
  }
  return null
}

/** "Marketplace marketplace" → "Marketplace"; "Clube Exemplo Clube" → "Clube Exemplo". */
function dropRepeats(s: string): string {
  const words = s.split(' ').filter(Boolean)
  const out = words.filter((w, i) => i === 0 || w.toLowerCase() !== (words[i - 1] ?? '').toLowerCase())
  const last = out[out.length - 1]
  if (out.length >= 3 && last && last.toLowerCase() === (out[0] ?? '').toLowerCase()) out.pop()
  return out.join(' ')
}

function titleCase(s: string): string {
  return s.split(/\s+/).filter(Boolean).map((w, i) => {
    if (ACRONYMS.has(w.toUpperCase())) return w.toUpperCase()
    // "REMUNERACAO/SALARIO": cada parte separada por "/" ganha a maiúscula
    return w.split('/').map((part, j) => {
      const low = ACCENTS[part.toLowerCase()] ?? part.toLowerCase()
      if ((i > 0 || j > 0) && SMALL.has(low)) return low
      return low.charAt(0).toUpperCase() + low.slice(1)
    }).join('/')
  }).join(' ')
}

/** O texto está "gritado" (quase tudo maiúsculo) ou todo minúsculo: aí vale arrumar. */
const needsCase = (s: string) => {
  const letters = s.replace(/[^A-Za-zÀ-ÿ]/g, '')
  if (!letters) return false
  const upper = letters.replace(/[^A-ZÀ-Þ]/g, '').length
  return upper / letters.length > 0.7 || upper === 0
}

export function cleanName(description: string): { name: string; city: string | null; changed: boolean } {
  const original = description.trim()
  // Códigos de maquininha: 1 a 3 letras ou nomes conhecidos antes do "*" (CP *, PAG*, MP*, PAYPAL *)
  let s = original.replace(/^([A-Z]{1,3}|PAYPAL|SUMUP|MERCPAGO|MERCADOPAGO|PAGSEGURO|IFOOD|EBANX)\s?\*\s*/i, '')
  let city: string | null = null
  const gap = s.split(/\s{3,}|\s+-\s+(?=[^-]+$)/)
  if (gap.length > 1) {
    city = (gap.pop() ?? '').replace(COUNTRY, '').trim() || null
    s = gap.join(' ')
  }
  if (!city) {
    const g = gluedCity(s)
    if (g) { s = g.rest; city = g.city }
  }
  s = dropRepeats(s.replace(COUNTRY, '').replace(/\*/g, ' ').replace(/\s+/g, ' ').trim())
  // Nome escrito pela pessoa (não gritado) não vira "Pix · …"
  const pix = needsCase(s) ? /^PIX(\s+(QRS|QR|TRANSF|ENVIADO|ENV|RECEBIDO|REC|DEB|CRED))?\s+(.+)$/i.exec(s) : null
  let name: string
  if (pix?.[3]) name = `Pix · ${needsCase(pix[3]) ? titleCase(pix[3]) : pix[3]}`
  else name = needsCase(s) ? titleCase(s) : s
  if (city && needsCase(city)) city = titleCase(city)
  return { name: name || original, city, changed: (name || original) !== original || city !== null }
}

/** Só o nome limpo, para mostrar em qualquer tela (o banco guarda o original). */
export const displayName = (description: string): string => cleanName(description).name
