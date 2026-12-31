import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { DeQuem, type DeQuemValue } from './DeQuem'

const PEOPLE = [{ id: 'mae', name: 'Mãe Exemplo', color: 'pink', archived: false }, { id: 'irma', name: 'Irmã Exemplo', color: 'teal', archived: false }]

function Harness({ amount = 23000, scope = 'personal' as 'personal' | 'household', onChange = vi.fn() }) {
  const [v, setV] = useState<DeQuemValue>({ personId: null, personCents: null })
  return <DeQuem value={v} amountCents={amount} scope={scope} people={PEOPLE} onChange={(x) => { setV(x); onChange(x) }} />
}

describe('DeQuem', () => {
  it('mostra Meu e as pessoas; Meu vem marcado', () => {
    render(<Harness />)
    expect(screen.getByRole('radio', { name: 'Meu' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Mãe Exemplo' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('radio', { name: 'Irmã Exemplo' })).toBeInTheDocument()
  })
  it('escolher uma pessoa marca o valor todo; "Só uma parte" mostra o campo', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Mãe Exemplo' }))
    expect(onChange).toHaveBeenLastCalledWith({ personId: 'mae', personCents: null })
    expect(screen.queryByLabelText('Parte da Mãe Exemplo')).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Só uma parte' }))
    fireEvent.change(screen.getByLabelText('Parte da Mãe Exemplo'), { target: { value: '80,00' } })
    expect(onChange).toHaveBeenLastCalledWith({ personId: 'mae', personCents: 8000 })
  })
  it('parte acima do valor fica limitada ao valor, com aviso', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Mãe Exemplo' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Só uma parte' }))
    fireEvent.change(screen.getByLabelText('Parte da Mãe Exemplo'), { target: { value: '300,00' } })
    expect(onChange).toHaveBeenLastCalledWith({ personId: 'mae', personCents: 23000 })
    expect(screen.getByText('No máximo R$ 230,00')).toBeInTheDocument()
  })
  it('"Metade" preenche 50% (centavo ímpar fica comigo)', () => {
    const onChange = vi.fn()
    render(<Harness amount={23001} onChange={onChange} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Mãe Exemplo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Metade da Mãe Exemplo' }))
    expect(onChange).toHaveBeenLastCalledWith({ personId: 'mae', personCents: 11500 })
    expect(screen.getByLabelText('Parte da Mãe Exemplo')).toHaveValue('115,00')
  })
  it('gasto da Casa não mostra nada', () => {
    const { container } = render(<Harness scope="household" />)
    expect(container).toBeEmptyDOMElement()
  })
})
