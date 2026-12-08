import type { FirebaseApp } from 'firebase/app'
import type { Auth, Unsubscribe, User } from 'firebase/auth'
import type { Firestore } from 'firebase/firestore'
import type { AppState } from './types'

export interface FirebaseConfig {
  apiKey: string
  authDomain: string
  projectId: string
  storageBucket?: string
  messagingSenderId?: string
  appId?: string
}

export interface FirebaseServices {
  app: FirebaseApp
  auth: Auth
  db: Firestore
  config: FirebaseConfig
}

export interface CloudSnapshot {
  state: AppState | null
  fromCache: boolean
  hasPendingWrites: boolean
}

export const FIREBASE_CONFIG_KEY = 'sh2on.firebase.config'
export const LOCAL_MODE_KEY = 'sh2on.localMode'
export const CLOUD_DOC_PATH = ['apps', 'leave-system', 'state', 'main'] as const

function cleanConfig(raw: Partial<FirebaseConfig>): FirebaseConfig | null {
  if (
    typeof raw.apiKey !== 'string' ||
    !raw.apiKey.trim() ||
    typeof raw.projectId !== 'string' ||
    !raw.projectId.trim()
  ) {
    return null
  }
  return {
    apiKey: raw.apiKey.trim(),
    authDomain:
      typeof raw.authDomain === 'string' && raw.authDomain.trim()
        ? raw.authDomain.trim()
        : `${raw.projectId.trim()}.firebaseapp.com`,
    projectId: raw.projectId.trim(),
    storageBucket:
      typeof raw.storageBucket === 'string' && raw.storageBucket.trim()
        ? raw.storageBucket.trim()
        : undefined,
    messagingSenderId:
      typeof raw.messagingSenderId === 'string' && raw.messagingSenderId.trim()
        ? raw.messagingSenderId.trim()
        : undefined,
    appId:
      typeof raw.appId === 'string' && raw.appId.trim()
        ? raw.appId.trim()
        : undefined,
  }
}

export function getStoredFirebaseConfig(): FirebaseConfig | null {
  try {
    const stored = localStorage.getItem(FIREBASE_CONFIG_KEY)
    if (!stored) return null
    return cleanConfig(JSON.parse(stored) as Partial<FirebaseConfig>)
  } catch {
    return null
  }
}

export function parseFirebaseConfigText(text: string): FirebaseConfig {
  const trimmed = text.trim()
  if (!trimmed) throw new Error('الصق إعدادات Firebase أولًا.')

  let body = trimmed
    .replace(/^\s*(?:const|let|var)\s+\w+\s*=\s*/i, '')
    .replace(/;\s*$/, '')
    .trim()

  const firstBrace = body.indexOf('{')
  const lastBrace = body.lastIndexOf('}')
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    body = body.slice(firstBrace, lastBrace + 1)
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    const normalized = body
      .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":')
      .replace(/'/g, '"')
      .replace(/,\s*([}\]])/g, '$1')
    try {
      parsed = JSON.parse(normalized)
    } catch {
      throw new Error(
        'لم نتمكن من قراءة إعدادات Firebase. الصق الكائن كما يظهر في إعدادات المشروع.',
      )
    }
  }

  const config = cleanConfig(parsed as Partial<FirebaseConfig>)
  if (!config) {
    throw new Error('إعدادات Firebase غير مكتملة: apiKey و projectId مطلوبان.')
  }
  return config
}

export function saveStoredFirebaseConfig(config: FirebaseConfig): void {
  localStorage.setItem(FIREBASE_CONFIG_KEY, JSON.stringify(config))
}

export function clearStoredFirebaseConfig(): void {
  localStorage.removeItem(FIREBASE_CONFIG_KEY)
}

function getEnvConfig(): FirebaseConfig | null {
  const env = import.meta.env
  return cleanConfig({
    apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
    projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
    appId: env.VITE_FIREBASE_APP_ID as string | undefined,
  })
}

async function getHostingConfig(): Promise<FirebaseConfig | null> {
  if (typeof window === 'undefined') return null
  if (window.location.protocol !== 'https:') return null
  if (
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1'
  ) {
    return null
  }
  try {
    const response = await fetch('/__/firebase/init.json', {
      cache: 'no-store',
    })
    if (!response.ok) return null
    const type = response.headers.get('content-type') ?? ''
    if (!type.includes('json')) return null
    const parsed = (await response.json()) as Partial<FirebaseConfig>
    return cleanConfig(parsed)
  } catch {
    return null
  }
}

