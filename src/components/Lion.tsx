/** Logo do app: o leão (desenho próprio). Só logo: não reage aos dados. */
export function Lion({ size = 40, decorative = false }: { size?: number; decorative?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className="shrink-0"
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': 'Leão, logo do Controle Financeiro' })}>
      <path d="M32.0 10.0 A6.6 6.6 0 0 1 43.0 12.9 A6.6 6.6 0 0 1 51.1 21.0 A6.6 6.6 0 0 1 54.0 32.0 A6.6 6.6 0 0 1 51.1 43.0 A6.6 6.6 0 0 1 43.0 51.1 A6.6 6.6 0 0 1 32.0 54.0 A6.6 6.6 0 0 1 21.0 51.1 A6.6 6.6 0 0 1 12.9 43.0 A6.6 6.6 0 0 1 10.0 32.0 A6.6 6.6 0 0 1 12.9 21.0 A6.6 6.6 0 0 1 21.0 12.9 A6.6 6.6 0 0 1 32.0 10.0Z" fill="#F2A93B" /><circle cx="21" cy="21" r="5" fill="#FFE2A8" stroke="#0F1B2D" strokeWidth="1.5" /><circle cx="43" cy="21" r="5" fill="#FFE2A8" stroke="#0F1B2D" strokeWidth="1.5" /><circle cx="32" cy="34" r="15" fill="#FFE2A8" /><circle cx="26.5" cy="31" r="2.1" fill="#0F1B2D" /><circle cx="37.5" cy="31" r="2.1" fill="#0F1B2D" /><path d="M29 36.5h6l-3 3.4z" fill="#0F1B2D" /><path d="M32 40v2M28 43.2c1.8 1.4 6.2 1.4 8 0" fill="none" stroke="#0F1B2D" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}
