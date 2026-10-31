import { Link } from 'react-router-dom'
import { Button } from '../components/ui'
import { useLang } from '../lib/i18n'

export default function NotFound() {
  const { t } = useLang()
  return (
    <div className="grid min-h-dvh place-items-center px-4 text-center">
      <div className="max-w-sm">
        <h1 className="font-display text-2xl font-bold">{t('nf_title')}</h1>
        <p className="mt-2 text-muted-foreground">{t('nf_sub')}</p>
        <Button as={Link} to="/" className="mt-6">
          {t('nf_home')}
        </Button>
      </div>
    </div>
  )
}
