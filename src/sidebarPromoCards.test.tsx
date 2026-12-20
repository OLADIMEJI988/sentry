// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import AiUpgradeBanner from './components/AiUpgradeBanner'
import SidebarPromoCard from './components/SidebarPromoCard'
import { MonitorIcon } from './components/animatedIcons'

afterEach(cleanup)
const inRouter = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>)

describe('sidebar promo cards', () => {
  it('the Sentry AI banner keeps its copy and sends Upgrade to Billing', () => {
    inRouter(<AiUpgradeBanner />)
    const card = screen.getByRole('group', { name: 'Sentry AI' })
    expect(within(card).getByText('Unlock Sentry AI')).toBeTruthy()
    expect(within(card).getByText('Get intelligent equipment insights, maintenance assistance and AI-powered conversations when you upgrade your plan.')).toBeTruthy()
    expect(within(card).getByRole('link', { name: 'Upgrade' }).getAttribute('href')).toBe('/billing')
  })

  it('a card sends its action to its route and carries the shared fluid gradient and grain', () => {
    inRouter(<SidebarPromoCard label="Local mode" chip="This browser" title="Local mode" icon={MonitorIcon} to="/login" action="Sign in">Your data stays in this browser. Sign in to move to your account.</SidebarPromoCard>)
    const card = screen.getByRole('group', { name: 'Local mode' })
    expect(within(card).getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/login')
    expect(within(card).getByText('Your data stays in this browser. Sign in to move to your account.')).toBeTruthy()
    // The same layers the sign-up page draws, hidden from assistive tech.
    expect(card.querySelectorAll('.brand-flow i')).toHaveLength(4)
    expect(card.querySelector('.brand-grain')).not.toBeNull()
    expect(card.querySelector('.brand-flow')!.getAttribute('aria-hidden')).toBe('true')
  })
})
