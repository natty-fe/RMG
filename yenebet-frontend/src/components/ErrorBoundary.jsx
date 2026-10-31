import { Component } from 'react'
import { useLang } from '../lib/i18n'
import { Button } from './ui'

function Oops() {
  const { t } = useLang()
  return (
    <div className="grid min-h-dvh place-items-center px-4 text-center">
      <div className="max-w-sm">
        <h1 className="font-display text-2xl font-bold">{t('err_title')}</h1>
        <p className="mt-2 text-muted-foreground">{t('err_sub')}</p>
        <Button className="mt-6" onClick={() => window.location.reload()}>
          {t('err_reload')}
        </Button>
      </div>
    </div>
  )
}

// One screen failing shows a way back, not a blank page
export default class ErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    console.error('Gebeta:', error)
  }

  render() {
    return this.state.failed ? <Oops /> : this.props.children
  }
}
