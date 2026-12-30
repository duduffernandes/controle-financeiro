import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { SectionTabs, pickTab } from './SectionTabs'

const TABS = [{ id: 'a', label: 'Primeira' }, { id: 'b', label: 'Segunda', badge: 5 }] as const

describe('pickTab', () => {
  it('usa a aba da URL quando existe e a padrão quando não', () => {
    expect(pickTab(TABS, 'b', 'a')).toBe('b')
    expect(pickTab(TABS, 'x', 'a')).toBe('a')
    expect(pickTab(TABS, null, 'a')).toBe('a')
  })
})

describe('SectionTabs', () => {
  it('marca a aba ativa, mostra o número e avisa a troca', () => {
    const onChange = vi.fn()
    render(<SectionTabs label="Seções" tabs={TABS} value="a" onChange={onChange} />)
    expect(screen.getByRole('navigation', { name: 'Seções' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Primeira' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Segunda (5)' })).not.toHaveAttribute('aria-current')
    fireEvent.click(screen.getByRole('button', { name: 'Segunda (5)' }))
    expect(onChange).toHaveBeenCalledWith('b')
  })
})
