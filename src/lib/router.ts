import { useCallback, useEffect, useMemo, useState } from 'react'

export interface RouteInfo {
  pathname: string
  params: URLSearchParams
  navigate: (to: string, options?: { replace?: boolean }) => void
}

function readHash(): string {
  return window.location.hash.replace(/^#/, '') || '/'
}

export function useRoute(): RouteInfo {
  const [hash, setHash] = useState(readHash)

  useEffect(() => {
    const onChange = () => setHash(readHash())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])

  const { pathname, search } = useMemo(() => {
    const raw = hash || '/'
    const [path, query = ''] = raw.split('?')
    const normalized = path.startsWith('/') ? path : `/${path}`
    return {
      pathname: normalized.length > 1 ? normalized.replace(/\/+$/, '') : '/',
      search: query,
    }
  }, [hash])

  const params = useMemo(() => new URLSearchParams(search), [search])

  const navigate = useCallback(
    (to: string, options?: { replace?: boolean }) => {
      const normalized = to.startsWith('#') ? to : `#${to.startsWith('/') ? to : `/${to}`}`
      if (options?.replace) {
        window.history.replaceState(null, '', normalized)
        setHash(readHash())
      } else if (window.location.hash === normalized) {
        setHash(readHash())
      } else {
        window.location.hash = normalized
      }
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [],
  )

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [pathname])

  return { pathname, params, navigate }
}
