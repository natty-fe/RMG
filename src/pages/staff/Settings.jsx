import { useRef } from 'react'
import { motion } from 'framer-motion'
import { Camera, Trash2, Building2, Lock, Clock, Wallet, Smartphone, HandCoins, Banknote, Type, Vibrate, Languages } from 'lucide-react'
import { Button, LangToggle } from '../../components/ui'
import Avatar from '../../components/Avatar'
import { useLang } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { usePrefs } from '../../lib/prefs'
import { getSession } from '../../lib/session'
import { PageHeader } from '../../components/StaffChrome'
import { toSquareJpeg } from '../../lib/image'
import { TaxSettingsCard, ReceiptQueue } from './TaxReceipts'

function Switch({ checked, onChange, icon: Icon, label, desc, disabled }) {
  return (
    <div className="flex items-center gap-3 py-3">
      {Icon && (
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
          <Icon size={18} aria-hidden="true" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{label}</p>
        {desc && <p className="text-sm text-muted-foreground">{desc}</p>}
      </div>
      <button
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="grid h-11 w-16 shrink-0 cursor-pointer place-items-center disabled:cursor-not-allowed disabled:opacity-60"
      >
        {/* The visible track is smaller than the 44px tap area around it */}
        <span className={`relative h-8 w-14 rounded-full transition-colors duration-200 ${checked ? 'bg-success' : 'bg-stone-300'}`}>
          <motion.span
            className="absolute top-1 h-6 w-6 rounded-full bg-white shadow"
            animate={{ left: checked ? 28 : 4 }}
            transition={{ type: 'spring', stiffness: 500, damping: 32 }}
          />
        </span>
      </button>
    </div>
  )
}

function Card({ title, children }) {
  return (
    <section className="clay p-4 sm:p-5">
      <h2 className="font-bold">{title}</h2>
      <div className="mt-1 divide-y divide-border">{children}</div>
    </section>
  )
}

export default function Settings() {
  const { t } = useLang()
  const { profiles, setPhoto, settings, updateSetting } = useStore()
  const [prefs, setPref] = usePrefs()
  const session = getSession()
  const isManager = session.roles.includes('manager')
  const fileRef = useRef(null)
  const hasPhoto = Boolean(profiles?.[session.id]?.photo)

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title={t('app_settings')} desc={isManager ? t('set_desc_mgr') : t('set_desc')} />

      <section className="flex flex-col items-center gap-4 clay p-5 text-center sm:flex-row sm:text-left">
        <Avatar staffId={session.id} name={session.name} size={88} />
        <div className="min-w-0 flex-1">
          <p className="font-display text-xl font-bold">{session.name}</p>
          <p className="text-muted-foreground">
            <span className="font-mono text-sm">{session.id}</span> · {session.roles.map((r) => t(`role_${r}`)).join(', ')}
          </p>
          <p className="mt-1 flex items-center justify-center gap-1.5 text-sm text-muted-foreground sm:justify-start">
            <Building2 size={14} aria-hidden="true" /> {session.branch}
          </p>
          {session.roles.includes('waiter') && <p className="mt-2 text-sm text-info">{t('set_photo_guests')}</p>}
        </div>
        <div className="flex w-full gap-2 sm:w-auto sm:flex-col">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="user"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              if (file) setPhoto(session.id, await toSquareJpeg(file))
              e.target.value = ''
            }}
          />
          <Button variant="secondary" className="flex-1" onClick={() => fileRef.current.click()}>
            <Camera size={17} aria-hidden="true" /> {hasPhoto ? t('set_photo_change') : t('set_photo_add')}
          </Button>
          {hasPhoto && (
            <Button variant="ghost" className="flex-1" onClick={() => setPhoto(session.id, null)}>
              <Trash2 size={17} aria-hidden="true" /> {t('set_photo_remove')}
            </Button>
          )}
        </div>
      </section>

      <Card title={t('set_device')}>
        <div className="flex items-center gap-3 py-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
            <Languages size={18} aria-hidden="true" />
          </span>
          <p className="flex-1 font-semibold">{t('set_language')}</p>
          <LangToggle />
        </div>
        <Switch icon={Type} label={t('set_large_text')} desc={t('set_large_text_d')} checked={prefs.largeText} onChange={(v) => setPref('largeText', v)} />
        <Switch icon={Vibrate} label={t('set_vibrate')} desc={t('set_vibrate_d')} checked={prefs.vibrate} onChange={(v) => setPref('vibrate', v)} />
      </Card>

      {isManager && (
        <>
          <TaxSettingsCard />
          <ReceiptQueue canCancel />

          <Card title={t('set_payments')}>
            <Switch icon={Banknote} label={t('set_cash')} checked={settings.cash} onChange={(v) => updateSetting('cash', v)} />
            <Switch icon={Wallet} label={t('set_digital')} desc={t('set_digital_d')} checked={settings.digital} onChange={(v) => updateSetting('digital', v)} />
            <Switch icon={Smartphone} label={t('set_guest_pay')} desc={t('set_guest_pay_d')} checked={settings.guestPay} onChange={(v) => updateSetting('guestPay', v)} />
            <Switch icon={HandCoins} label={t('set_guest_call')} desc={t('set_guest_call_d')} checked={settings.guestCall} onChange={(v) => updateSetting('guestCall', v)} />
          </Card>

          <Card title={t('set_orders')}>
            <Switch icon={Lock} label={t('set_kitchen_accept')} desc={t('set_kitchen_accept_d')} checked disabled onChange={() => {}} />
            <div className="flex items-center gap-3 py-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
                <Clock size={18} aria-hidden="true" />
              </span>
              <label htmlFor="cancel-min" className="min-w-0 flex-1">
                <span className="block font-semibold">{t('set_cancel')}</span>
                <span className="block text-sm text-muted-foreground">{t('set_cancel_d')}</span>
              </label>
              <span className="flex shrink-0 items-center gap-2">
                <input
                  id="cancel-min"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={60}
                  value={settings.cancelMinutes}
                  onChange={(e) => updateSetting('cancelMinutes', Math.max(0, Math.min(60, Number(e.target.value) || 0)))}
                  className="tabular clay-inset h-11 w-16 rounded-xl border-0 px-2 text-center font-semibold outline-none focus:ring-4 focus:ring-primary/15"
                />
                <span className="text-sm text-muted-foreground">{t('minutes')}</span>
              </span>
            </div>
          </Card>
          <p className="px-1 text-sm text-muted-foreground">{t('set_saved_note')}</p>
        </>
      )}
    </div>
  )
}
