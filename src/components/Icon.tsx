import type { ReactNode, SVGProps } from 'react'

export type IconName =
  | 'home'
  | 'calendar'
  | 'users'
  | 'permit'
  | 'settings'
  | 'print'
  | 'plus'
  | 'search'
  | 'close'
  | 'chevron-right'
  | 'chevron-left'
  | 'arrow-left'
  | 'check'
  | 'cloud'
  | 'cloud-off'
  | 'download'
  | 'upload'
  | 'trash'
  | 'edit'
  | 'clock'
  | 'filter'
  | 'user'
  | 'lock'
  | 'mail'
  | 'refresh'
  | 'sparkles'
  | 'menu'
  | 'alert'
  | 'exit'
  | 'table'
  | 'arrow-down'
  | 'arrow-up'
  | 'sun'
  | 'moon'
  | 'link'
  | 'install'
  | 'bolt'
  | 'share'
  | 'archive'
  | 'history'

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName
  size?: number
}

const paths: Record<IconName, ReactNode> = {
  home: (
    <>
      <path d="M3.5 10.5 12 3.5l8.5 7" />
      <path d="M5.5 9.5v10h13v-10" />
      <path d="M9.5 19.5v-5h5v5" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="16" rx="3" />
      <path d="M8 3v4M16 3v4M3.5 10h17" />
      <path d="M8 14h2M14 14h2M8 17.5h2M14 17.5h2" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 20c.4-3.3 2.5-5.2 5.5-5.2s5.1 1.9 5.5 5.2" />
      <path d="M16 5.2a3 3 0 0 1 0 5.6M17.5 14.5c1.8.5 3 2.2 3.2 4.5" />
    </>
  ),
  permit: (
    <>
      <path d="M6 3.5h9l4 4v13H6z" />
      <path d="M14.5 3.5v4.5H19" />
      <path d="m9 14 2 2 4-4" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2 5.5 5.5" />
    </>
  ),
  print: (
    <>
      <path d="M7 8V3.5h10V8" />
      <rect x="4" y="8" width="16" height="8.5" rx="2" />
      <path d="M7 13h10v7.5H7z" />
      <path d="M16.5 11h.01" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  search: (
    <>
      <circle cx="10.8" cy="10.8" r="6.3" />
      <path d="m16 16 4.5 4.5" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  'chevron-right': <path d="m9 5 7 7-7 7" />,
  'chevron-left': <path d="m15 5-7 7 7 7" />,
  'arrow-left': (
    <>
      <path d="M20 12H4" />
      <path d="m10 6-6 6 6 6" />
    </>
  ),
  check: <path d="m4.5 12.5 5 5 10-11" />,
  cloud: (
    <>
      <path d="M7 18.5h10.2a3.8 3.8 0 0 0 .6-7.55A6 6 0 0 0 6.2 9.2 4.7 4.7 0 0 0 7 18.5Z" />
      <path d="m9.5 14 2.2 2.2 3.8-4" />
    </>
  ),
  'cloud-off': (
    <>
      <path d="M7 18.5h10.2a3.8 3.8 0 0 0 1.1-.17M17.8 10.95A6 6 0 0 0 8.2 6.7" />
      <path d="M5.5 8.2A4.7 4.7 0 0 0 7 18.5" />
      <path d="M3 3l18 18" />
    </>
  ),
  download: (
    <>
      <path d="M12 3.5v11" />
      <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
      <path d="M4.5 17.5v2.5h15v-2.5" />
    </>
  ),
  upload: (
    <>
      <path d="M12 14.5v-11" />
      <path d="m7.5 7.5 4.5-4.5 4.5 4.5" />
      <path d="M4.5 17.5v2.5h15v-2.5" />
    </>
  ),
  trash: (
    <>
      <path d="M4.5 6.5h15M9.5 6.5V4h5v2.5" />
      <path d="M6.5 6.5 7.5 21h9l1-14.5" />
      <path d="M10 10.5v6.5M14 10.5v6.5" />
    </>
  ),
  edit: (
    <>
      <path d="M4 20h4l11-11-4-4L4 16z" />
      <path d="m13.5 6.5 4 4" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5.4l3.5 2" />
    </>
  ),
  filter: <path d="M3.5 5h17l-6.5 8v6l-4 2v-8z" />,
  user: (
    <>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.5 20.5c.5-3.8 3-5.9 7.5-5.9s7 2.1 7.5 5.9" />
    </>
  ),
  lock: (
    <>
      <rect x="4.5" y="10" width="15" height="10.5" rx="2.5" />
      <path d="M8 10V7.5a4 4 0 0 1 8 0V10" />
      <path d="M12 14v3" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 0 0-14.6-4.4L3 10" />
      <path d="M3 4.5V10h5.5" />
      <path d="M4 13a8 8 0 0 0 14.6 4.4L21 14" />
      <path d="M21 19.5V14h-5.5" />
    </>
  ),
  sparkles: (
    <>
      <path d="m12 3 1.4 4.6L18 9l-4.6 1.4L12 15l-1.4-4.6L6 9l4.6-1.4z" />
      <path d="m18.5 14 .8 2.7 2.7.8-2.7.8-.8 2.7-.8-2.7-2.7-.8 2.7-.8z" />
    </>
  ),
  menu: <path d="M4 6.5h16M4 12h16M4 17.5h16" />,
  alert: (
    <>
      <path d="M12 3.5 21 20H3z" />
      <path d="M12 9v5M12 17h.01" />
    </>
  ),
  exit: (
    <>
      <path d="M9.5 4.5H5v15h4.5" />
      <path d="M14 8l4 4-4 4M18 12H9" />
    </>
  ),
  table: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M3.5 9.5h17M9.5 9.5v10M15 9.5v10" />
    </>
  ),
  'arrow-down': (
    <>
      <path d="M12 4v16" />
      <path d="m6 14 6 6 6-6" />
    </>
  ),
  'arrow-up': (
    <>
      <path d="M12 20V4" />
      <path d="m6 10 6-6 6 6" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M21.5 12h-2M4.5 12h-2M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4M18.7 18.7l-1.4-1.4M6.7 6.7 5.3 5.3" />
    </>
  ),
  moon: <path d="M20.2 14.2A8.5 8.5 0 0 1 9.8 3.8 8.5 8.5 0 1 0 20.2 14.2Z" />,
  link: (
    <>
      <path d="M10.5 13.5a4 4 0 0 0 5.6 0l2.9-2.9a4 4 0 1 0-5.6-5.6l-1 1" />
      <path d="M13.5 10.5a4 4 0 0 0-5.6 0l-2.9 2.9a4 4 0 1 0 5.6 5.6l1-1" />
    </>
  ),
  install: (
    <>
      <rect x="6.5" y="2.5" width="11" height="19" rx="2.6" />
      <path d="M12 7v6" />
      <path d="m9.5 10.5 2.5 2.5 2.5-2.5" />
      <path d="M10.5 18.5h3" />
    </>
  ),
  bolt: <path d="M13.5 2.5 5 13.5h5.5L10 21.5 19 10h-5.5z" />,
  share: (
    <>
      <circle cx="18" cy="5.5" r="2.8" />
      <circle cx="6" cy="12" r="2.8" />
      <circle cx="18" cy="18.5" r="2.8" />
      <path d="m8.5 10.6 7-3.6M8.5 13.4l7 3.6" />
    </>
  ),
  archive: (
    <>
      <rect x="3" y="4" width="18" height="4.5" rx="1.4" />
      <path d="M4.5 8.5V20h15V8.5" />
      <path d="M10 12.5h4" />
    </>
  ),
  history: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.2" />
      <path d="M3.5 4v4.2h4.2" />
      <path d="M12 7.5V12l3 1.8" />
    </>
  ),
}

export function Icon({ name, size = 20, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {paths[name]}
    </svg>
  )
}
