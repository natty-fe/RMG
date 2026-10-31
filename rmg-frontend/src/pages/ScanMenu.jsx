import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { QrCode } from 'lucide-react'
import Mesob from '../components/Mesob'
import { Stage } from './TableWelcome'
import { useLang } from '../lib/i18n'
import { useStore } from '../lib/store'
import { backendOn } from '../lib/odoo'
import { demoRestaurantId } from '../lib/data'

const STEPS = ['scan_step1', 'scan_step2', 'scan_step3']

// Where the table menu starts. A printed QR code goes straight to its table's welcome; this page
// explains the code to anyone who arrives without one, and in the demo stands in for scanning.
export default function ScanMenu() {
  const { t } = useLang()
  const { tables } = useStore()
  // With the backend a table can only be opened from its own QR code, which holds the table's secret
  const tryTables = backendOn ? [] : tables.filter((x) => x.service !== 'out')

  return (
    <Stage>
      <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 120, damping: 16 }} className="w-full max-w-[11rem]">
        <Mesob>
          <QrCode size={44} aria-hidden="true" />
        </Mesob>
      </motion.div>

      <h1 className="mt-6 text-balance font-display text-3xl font-bold leading-tight">{t('scan_title')}</h1>
      <p className="mt-2 text-white/75">{t('scan_sub')}</p>

      <ol className="mt-6 w-full space-y-2 text-left">
        {STEPS.map((key, i) => (
          <li key={key} className="flex items-center gap-3 rounded-2xl bg-white/10 px-3 py-2.5">
            <span className="tabular grid h-8 w-8 shrink-0 place-items-center rounded-full bg-amber-400 font-bold text-[#2b0a0a]">{i + 1}</span>
            <span className="font-semibold">{t(key)}</span>
          </li>
        ))}
      </ol>

      {tryTables.length > 0 && (
        <section className="mt-7 w-full">
          <h2 className="font-semibold text-amber-300">{t('scan_try')}</h2>
          <ul className="mt-3 grid grid-cols-4 gap-2">
            {tryTables.map((x) => (
              <li key={x.id}>
                <Link
                  to={`/order/${demoRestaurantId}/${x.id}`}
                  aria-label={`${t('menu_table')} ${x.name}`}
                  className="tabular grid min-h-12 place-items-center rounded-2xl bg-white/10 font-display text-xl font-bold hover:bg-white/20"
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
