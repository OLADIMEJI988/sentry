import { Component, type ReactNode } from 'react'
import { ErrorState } from './ui'
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? <ErrorState /> : this.props.children }
}
