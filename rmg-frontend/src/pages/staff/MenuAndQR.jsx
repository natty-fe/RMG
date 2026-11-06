import { useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { UtensilsCrossed, QrCode, AlertTriangle } from 'lucide-react'
import { useLang } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { dishOut } from '../../lib/stock'
import { PageHeader } from '../../components/StaffChrome'
import MenuEditor from './MenuEditor'
import TablesQR from './TablesQR'

// The manager's menu and table-QR tools, one tab each (?tab=qr opens the tables)
export default function MenuAndQR() {
  const { t } = useLang()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'qr' ? 'qr' : 'menu'
  const { menu, stock, tables } = useStore()
  const out = menu.filter((m) => dishOut(menu, stock, m.id)).length

  return (
    <div>
      <div className="print:hidden">
        <PageHeader
          title={t('f_menu_t')}
          desc={t('menu_page_desc')}
          stats={[
            { label: t('menu_tab'), value: menu.length, icon: UtensilsCrossed },
            { label: t('stock_out'), value: out, alert: out > 0, icon: AlertTriangle },
            { label: t('dine_tables'), value: tables.length, icon: QrCode },
          ]}
        />
      </div>
      <div role="tablist" className="clay-inset inline-flex rounded-2xl p-1 print:hidden">
        {[
          ['menu', t('menu_tab'), UtensilsCrossed],
          ['qr', t('qr_tab'), QrCode],
        ].map(([id, label, Icon]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setParams(id === 'qr' ? { tab: 'qr' } : {}, { replace: true })}
            className={`relative flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-5 text-sm font-bold ${tab === id ? 'text-foreground' : 'text-muted-foreground'}`}
          >
            {tab === id && <motion.span layoutId="menu-qr-tab" className="clay-sm absolute inset-0 rounded-xl" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
            <Icon size={16} className="relative" aria-hidden="true" />
            <span className="relative">{label}</span>
          </button>
        ))}
      </div>
      <div className="mt-6">{tab === 'menu' ? <MenuEditor /> : <TablesQR embedded />}</div>
    </div>
  )
}
