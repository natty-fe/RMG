import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { showingAds } from '../lib/platform'

const EVERY = 7000

// The adverts an admin set for guests. With none showing, nothing is shown.
export default function AdBanner() {
  const { t, pick } = useLang()
  const [ads, setAds] = useState([])
  const [i, setI] = useState(0)
  useEffect(() => {
    showingAds().then(setAds).catch(() => null)
  }, [])
  useEffect(() => {
    if (ads.length < 2) return
    const id = setInterval(() => setI((n) => n + 1), EVERY)
    return () => clearInterval(id)
  }, [ads.length])
  if (!ads.length) return null
  const shown = i % ads.length
  const box = 'clay flex h-full flex-col overflow-hidden sm:flex-row'
  // Every advert sits in the same grid cell, so the banner is as tall as the tallest one and
  // nothing below it moves when the next advert turns up
  return (
    <section aria-label={t('ad_label')} className="mx-auto max-w-6xl px-4 pb-10 sm:px-6">
      <div className="grid">
        {ads.map((ad, n) => {
          const inner = (
            <>
              {ad.image && <img src={ad.image} alt="" loading="lazy" decoding="async" className="h-28 w-full object-cover sm:h-auto sm:w-48" />}
              <span className="flex min-w-0 flex-1 flex-col justify-center p-4">
                <span className="text-xs font-bold uppercase tracking-wider text-accent">{t('ad_label')}</span>
                <span className="mt-0.5 break-words font-display text-xl font-bold">{pick(ad.title)}</span>
                {pick(ad.body) && <span className="mt-0.5 break-words text-muted-foreground">{pick(ad.body)}</span>}
              </span>
              {ad.link && <ArrowRight size={20} className="mr-4 hidden shrink-0 self-center text-primary sm:block" aria-hidden="true" />}
            </>
          )
          return (
            <div key={ad.id ?? n} className={`[grid-area:1/1] ${n === shown ? '' : 'invisible'}`} aria-hidden={n === shown ? undefined : true}>
              {!ad.link ? <div className={box}>{inner}</div> : ad.link.startsWith('/') ? <Link to={ad.link} className={box}>{inner}</Link> : <a href={ad.link} target="_blank" rel="noopener noreferrer sponsored" className={box}>{inner}</a>}
            </div>
          )
        })}
      </div>
    </section>
  )
}
