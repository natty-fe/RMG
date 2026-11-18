import { Component } from 'react'
import { useLang } from '../lib/i18n'
import { Button } from './ui'

function Oops({ onRetry, onCopyDetails, copied }) {
  const { t } = useLang()
  return (
    <div className="grid min-h-dvh place-items-center px-4 text-center">
      <div className="max-w-sm">
        <p className="font-display text-6xl font-bold tracking-tight text-primary" aria-label="500">500</p>
        <h1 className="mt-2 font-display text-2xl font-bold">{t('err_title')}</h1>
        <p className="mt-2 text-muted-foreground">{t('err_sub')}</p>
        <Button className="mt-6" onClick={onRetry}>
          {t('err_retry') || t('err_reload')}
        </Button>
        <button type="button" onClick={onCopyDetails} className="mx-auto mt-3 block min-h-11 cursor-pointer px-3 text-sm font-semibold text-muted-foreground underline underline-offset-4">
          {copied ? 'Error details copied' : 'Copy error details'}
        </button>
      </div>
    </div>
  )
}

// One screen failing shows a way back, not a blank page
export default class ErrorBoundary extends Component {
  state = { failed: false, error: null, componentStack: '', copied: false }

  static getDerivedStateFromError() {
    return { failed: true, copied: false }
  }

  componentDidCatch(error, info) {
    this.setState({ error, componentStack: info?.componentStack ?? '' })
    console.error('RMG route error:', { path: window.location.pathname, error, componentStack: info?.componentStack })
  }

  copyDetails = async () => {
    const { error, componentStack } = this.state
    const details = [
      `Page: ${window.location.pathname}`,
      `Error: ${error?.name ?? 'Error'}: ${error?.message ?? 'Unknown render error'}`,
      componentStack ? `Component stack:${componentStack}` : '',
    ].filter(Boolean).join('\n')
    try {
      await navigator.clipboard.writeText(details)
      this.setState({ copied: true })
    } catch {
      // Clipboard access may be unavailable in an embedded browser. Keep a selectable
      // text fallback so mobile users can still copy the diagnostic without dev tools.
      window.prompt('Copy these error details and send them to support:', details)
    }
  }

  render() {
    return this.state.failed ? <Oops onRetry={this.props.onRetry ?? (() => this.setState({ failed: false }))} onCopyDetails={this.copyDetails} copied={this.state.copied} /> : this.props.children
  }
}
