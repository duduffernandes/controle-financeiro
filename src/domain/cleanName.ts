/**
 * Nome limpo para a lista de lançamentos (só exibição: a descrição original continua guardada).
 * Tira códigos de maquininha do começo ("CP *", "PAG*"), troca "*" por espaço, arruma maiúsculas,
 * escreve "Pix · Nome" e separa a cidade quando o banco deixa um espaço largo antes dela. Pura.
 */
const SMALL = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'a', 'o', 'p/'])
const ACRONYMS = new Set(['IOF', 'CDB', 'RDB', 'LCI', 'LCA', 'IPVA', 'IPTU', 'TED', 'DOC', 'TV', 'SA', 'S/A', 'ME', 'EPP', 'CPF', 'CNPJ', 'BB', 'XP'])
// Acentos de palavras comuns que o banco escreve sem acento
const ACCENTS: Record<string, string> = {
  farmacia: 'farmácia', drogaria: 'drogaria', sao: 'são', servico: 'serviço', servicos: 'serviços', pao: 'pão', paes: 'pães',
  acougue: 'açougue', eletronicos: 'eletrônicos', comercio: 'comércio', alimentacao: 'alimentação', joao: 'joão', conceicao: 'conceição',
  saude: 'saúde', otica: 'ótica', posto: 'posto', cafe: 'café', lanchonete: 'lanchonete', cartao: 'cartão', transferencia: 'transferência',
}
const COUNTRY = /\s+(BRA|BR|BRASIL)\.?$/i

function titleCase(s: string): string {
  return s.split(/\s+/).filter(Boolean).map((w, i) => {
    if (ACRONYMS.has(w.toUpperCase())) return w.toUpperCase()
    const low = ACCENTS[w.toLowerCase()] ?? w.toLowerCase()
    if (i > 0 && SMALL.has(low)) return low
    return low.charAt(0).toUpperCase() + low.slice(1)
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
  s = s.replace(COUNTRY, '').replace(/\*/g, ' ').replace(/\s+/g, ' ').trim()
  const pix = /^PIX(\s+(QRS|QR|TRANSF|ENVIADO|ENV|RECEBIDO|REC|DEB|CRED))?\s+(.+)$/i.exec(s)
  let name: string
  if (pix?.[3]) name = `Pix · ${needsCase(pix[3]) ? titleCase(pix[3]) : pix[3]}`
  else name = needsCase(s) ? titleCase(s) : s
  if (city && needsCase(city)) city = titleCase(city)
  return { name: name || original, city, changed: (name || original) !== original || city !== null }
}
