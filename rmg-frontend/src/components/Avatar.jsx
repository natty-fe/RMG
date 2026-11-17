import { useId } from 'react'
import { useStore } from '../lib/store'
import { demoStaffIds, getSession } from '../lib/session'

// Role colours for the avatar background (matches the role theme)
const roleBg = {
  waiter: ['#0284c7', '#22d3ee'],
  kitchen: ['#f59e0b', '#ea580c'],
  barista: ['#92400e', '#d97706'],
  cashier: ['#059669', '#14b8a6'],
  manager: ['#be123c', '#a21caf'],
}

// What each role wears
function Outfit({ role, skin }) {
  if (role === 'kitchen')
    return (
      <>
        <path d="M14 96c2-17 15-27 34-27s32 10 34 27z" fill="#ffffff" />
        <path d="M40 70 L48 80 L56 70z" fill="#dc2626" />
        {[78, 86].map((y) => [42, 54].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.8" fill="#cbd5e1" />))}
      </>
    )
  if (role === 'barista')
    return (
      <>
        <path d="M14 96c2-17 15-27 34-27s32 10 34 27z" fill="#292524" />
        <path d="M34 74h28v22H34z" fill="#78350f" />
        <path d="M34 74 L30 70 M62 74 L66 70" stroke="#78350f" strokeWidth="3" strokeLinecap="round" />
        <rect x="42" y="82" width="12" height="7" rx="1.5" fill="#fef3c7" />
      </>
    )
  if (role === 'waiter')
    return (
      <>
        <path d="M14 96c2-17 15-27 34-27s32 10 34 27z" fill="#111827" />
        <path d="M38 70 L48 96 L58 70z" fill="#ffffff" />
        <path d="M41 72 L48 76 L41 80z M55 72 L48 76 L55 80z" fill="#dc2626" />
        <circle cx="48" cy="76" r="2" fill="#991b1b" />
      </>
    )
  if (role === 'cashier')
    return (
      <>
        <path d="M14 96c2-17 15-27 34-27s32 10 34 27z" fill="#047857" />
        <path d="M40 69 L48 78 L56 69z" fill={skin} />
        <rect x="56" y="80" width="10" height="9" rx="2" fill="#065f46" />
        <rect x="59" y="74" width="2.5" height="10" rx="1" fill="#fbbf24" />
      </>
    )
  // manager
  return (
    <>
      <path d="M14 96c2-17 15-27 34-27s32 10 34 27z" fill="#1f2937" />
      <path d="M39 70 L48 96 L57 70z" fill="#ffffff" />
      <path d="M46 73 L50 73 L52 92 L48 96 L44 92z" fill="#be123c" />
      <path d="M39 70 L44 88 L36 76z M57 70 L52 88 L60 76z" fill="#374151" />
    </>
  )
}

// A staff member's uploaded photo, or an illustrated portrait in their role's colours and clothes
export default function Avatar({ staffId, name, size = 40, className = '', shape = 'circle', profile: profileOverride }) {
  const { profiles } = useStore()
  const gid = useId().replace(/:/g, '')
  const session = getSession()
  const profile = profileOverride ?? profiles?.[staffId]
  // An explicit null means the photo was intentionally removed. Only use the
  // sign-in snapshot when this profile has never provided a photo value.
  const photo = profile && Object.hasOwn(profile, 'photo')
    ? profile.photo
    : (session?.id === staffId ? session.photo : null)
  const style = { width: size, height: size }
  const shapeClass = shape === 'square' ? 'rounded-2xl' : 'rounded-full'

  if (photo) return <img loading="lazy" decoding="async" src={photo} alt={name} style={style} className={`shrink-0 ${shapeClass} object-cover ring-2 ring-white ${className}`} />

  const role = profile?.roles?.[0] ?? demoStaffIds.find((s) => s.id === staffId)?.roles[0] ?? 'manager'
  const [c1, c2] = roleBg[role] ?? roleBg.manager
  const h = [...(staffId ?? '')].reduce((a, c) => a + c.charCodeAt(0) * 7, 0)
  const skin = ['#8d5524', '#a0673f', '#6b4226', '#7a4a2a', '#b07a4f'][h % 5]
  const hairStyle = h % 3

  return (
    <svg viewBox="0 0 96 96" style={style} role="img" aria-label={name} className={`shrink-0 ${shapeClass} ring-2 ring-white ${className}`}>
      <defs>
        <linearGradient id={`${gid}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={c1} />
          <stop offset="1" stopColor={c2} />
        </linearGradient>
      </defs>
      {shape === 'square' ? <rect width="96" height="96" fill={`url(#${gid}-bg)`} /> : <circle cx="48" cy="48" r="48" fill={`url(#${gid}-bg)`} />}
      <circle cx="30" cy="22" r="26" fill="#fff" opacity="0.12" />

      <Outfit role={role} skin={skin} />
      <rect x="42" y="56" width="12" height="14" rx="5" fill={skin} />
      <ellipse cx="29" cy="44" rx="4" ry="5.5" fill={skin} />
      <ellipse cx="67" cy="44" rx="4" ry="5.5" fill={skin} />
      <ellipse cx="48" cy="42" rx="18" ry="20" fill={skin} />

      {/* Hair, unless a chef's hat covers it */}
      {role !== 'kitchen' &&
        (hairStyle === 0 ? (
          <path d="M29 40c-1-14 8-21 19-21s20 7 19 21c-3-7-8-11-19-11s-16 4-19 11z" fill="#1c1917" />
        ) : hairStyle === 1 ? (
          <g fill="#1c1917">
            {[[34, 26], [42, 22], [50, 21], [58, 24], [64, 31], [30, 33], [38, 28], [47, 26], [56, 28]].map(([x, y]) => (
              <circle key={`${x}${y}`} cx={x} cy={y} r="7" />
            ))}
          </g>
        ) : (
          <path d="M28 46c-3-18 7-28 20-28s23 10 20 28c-2-9-6-15-9-16-6 3-16 3-22 0-3 1-7 7-9 16z" fill="#292524" />
        ))}
      {role === 'kitchen' && (
        <g>
          <rect x="31" y="22" width="34" height="9" rx="2" fill="#f8fafc" />
          <circle cx="36" cy="16" r="9" fill="#ffffff" />
          <circle cx="48" cy="11" r="11" fill="#ffffff" />
          <circle cx="60" cy="16" r="9" fill="#ffffff" />
          <rect x="31" y="27" width="34" height="3" fill="#e2e8f0" />
        </g>
      )}

      {/* Face */}
      <path d="M37 37 q4 -3 8 0 M51 37 q4 -3 8 0" stroke="#1c1917" strokeWidth="2" strokeLinecap="round" fill="none" />
      <ellipse cx="41" cy="43" rx="2.4" ry="2.8" fill="#1c1917" />
      <ellipse cx="55" cy="43" rx="2.4" ry="2.8" fill="#1c1917" />
      <circle cx="41.8" cy="42" r="0.8" fill="#fff" />
      <circle cx="55.8" cy="42" r="0.8" fill="#fff" />
      <ellipse cx="36" cy="50" rx="3.5" ry="2" fill="#f87171" opacity="0.35" />
      <ellipse cx="60" cy="50" rx="3.5" ry="2" fill="#f87171" opacity="0.35" />
      <path d="M41 51 q7 7 14 0" stroke="#3f1d0e" strokeWidth="2.2" strokeLinecap="round" fill="#fff" />
    </svg>
  )
}
