import { useId } from 'react'
import warriorIcon from '../../../public/e8659ed5040a378701beca13ebdc4fba.png'
import eliteIcon from '../../../public/a59c039465d5f17165243026c42b9d2c.png'
import masterIcon from '../../../public/ca966487da98a5e2732f4c56a05f33d2.png'
import grandmasterIcon from '../../../public/d5e6df23d867833a204b82e44836bd8a.png'
import epicIcon from '../../../public/c9aaf42eb6c6f759d13b1d4da35335b7.png'
import legendIcon from '../../../public/c1aa051fd25d3b88b7b2b9ac145b2b52.png'
import mythicIcon from '../../../public/641379610654942449fa3d5cf633d38c.png'
import honorIcon from '../../../public/078ee96145da945b0cbbb8e2a48ca7c9.png'
import gloryIcon from '../../../public/acc8347c7284e6d9caa09d3b3f8e0948.png'
import immortalIcon from '../../../public/191257b84f57be74430d1964c4b01c8b.png'
const icons: Record<string, string> = {
  'e8659ed5040a378701beca13ebdc4fba.png': warriorIcon,
  'a59c039465d5f17165243026c42b9d2c.png': eliteIcon,
  'ca966487da98a5e2732f4c56a05f33d2.png': masterIcon,
  'd5e6df23d867833a204b82e44836bd8a.png': grandmasterIcon,
  'c9aaf42eb6c6f759d13b1d4da35335b7.png': epicIcon,
  'c1aa051fd25d3b88b7b2b9ac145b2b52.png': legendIcon,
  '641379610654942449fa3d5cf633d38c.png': mythicIcon,
  '078ee96145da945b0cbbb8e2a48ca7c9.png': honorIcon,
  'acc8347c7284e6d9caa09d3b3f8e0948.png': gloryIcon,
  '191257b84f57be74430d1964c4b01c8b.png': immortalIcon,
}
export function Emblem({
  icon,
  title,
  tier = 7,
  className = 'emblem',
}: {
  icon?: string
  title?: string
  tier?: number
  className?: string
}) {
  const id = 'metal' + useId().replace(/[^\w]/g, '')
  const src = icon ? icons[icon] : undefined
  if (src)
    return (
      <img
        className={className}
        src={src}
        alt={title ?? 'Rank emblem'}
        draggable={false}
      />
    )
  return (
    <svg className={className} viewBox="0 0 128 112" fill="none" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2=".25" y2="1">
          <stop stopColor="white" />
          <stop offset=".33" stopColor="currentColor" />
          <stop offset=".6" stopColor="currentColor" stopOpacity=".48" />
          <stop offset=".87" stopColor="currentColor" />
          <stop offset="1" stopColor="white" />
        </linearGradient>
      </defs>
      <g stroke="currentColor" opacity=".42">
        <circle cx="64" cy="55" r="42" strokeDasharray="39 6 3 6" />
        <path d="M64 1 113 55 64 109 15 55Z" />
      </g>
      {[false, true].map((m) => (
        <g key={+m} transform={m ? 'translate(128 0) scale(-1 1)' : ''}>
          {Array.from({ length: Math.ceil(tier / 2) }, (_, i) => (
            <path
              key={i}
              transform={'translate(' + i * 5 + ' ' + i * 11 + ')'}
              fill={'url(#' + id + ')'}
              d="M1 24 39 40 46 54 15 43Z"
            />
          ))}
          <path
            d="M64 9 49 35 19 18 42 75 64 99V76L51 58 42 39 57 49 64 31Z"
            fill={'url(#' + id + ')'}
          />
          <path
            d="M64 36 47 58 64 84Z"
            fill="currentColor"
            opacity={m ? 1 : 0.6}
          />
        </g>
      ))}
      <path
        d="M64 44 68 55 78 58 68 61 64 74 60 61 50 58 60 55Z"
        fill="white"
      />
    </svg>
  )
}
