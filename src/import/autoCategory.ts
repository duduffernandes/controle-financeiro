/**
 * Sugestão automática de categoria pela descrição do extrato (palavras comuns → nome da categoria).
 * Só sugere se a categoria existir com esse nome e não estiver arquivada. Pura, sem rede.
 */
import type { CatLite } from '../domain/categoryTree'

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()

// Ordem importa: o primeiro que casar vence. Só nomes de marcas e palavras genéricas.
const RULES: [RegExp, string][] = [
  [/\b(APLICACAO|APLIC|CDB|RDB|LCI|LCA|TESOURO|INVEST\w*|POUPANCA|PREVIDENCIA)\b/, 'Investimentos'],
  [/\b(IFOOD|IFD\*|RAPPI|AIQFOME|ZE DELIVERY)/, 'Delivery'],
  [/\b(UBER|99APP|99 ?TAXI|99 ?POP|CABIFY)\b/, 'App e táxi'],
  [/\b(POSTO|SHELL|IPIRANGA|PETROBRAS|BR MANIA|AUTO ?POSTO)\b/, 'Combustível'],
  [/\b(NETFLIX|SPOTIFY|DISNEY|HBO ?MAX|MAX\.COM|PRIME ?VIDEO|GLOBOPLAY|DEEZER|YOUTUBE ?PREMIUM|APPLE\.COM\/BILL)/, 'Streaming'],
  [/\b(GOOGLE ?ONE|GOOGLE\s*\*|ICLOUD|DROPBOX|MICROSOFT ?365|CHATGPT|OPENAI|CANVA)/, 'Apps e serviços digitais'],
  [/\b(DROGASIL|DROGA ?RAIA|RAIA|PAGUE ?MENOS|DROGARIA|FARMACIA|PANVEL|SAO JOAO)\b/, 'Farmácia'],
  [/\b(SMART ?FIT|BLUEFIT|BODYTECH|ACADEMIA|GYMPASS|WELLHUB|TOTALPASS)\b/, 'Academia e esporte'],
  [/\b(ENEL|CEMIG|LIGHT|COPEL|CELPE|COELBA|CPFL|EQUATORIAL|NEOENERGIA|ENERGISA)\b/, 'Energia'],
  [/\b(SABESP|CEDAE|COPASA|EMBASA|COMPESA|SANEPAR|CAESB|SANEAMENTO|CAGEPA)\b/, 'Água'],
  // O banco corta o nome: "SUPERGASBRA"
  [/\b(COMGAS|NATURGY|ULTRAGAZ|LIQUIGAS|SUPERGASBRAS?|NACIONAL GAS|COPAGAZ)\b/, 'Gás'],
  [/\b(TELEFONICA|VIVO|CLARO|TIM|NET SERVICOS|SKY|ALGAR|BRISANET)\b/, 'Internet e telefone'],
  [/\b(AMAZON|AMAZONMKTPLC|MERCADO ?LIVRE|MERCADOLIVR\w*|SHOPEE|SHEIN|ALIEXPRESS|MAGALU|MAGAZINE ?LUIZA|AMERICANAS|TEMU)/, 'Compras online'],
  [/\b(PADARIA|PANIFICADORA|CONFEITARIA|SORVETE\w*|GELATO|ACAI|ACAITERIA|CAFETERIA|CAFE)\b/, 'Padaria e lanches'],
  [/\b(RESTAURANTE\w*|OUTBACK|GRILL|PIZZARIA|PIZZA|CHURRASCARIA|ESPETO\w*|BURGER|MC ?DONALDS|SUSHI|FEIJOADA|COCO BAMBU|MADERO|SPOLETO|HABIBS)\b/, 'Restaurantes'],
  [/\b(BAR|BOTECO|CHOPERIA|CERVEJARIA|PUB)\b/, 'Bares'],
  [/\b(SUPERMERCADO|MERCADO|ATACADAO|ASSAI|CARREFOUR|PAO DE ACUCAR|EXTRA HIPER|HORTIFRUTI|SAM'?S CLUB)\b/, 'Mercado'],
  [/\b(ESTACIONAMENTO|ESTACIONAM\w*|PARKING|ESTAPAR|SEM ?PARAR|CONECTCAR|VELOE|PEDAGIO)\b/, 'Estacionamento e pedágio'],
  [/\b(HOTEL|POUSADA|HOSTEL|RESORT|BOOKING|AIRBNB|LATAM|GOL LINHAS|VOEGOL|AZUL LINHAS|VOEAZUL|SMILES|DECOLAR|123 ?MILHAS|CVC)\b/, 'Viagens'],
  [/(STEAM|PLAYSTATION|\bPSN\b|XBOX|NINTENDO|EPIC ?GAMES)/, 'Hobbies'],
  [/\b(ESCOLA|COLEGIO|BERCARIO|CRECHE)\b/, 'Escola'],
  [/\b(PETZ|COBASI|PETLOVE|PET ?SHOP|PETSHOP)\b/, 'Pets'],
  [/\b(RECEITA FED\w*|DARF|DAS ?MEI|SIMPLES NACIONAL|E-?SOCIAL|TRIBUTO)\b/, 'Outros impostos'],
  [/\bIPTU\b/, 'IPTU'],
  [/\bIOF\b/, 'IOF'],
  [/\bANUIDADE\b/, 'Anuidade'],
]

const INCOME_RULES: [RegExp, string][] = [
  [/\b(SALARIO|REMUNERACAO|PROVENTOS|FOLHA)\b/, 'Salário'],
  [/\b(REND PAGO|RENDIMENTO\w*|REND APLIC|JUROS S\/ CAPITAL|DIVIDENDO\w*)\b/, 'Rendimentos'],
]

/** `kind`: 'expense' (gastos e estornos) ou 'income' (receitas). */
export function autoCategory(description: string, cats: readonly CatLite[], kind: 'expense' | 'income' = 'expense'): string | null {
  const d = norm(description)
  for (const [re, name] of kind === 'income' ? INCOME_RULES : RULES) {
    if (!re.test(d)) continue
    const found = cats.filter((c) => c.kind === kind && !c.archived && c.name.toLowerCase() === name.toLowerCase())
    // Prefere a subcategoria; aceita um grupo com esse nome (ex.: "Pets")
    const pick = found.find((c) => c.parent_id !== null) ?? found[0]
    return pick ? pick.id : null
  }
  return null
}
