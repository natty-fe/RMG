import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Camera, Trash2, Building2, Lock, Clock, Wallet, Smartphone, HandCoins, Banknote, Type, Vibrate, Languages, Volume2, Printer, CalendarDays, Store, ShoppingBag, ShieldCheck, Tablet, KeyRound } from 'lucide-react'
import { Button, LangToggle } from '../../components/ui'
import Avatar from '../../components/Avatar'
import { useLang } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { usePrefs } from '../../lib/prefs'
import { getSession } from '../../lib/session'
import { PageHeader } from '../../components/StaffChrome'
import { toSquareWebp } from '../../lib/image'
import { TaxSettingsCard, ReceiptQueue } from './TaxReceipts'
import BranchSetup, { RestaurantProfile } from './BranchSetup'
import AccountCard from '../../components/AccountCard'
import { backendOn, deviceToken, setPin, trustDevice, untrustDevice, verifyReceipts } from '../../lib/odoo'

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

function Choice({ icon: Icon, label, value, options, onChange }) {
  return (
    <label className="flex items-center gap-3 py-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
        <Icon size={18} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 font-semibold">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="h-11 clay-sm rounded-lg px-2 font-semibold">
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}

// A short sign-in for shared tablets
function PinCard() {
  const { t } = useLang()
  const [pin, setValue] = useState('')
  const [note, setNote] = useState(null)
  return (
    <Card title={t('set_pin')}>
      <form
        className="flex flex-wrap items-center gap-3 py-3"
        onSubmit={async (e) => {
          e.preventDefault()
          try {
            await setPin(pin)
            setNote(t('set_pin_saved'))
            setValue('')
          } catch (err) {
            setNote(err.message)
          }
        }}
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
          <KeyRound size={18} aria-hidden="true" />
        </span>
        <span className="min-w-40 flex-1 text-sm text-muted-foreground">{t('set_pin_d')}</span>
        <input
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          maxLength={6}
          aria-label={t('set_pin')}
          value={pin}
          onChange={(e) => (setValue(e.target.value.replace(/\D/g, '')), setNote(null))}
          className="clay-inset h-11 w-24 rounded-xl border-0 text-center font-semibold outline-none focus:ring-4 focus:ring-primary/15"
        />
        <Button size="sm" type="submit" disabled={pin.length !== 4 && pin.length !== 6}>
          {t('set_pin_save')}
        </Button>
        {note && (
          <p role="status" className="w-full text-sm font-semibold">
            {note}
          </p>
        )}
      </form>
    </Card>
  )
}

function SecurityCard() {
  const { t } = useLang()
  const [trusted, setTrusted] = useState(Boolean(deviceToken()))
  const [check, setCheck] = useState(null)
  const [note, setNote] = useState(null)
  return (
    <Card title={t('set_security')}>
      <div className="flex flex-wrap items-center gap-3 py-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
          <Tablet size={18} aria-hidden="true" />
        </span>
        <div className="min-w-40 flex-1">
          <p className="font-semibold">{t('set_trust')}</p>
          <p className="text-sm text-muted-foreground">{trusted ? t('set_trust_done') : t('set_trust_d')}</p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={async () => {
            try {
              if (trusted) untrustDevice()
              else await trustDevice(navigator.platform)
              setTrusted(!trusted)
            } catch (e) {
              setNote(e.message)
            }
          }}
        >
          {trusted ? t('set_trust_off') : t('set_trust_on')}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-3 py-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
          <ShieldCheck size={18} aria-hidden="true" />
        </span>
        <div className="min-w-40 flex-1">
          <p className="font-semibold">{t('set_verify')}</p>
          <p className="text-sm text-muted-foreground">
            {!check ? t('set_verify_d') : check.ok ? t('set_verify_ok').replace('{n}', check.checked) : `${t('set_verify_bad')} ${check.problems.map((p) => p.number).join(', ')}`}
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => verifyReceipts().then(setCheck).catch((e) => setNote(e.message))}>
          {t('set_verify')}
        </Button>
      </div>
      {note && (
        <p role="alert" className="py-2 text-sm font-semibold text-primary">
          {note}
        </p>
      )}
    </Card>
  )
}

