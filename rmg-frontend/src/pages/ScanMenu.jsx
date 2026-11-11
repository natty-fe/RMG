import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { QrCode } from 'lucide-react'
import { Stage } from './TableWelcome'
import { useLang } from '../lib/i18n'
import { useStore } from '../lib/store'
import { backendOn } from '../lib/odoo'
import { demoRestaurantId } from '../lib/data'
import { prefetch } from '../routes/prefetch'

const STEPS = ['scan_step1', 'scan_step2', 'scan_step3']

// Where the table menu starts. A printed QR code goes straight to its table's welcome; this page
// explains the code to anyone who arrives without one, and in the demo stands in for scanning.
export default function ScanMenu() {
  const { t } = useLang()
  const { tables } = useStore()
  const navigate = useNavigate()
  // With the backend a table can only be opened from its own QR code, which holds the table's secret
  const tryTables = backendOn ? [] : tables.filter((x) => x.service !== 'out')
  useEffect(() => {
    // Some hosted copies of the QR app still use HashRouter. If a direct table URL is rewritten to
    // the scan page, carry its path and secret into the hash route instead of leaving guests here.
    if (/^\/order\/[\w-]+\/[\w-]+\/?$/.test(window.location.pathname)) {
      navigate(`${window.location.pathname.replace(/\/$/, '')}${window.location.search}`, { replace: true })
      return
    }
    return prefetch(() => import('./RestaurantOrder'))
  }, [navigate])

  return (
    <Stage>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }} className="mt-8 grid h-16 w-16 place-items-center rounded-xl bg-primary text-white">
        <QrCode size={30} aria-hidden="true" />
      </motion.div>

      <h1 className="mt-6 text-balance font-display text-3xl font-bold leading-tight">{t('scan_title')}</h1>
      <p className="mt-2 text-muted-foreground">{t('scan_sub')}</p>

      <ol className="mt-6 w-full space-y-2 text-left">
        {STEPS.map((key, i) => (
          <li key={key} className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5">
            <span className="tabular grid h-8 w-8 shrink-0 place-items-center rounded-full bg-muted font-bold text-foreground">{i + 1}</span>
            <span className="font-semibold">{t(key)}</span>
          </li>
        ))}
      </ol>

      {tryTables.length > 0 && (
        <section className="mt-7 w-full">
          <h2 className="font-semibold text-foreground">{t('scan_try')}</h2>
          <ul className="mt-3 grid grid-cols-4 gap-2">
            {tryTables.map((x) => (
              <li key={x.id}>
                <Link
                  to={`/order/${demoRestaurantId}/${x.id}`}
                  aria-label={`${t('menu_table')} ${x.name}`}
                  className="tabular grid min-h-12 place-items-center rounded-xl border border-border bg-card text-xl font-bold hover:bg-muted"
                >
                  {x.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

    </Stage>
  )
}
