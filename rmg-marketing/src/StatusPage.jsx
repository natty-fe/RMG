import { Link } from 'react-router-dom'
import { useLang } from './lib/i18n'

export default function StatusPage({ status = 404 }) {
  const { t } = useLang()
  const notFound = status === 404
  return (
    <main className="grid min-h-dvh place-items-center bg-[#f4f6f5] px-6 text-center text-[#252b29]">
      <div className="max-w-lg">
        <p className="font-display text-6xl font-bold tracking-tight text-[#173f35]" aria-label={`Error ${status}`}>{status}</p>
        <h1 className="mt-3 text-2xl font-semibold">{t(notFound ? 'error_404_title' : 'error_500_title')}</h1>
        <p className="mt-2 text-[#5b6661]">{t(notFound ? 'error_404_sub' : 'error_500_sub')}</p>
        <Link to="/" className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#173f35] px-5 font-semibold text-white hover:bg-[#24584a]">{t('error_home')}</Link>
      </div>
    </main>
  )
}