export default function Settings() {
  const { t } = useLang()
  const location = useLocation()
  const { profiles, setPhoto, settings, updateSetting } = useStore()
  const [prefs, setPref] = usePrefs()
  const session = getSession()
  const isManager = session.roles.includes('manager')
  const fileRef = useRef(null)
  const [photoError, setPhotoError] = useState('')
  const ownProfile = profiles?.[session.id]
  const currentPhoto = ownProfile && Object.hasOwn(ownProfile, 'photo') ? ownProfile.photo : session.photo
  const hasPhoto = Boolean(currentPhoto)

  useEffect(() => {
    if (location.hash !== '#restaurant-profile') return
    document.getElementById('restaurant-profile')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [location.hash])

  return (
    <div className="space-y-5 [&>*]:max-w-3xl">
      <PageHeader title={t('app_settings')} desc={isManager ? t('set_desc_mgr') : t('set_desc')} />

      {isManager && <SectionHeading title={t('set_personal_profile')} desc={t('set_personal_profile_d')} />}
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
        </div>
        <div className="w-full shrink-0 sm:w-52">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="user"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              if (file) {
                setPhotoError('')
                try {
                  await setPhoto(session.id, await toSquareWebp(file))
                } catch (error) {
                  setPhotoError(error.message || t('acc_failed'))
                }
              }
              e.target.value = ''
            }}
          />
          <Button variant="secondary" className="w-full" onClick={() => fileRef.current?.click()}>
            <Camera size={17} aria-hidden="true" /> {hasPhoto ? t('set_photo_change') : t('set_photo_add')}
          </Button>
          {hasPhoto && (
            <Button variant="ghost" className="mt-2 w-full" onClick={async () => {
              setPhotoError('')
              try { await setPhoto(session.id, null) } catch (error) { setPhotoError(error.message || t('acc_failed')) }
            }}>
              <Trash2 size={17} aria-hidden="true" /> {t('set_photo_remove')}
            </Button>
          )}
          <div className="min-h-12 pt-2">
            {photoError && <p role="alert" className="text-left text-sm font-semibold">{photoError}</p>}
          </div>
        </div>
      </section>

      <AccountCard />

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
        <Switch icon={Volume2} label={t('set_sound')} desc={t('set_sound_d')} checked={prefs.sound} onChange={(v) => setPref('sound', v)} />
        {(session.roles.includes('kitchen') || session.roles.includes('barista')) && <Switch icon={Printer} label={t('set_autoprint')} desc={t('set_autoprint_d')} checked={prefs.autoPrint} onChange={(v) => setPref('autoPrint', v)} />}
        <Choice
          icon={CalendarDays}
          label={t('set_calendar')}
          value={prefs.calendar === 'gregorian' ? 'gregorian' : 'ethiopian'}
          onChange={(v) => setPref('calendar', v)}
          options={[['ethiopian', t('set_cal_eth')], ['gregorian', t('set_cal_greg')]]}
        />
        <Choice icon={Clock} label={t('set_clock')} value={prefs.clock} onChange={(v) => setPref('clock', v)} options={[['24h', t('set_clock_24')], ['ethiopian', t('set_clock_eth')]]} />
      </Card>

      {backendOn && <PinCard />}

      {isManager && (
        <>
          <section id="restaurant-profile" className="scroll-mt-4 space-y-3">
            <SectionHeading title={t('set_restaurant_profile')} desc={t('set_restaurant_profile_d')} />
            <RestaurantProfile />
          </section>

          <SectionHeading title={t('set_restaurant_operations')} desc={t('set_restaurant_operations_d')} />
          <TaxSettingsCard />
          <ReceiptQueue canCancel />
          {backendOn && <SecurityCard />}

          <Card title={t('set_payments')}>
            <Switch icon={Banknote} label={t('set_cash')} checked={settings.cash} onChange={(v) => updateSetting('cash', v)} />
            <Switch icon={Wallet} label={t('set_digital')} desc={t('set_digital_d')} checked={settings.digital} onChange={(v) => updateSetting('digital', v)} />
            <Switch icon={Smartphone} label={t('set_guest_pay')} desc={t('set_guest_pay_d')} checked={settings.guestPay} onChange={(v) => updateSetting('guestPay', v)} />
            <Switch icon={HandCoins} label={t('set_guest_call')} desc={t('set_guest_call_d')} checked={settings.guestCall} onChange={(v) => updateSetting('guestCall', v)} />
          </Card>

          <Card title={t('set_orders')}>
            <Switch icon={Store} label={t('set_open')} desc={t('set_open_d')} checked={settings.open} onChange={(v) => updateSetting('open', v)} />
            <Switch icon={ShoppingBag} label={t('set_takeaway')} desc={t('set_takeaway_d')} checked={settings.takeaway} onChange={(v) => updateSetting('takeaway', v)} />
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
          <BranchSetup />
          {backendOn && <p className="px-1 text-sm text-muted-foreground">{t('set_saved_note')}</p>}
        </>
      )}
    </div>
  )
}

function SectionHeading({ title, desc }) {
  return (
    <div className="border-b border-border pb-2 pt-2">
      <h2 className="font-display text-lg font-bold text-foreground">{title}</h2>
      <p className="mt-0.5 text-sm text-muted-foreground">{desc}</p>
    </div>
  )
}