let configInFlight: Promise<FirebaseConfig | null> | null = null

export function resolveFirebaseConfig(): Promise<FirebaseConfig | null> {
  if (configInFlight) return configInFlight
  configInFlight = (async () => {
    const stored = getStoredFirebaseConfig()
    if (stored) return stored
    const env = getEnvConfig()
    if (env) return env
    return getHostingConfig()
  })()
  return configInFlight
}

let servicesInFlight: Promise<FirebaseServices> | null = null

export async function initializeFirebase(
  config: FirebaseConfig,
): Promise<FirebaseServices> {
  if (servicesInFlight) return servicesInFlight
  servicesInFlight = (async () => {
    const [{ initializeApp, getApps, getApp }, { getAuth }, { getFirestore }] =
      await Promise.all([
        import('firebase/app'),
        import('firebase/auth'),
        import('firebase/firestore'),
      ])
    const app = getApps().length ? getApp() : initializeApp(config)
    return {
      app,
      auth: getAuth(app),
      db: getFirestore(app),
      config,
    }
  })()
  return servicesInFlight
}

export async function signInWithEmail(
  auth: Auth,
  email: string,
  password: string,
): Promise<User> {
  const { signInWithEmailAndPassword } = await import('firebase/auth')
  const credential = await signInWithEmailAndPassword(auth, email, password)
  return credential.user
}

export async function createAccountWithEmail(
  auth: Auth,
  email: string,
  password: string,
): Promise<User> {
  const { createUserWithEmailAndPassword, updateProfile } = await import(
    'firebase/auth'
  )
  const credential = await createUserWithEmailAndPassword(auth, email, password)
  if (!credential.user.displayName) {
    await updateProfile(credential.user, {
      displayName: email.split('@')[0],
    }).catch(() => undefined)
  }
  return credential.user
}

export async function observeAuth(
  auth: Auth,
  callback: (user: User | null) => void,
): Promise<Unsubscribe> {
  const { onAuthStateChanged } = await import('firebase/auth')
  return onAuthStateChanged(auth, callback)
}

export async function signOutFirebase(auth: Auth): Promise<void> {
  const { signOut } = await import('firebase/auth')
  await signOut(auth)
}

export async function sendResetEmail(
  auth: Auth,
  email: string,
): Promise<void> {
  const { sendPasswordResetEmail } = await import('firebase/auth')
  await sendPasswordResetEmail(auth, email)
}

export async function readCloudState(db: Firestore): Promise<AppState | null> {
  const { doc, getDoc } = await import('firebase/firestore')
  const snapshot = await getDoc(doc(db, ...CLOUD_DOC_PATH))
  if (!snapshot.exists()) return null
  return snapshot.data() as AppState
}

/**
 * Firestore rejects `undefined` values in documents. Optional fields such as
 * `createdAt`/`updatedAt` are legitimately absent for seed and older records,
 * so drop them at the storage boundary instead of turning them into `null`.
 */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as T
  }
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {}
    for (const [key, nested] of Object.entries(value)) {
      if (nested !== undefined) {
        result[key] = stripUndefined(nested)
      }
    }
    return result as T
  }
  return value
}

export async function writeCloudState(
  db: Firestore,
  state: AppState,
): Promise<void> {
  const { doc, setDoc } = await import('firebase/firestore')
  await setDoc(doc(db, ...CLOUD_DOC_PATH), stripUndefined(state))
}

export async function watchCloudState(
  db: Firestore,
  callback: (snapshot: CloudSnapshot) => void,
  onError?: (error: Error) => void,
): Promise<Unsubscribe> {
  const { doc, onSnapshot } = await import('firebase/firestore')
  return onSnapshot(
    doc(db, ...CLOUD_DOC_PATH),
    { includeMetadataChanges: true },
    (snapshot) => {
      callback({
        state: snapshot.exists() ? (snapshot.data() as AppState) : null,
        fromCache: snapshot.metadata.fromCache,
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
      })
    },
    (error) => onError?.(error),
  )
}
