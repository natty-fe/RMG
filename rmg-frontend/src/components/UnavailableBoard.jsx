import { CircleSlash, CupSoda, UtensilsCrossed } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { useStore } from '../lib/store'
import { dishOut } from '../lib/stock'
import { DishImage } from './FoodArt'

// For waiters: the dishes and drinks that can't be ordered right now, so they can tell guests
// before they ask. It never says why (no ingredient names or stock counts).
export default function UnavailableBoard() {
  const { t, pick } = useLang()
  const { menu, stock, settings } = useStore()
  const drinkCats = new Set((settings.categories ?? []).filter((c) => c.drink).map((c) => c.id))
  const off = menu.filter((m) => !m.archived && (!m.available || dishOut(menu, stock, m.id)))
  const groups = [
    ['food', t('na_food'), UtensilsCrossed, off.filter((m) => !drinkCats.has(m.category))],
    ['drinks', t('na_drinks'), CupSoda, off.filter((m) => drinkCats.has(m.category))],
  ].filter(([, , , items]) => items.length)

  if (!off.length)
    return (
      <div className="mt-4 flex flex-col items-center gap-2 rounded-[1rem] border border-dashed border-border bg-white p-10 text-center">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-success-soft text-success">
          <UtensilsCrossed size={20} aria-hidden="true" />
        </span>
        <p className="font-semibold">{t('na_none')}</p>
        <p className="text-sm text-muted-foreground">{t('na_none_d')}</p>
      </div>
    )

  return (
    <div className="mt-4 space-y-6">
      <p className="text-sm text-muted-foreground">{t('na_desc')}</p>
      {groups.map(([id, label, Icon, items]) => (
        <section key={id} aria-labelledby={`na-${id}`}>
          <h2 id={`na-${id}`} className="mb-2.5 flex items-center gap-2 font-bold">
            <Icon size={17} className="text-primary" aria-hidden="true" /> {label}
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">{items.length}</span>
          </h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {items.map((item) => (
              <li key={item.id} className="overflow-hidden rounded-[1rem] border border-border bg-white">
                <div className="relative aspect-[4/3] overflow-hidden bg-muted">
                  <DishImage item={item} size="h-full w-full" shape="rounded-none" className="opacity-50 grayscale" />
                  <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-muted-foreground">
                    <CircleSlash size={12} aria-hidden="true" /> {t('menu_unavailable')}
                  </span>
                </div>
                <p className="truncate px-3 py-2.5 text-sm font-semibold text-muted-foreground">{pick(item.name)}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
