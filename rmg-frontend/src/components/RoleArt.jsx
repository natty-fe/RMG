import { useLang } from '../lib/i18n'

// Line drawings of each staff role, drawn in currentColor
const drawings = {
  // Covered dish on a tray, held up by a hand
  waiter: (
    <>
      <path d="M78 34c-5-7 5-12 0-19M100 30c-5-7 5-12 0-19M122 34c-5-7 5-12 0-19" />
      <circle cx="100" cy="52" r="6" />
      <path d="M46 104c0-30 24-46 54-46s54 16 54 46" />
      <path d="M72 76c6-6 14-9 22-10" />
      <path d="M34 108h132" strokeWidth="5" />
      <path d="M64 114c8 14 28 20 46 18 14-2 24-8 28-18" />
      <path d="M110 132l8 16M90 132l-6 16" />
    </>
  ),
  // Pot on the boil with a ladle
  kitchen: (
    <>
      <path d="M78 44c-6-8 6-13 0-21M100 40c-6-8 6-13 0-21M122 44c-6-8 6-13 0-21" />
      <path d="M128 72l26-48" />
      <circle cx="156" cy="20" r="6" />
      <path d="M42 70h116" strokeWidth="5" />
      <path d="M50 76v48c0 10 8 16 18 16h64c10 0 18-6 18-16V76" />
      <path d="M50 88H34M150 88h16" />
      <path d="M64 104h20M64 118h10" />
    </>
  ),
  // A steaming cup of coffee on its saucer, beside a jebena
  barista: (
    <>
      <path d="M62 40c-5-7 5-12 0-19M80 36c-5-7 5-12 0-19M98 40c-5-7 5-12 0-19" />
      <path d="M44 58h72v34c0 18-14 30-36 30S44 110 44 92z" />
      <path d="M116 66h8c10 0 14 6 14 13s-4 13-14 13h-6" />
      <path d="M30 134h100" strokeWidth="5" />
      <path d="M152 62c-10 8-16 22-16 38 0 20 10 34 24 34s24-14 24-34c0-16-6-30-16-38" />
      <path d="M156 62V44l-6-8M168 62V48" />
    </>
  ),
  // Receipt with a stack of coins
  cashier: (
    <>
      <path d="M50 18h76v112l-9.5-8-9.5 8-9.5-8-9.5 8-9.5-8-9.5 8-9.5-8-9.5 8z" />
      <path d="M64 42h48M64 58h36M64 74h48M64 96h20M96 96h16" />
      <ellipse cx="152" cy="138" rx="22" ry="7" />
      <path d="M130 138v-10c0 4 10 7 22 7s22-3 22-7v10M130 128v-10c0-4 10-7 22-7s22 3 22 7v10" />
      <path d="M130 118c0 4 10 7 22 7s22-3 22-7" />
    </>
  ),
  // Clipboard with a checklist
  manager: (
    <>
      <rect x="52" y="24" width="96" height="124" rx="12" />
      <rect x="78" y="14" width="44" height="20" rx="6" />
      <path d="M68 62l7 7 13-14M100 62h32M68 92l7 7 13-14M100 92h32M70 122h14M100 122h32" />
    </>
  ),
}

// The sidebar's picture of whose screens these are: the role's drawing, its name and its job
export default function RoleArt({ role }) {
  const { t } = useLang()
  const known = drawings[role] ? role : 'manager'
  return (
    <figure className="rounded-[0.875rem] bg-[#e8f1ec] px-3 pb-3 pt-2 text-[#173f35]">
      <svg viewBox="0 0 200 160" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className="mx-auto h-24 w-full" aria-hidden="true">
        {drawings[known]}
      </svg>
      <figcaption className="mt-1 text-center">
        <span className="block text-sm font-semibold">{t(`role_${known}`)}</span>
        <span className="block text-xs text-[#173f35]/75">{t(`board_role_${known}`)}</span>
      </figcaption>
    </figure>
  )
}
