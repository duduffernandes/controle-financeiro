/**
 * Sugestão automática de categoria pela descrição do extrato (palavras comuns → nome da categoria).
 * Só sugere se a categoria existir com esse nome e não estiver arquivada. Pura, sem rede.
 */
import type { CatLite } from '../domain/categoryTree'

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()

// Ordem importa: o primeiro que casar vence.
const RULES: [RegExp, string][] = [
  [/\b(IFOOD|IFD\*|RAPPI|AIQFOME|ZE DELIVERY)/, 'Delivery'],
  [/\b(UBER|99APP|99 ?TAXI|99 ?POP|CABIFY)\b/, 'App e táxi'],
  [/\b(POSTO|SHELL|IPIRANGA|PETROBRAS|BR MANIA|AUTO ?POSTO)\b/, 'Combustível'],
  [/\b(NETFLIX|SPOTIFY|DISNEY|HBO ?MAX|MAX\.COM|PRIME ?VIDEO|GLOBOPLAY|DEEZER|YOUTUBE ?PREMIUM|APPLE\.COM\/BILL)/, 'Streaming'],
  [/\b(DROGASIL|DROGA ?RAIA|RAIA|PAGUE ?MENOS|DROGARIA|FARMACIA|PANVEL|SAO JOAO)\b/, 'Farmácia'],
  [/\b(SMART ?FIT|BLUEFIT|BODYTECH|ACADEMIA|GYMPASS|WELLHUB|TOTALPASS)\b/, 'Academia e esporte'],
  [/\b(ENEL|CEMIG|LIGHT|COPEL|CELPE|COELBA|CPFL|EQUATORIAL|NEOENERGIA|ENERGISA)\b/, 'Energia'],
  [/\b(SABESP|CEDAE|COPASA|EMBASA|COMPESA|SANEPAR|CAESB|SANEAMENTO)\b/, 'Água'],
  [/\b(COMGAS|NATURGY|ULTRAGAZ|LIQUIGAS|SUPERGASBRAS)\b/, 'Gás'],
  [/\b(PADARIA|PANIFICADORA|CONFEITARIA)\b/, 'Padaria e lanches'],
  [/\b(SUPERMERCADO|MERCADO|ATACADAO|ASSAI|CARREFOUR|PAO DE ACUCAR|EXTRA HIPER|HORTIFRUTI|SAM'?S CLUB)\b/, 'Mercado'],
  [/\b(ESTACIONAMENTO|ESTAPAR|SEM ?PARAR|CONECTCAR|VELOE|PEDAGIO)\b/, 'Estacionamento e pedágio'],
  [/\b(PETZ|COBASI|PETLOVE|PET ?SHOP|PETSHOP)\b/, 'Pets'],
  [/\bIOF\b/, 'IOF'],
  [/\bANUIDADE\b/, 'Anuidade'],
]

export function autoCategory(description: string, cats: readonly CatLite[]): string | null {
  const d = norm(description)
  for (const [re, name] of RULES) {
    if (!re.test(d)) continue
    const found = cats.filter((c) => c.kind === 'expense' && !c.archived && c.name.toLowerCase() === name.toLowerCase())
    // Prefere a subcategoria; aceita um grupo com esse nome (ex.: "Pets")
    const pick = found.find((c) => c.parent_id !== null) ?? found[0]
    return pick ? pick.id : null
  }
  return null
}
