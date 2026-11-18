import { Component } from 'react'
import { Button } from './ui'

function Oops({ onRetry }) {
  return (
    <div className="grid min-h-dvh place-items-center px-4 text-center">
      <div className="max-w-sm">
        <p className="font-display text-6xl font-bold tracking-tight text-primary" aria-label="500">500</p>
        <h1 className="mt-2 font-display text-2xl font-bold">{t('err_title')}</h1>
        <p className="mt-2 text-muted-foreground">{t('err_sub')}</p>
        <Button className="mt-6" onClick={onRetry}>
          {t('err_retry') || t('err_reload')}
        </Button>
      </div>
    </div>
  )
}

// One screen failing shows a way back, not a blank page
export default class ErrorBoundary extends Component {
  state = { failed: false, error: null, componentStack: '' }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error, info) {
    this.setState({ error, componentStack: info?.componentStack ?? '' })
    console.error('RMG route error:', { path: window.location.pathname, error, componentStack: info?.componentStack })
  }

  render() {
    return this.state.failed ? <Oops onRetry={this.props.onRetry ?? (() => this.setState({ failed: false }))} /> : this.props.children
  }
}
