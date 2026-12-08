import { useCallback, useEffect, useState } from 'react'

/** Chrome/Edge fire this before showing the built-in install UI. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable'
export type InstallPlatform = 'android' | 'ios' | 'desktop'

export const INSTALL_DISMISSED_KEY = 'sh2on.install.dismissed.v1'

/**
 * The browser fires `beforeinstallprompt` once per page load, often before a
 * React page mounts. Keep the event at module level so the banner and the
 * settings card always see the same prompt.
 */
let deferredPrompt: BeforeInstallPromptEvent | null = null
const subscribers = new Set<() => void>()

function notifyPromptChange() {
  subscribers.forEach((listener) => listener())
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    notifyPromptChange()
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    notifyPromptChange()
  })
}

function readDismissed(): boolean {
  try {
    return localStorage.getItem(INSTALL_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  const iosStandalone = (
    window.navigator as Navigator & { standalone?: boolean }
  ).standalone
  const displayMode = window.matchMedia?.('(display-mode: standalone)').matches
  return displayMode === true || iosStandalone === true
}

function detectPlatform(): InstallPlatform {
  if (typeof navigator === 'undefined') return 'desktop'
  const ua = navigator.userAgent
  // iPadOS 13+ reports a desktop Mac user agent, so touch points decide.
  const iPadDesktopUA =
    /Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1
  if (/Android/i.test(ua)) return 'android'
  if (/iPad|iPhone|iPod/.test(ua) || iPadDesktopUA) return 'ios'
  return 'desktop'
}

export function useInstallPrompt() {
  const [canPrompt, setCanPrompt] = useState(() => deferredPrompt !== null)
  const [installed, setInstalled] = useState(isStandalone)
  const [dismissed, setDismissed] = useState(readDismissed)
  const [busy, setBusy] = useState(false)
  const [promptUsed, setPromptUsed] = useState(false)
  const [platform] = useState<InstallPlatform>(detectPlatform)

  useEffect(() => {
    const syncPrompt = () => setCanPrompt(deferredPrompt !== null)
    const handleInstalled = () => {
      setInstalled(true)
      try {
        localStorage.removeItem(INSTALL_DISMISSED_KEY)
      } catch {
        // Installing succeeded; the flag is only cosmetic.
      }
    }
    const displayQuery = window.matchMedia?.('(display-mode: standalone)')
    const handleDisplayChange = () => {
      if (isStandalone()) handleInstalled()
    }

    subscribers.add(syncPrompt)
    syncPrompt()
    window.addEventListener('appinstalled', handleInstalled)
    displayQuery?.addEventListener?.('change', handleDisplayChange)

    return () => {
      subscribers.delete(syncPrompt)
      window.removeEventListener('appinstalled', handleInstalled)
      displayQuery?.removeEventListener?.('change', handleDisplayChange)
    }
  }, [])

  const install = useCallback(async (): Promise<InstallOutcome> => {
    const event = deferredPrompt
    if (!event) return 'unavailable'
    setBusy(true)
    try {
      await event.prompt()
      setPromptUsed(true)
      const choice = await event.userChoice
      // A native prompt can only be used once per page load.
      deferredPrompt = null
      notifyPromptChange()
      if (choice.outcome === 'accepted') setInstalled(true)
      return choice.outcome
    } catch {
      setPromptUsed(true)
      deferredPrompt = null
      notifyPromptChange()
      return 'unavailable'
    } finally {
      setBusy(false)
    }
  }, [])

  const dismiss = useCallback(() => {
    setDismissed(true)
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, '1')
    } catch {
      // Hiding the invitation still works for this session.
    }
  }, [])

  return {
    canInstall: canPrompt && !installed,
    installed,
    platform,
    busy,
    dismissed,
    promptUsed,
    install,
    dismiss,
  }
}

/** Short, platform-specific manual steps (iOS has no programmatic prompt). */
export function installHint(platform: InstallPlatform): string {
  if (platform === 'ios') {
    return 'من Safari: زر المشاركة ← «إضافة إلى الشاشة الرئيسية».'
  }
  if (platform === 'android') {
    return 'من Chrome: قائمة ⋮ ← «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».'
  }
  return 'من شريط عنوان المتصفح: أيقونة التثبيت ⊕ أو «تثبيت التطبيق».'
}
