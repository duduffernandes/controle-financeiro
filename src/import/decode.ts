/**
 * Lê bytes de um extrato como texto. Arquivos de banco antigos costumam vir em
 * Windows-1252/ISO-8859-1; os novos, em UTF-8. Nunca envia o arquivo a lugar nenhum.
 */
export function decodeText(bytes: Uint8Array): { text: string; encoding: string } {
  // BOM UTF-8
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { text: new TextDecoder('utf-8').decode(bytes.subarray(3)), encoding: 'utf-8' }
  }
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 600)).toUpperCase()
  const declared = /CHARSET:\s*(1252|8859-1|ISO-8859-1|WINDOWS-1252)/.test(head) || /ENCODING="?(ISO-8859-1|WINDOWS-1252)/.test(head)
  if (!declared) {
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' }
    } catch {
      // não é UTF-8 válido: cai para Windows-1252
    }
  }
  return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'windows-1252' }
}
