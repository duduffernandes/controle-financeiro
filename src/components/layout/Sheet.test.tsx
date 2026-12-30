import { describe, expect, it, vi, beforeAll } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Sheet } from './Sheet'

beforeAll(() => {
  // jsdom não implementa showModal/close
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open'); this.dispatchEvent(new Event('close')) }
})

describe('Sheet', () => {
  it('abre com título e fecha no botão ✕ avisando quem abriu', () => {
    const onClose = vi.fn()
    render(<Sheet open title="Filtros" onClose={onClose}><p>conteúdo</p></Sheet>)
    expect(screen.getByRole('dialog', { name: 'Filtros' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(onClose).toHaveBeenCalled()
  })
  it('fechada não mostra o conteúdo', () => {
    render(<Sheet open={false} title="Filtros" onClose={() => {}}><p>conteúdo</p></Sheet>)
    expect(screen.queryByText('conteúdo')).not.toBeInTheDocument()
  })
})
