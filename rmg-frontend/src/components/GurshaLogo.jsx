import { useId } from 'react'

// Gursha AI's mark: a smooth deep-green tile with a large gold spark and a small one beside it
export default function GurshaLogo({ size = 40, className = '' }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-bg`} x1="4" y1="2" x2="44" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#2c6b55" />
          <stop offset="0.6" stopColor="#173f35" />
          <stop offset="1" stopColor="#0b231e" />
        </linearGradient>
        <linearGradient id={`${id}-gold`} x1="12" y1="10" x2="34" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff1d6" />
          <stop offset="0.45" stopColor="#e8c48f" />
          <stop offset="1" stopColor="#c68b42" />
        </linearGradient>
        <radialGradient id={`${id}-shine`} cx="0.3" cy="0.2" r="0.8">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="48" height="48" rx="15" fill={`url(#${id}-bg)`} />
      <rect width="48" height="48" rx="15" fill={`url(#${id}-shine)`} />
      <rect x="0.75" y="0.75" width="46.5" height="46.5" rx="14.25" fill="none" stroke="#e8c48f" strokeOpacity="0.28" strokeWidth="1.5" />
      {/* The large spark: four curved points */}
      <path d="M22 9.5C23.2 17.4 25.6 19.8 33.5 21 25.6 22.2 23.2 24.6 22 32.5 20.8 24.6 18.4 22.2 10.5 21 18.4 19.8 20.8 17.4 22 9.5Z" fill={`url(#${id}-gold)`} />
      {/* The small spark */}
      <path d="M34 27.5C34.5 30.6 35.4 31.5 38.5 32 35.4 32.5 34.5 33.4 34 36.5 33.5 33.4 32.6 32.5 29.5 32 32.6 31.5 33.5 30.6 34 27.5Z" fill="#e8c48f" />
    </svg>
  )
}

// The same mark as a line icon in the text colour, for the sidebar and other icon slots
export function GurshaIcon({ size = 18, strokeWidth = 1.8, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" aria-hidden="true">
      <path d="M10.5 3.5C11.1 7.9 12.6 9.4 17 10 12.6 10.6 11.1 12.1 10.5 16.5 9.9 12.1 8.4 10.6 4 10 8.4 9.4 9.9 7.9 10.5 3.5Z" />
      <path d="M17.5 14.5C17.8 16.4 18.4 17 20.3 17.3 18.4 17.6 17.8 18.2 17.5 20.1 17.2 18.2 16.6 17.6 14.7 17.3 16.6 17 17.2 16.4 17.5 14.5Z" fill="currentColor" />
    </svg>
  )
}
