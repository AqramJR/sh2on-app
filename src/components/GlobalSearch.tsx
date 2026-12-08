import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  SEARCH_KIND_LABELS,
  SEARCH_KIND_ORDER,
  buildSearchIndex,
  searchEntries,
} from '../lib/search'
import type { SearchEntry, SearchKind } from '../lib/search'
import { useAppData } from '../lib/store'
import { Icon } from './Icon'
import type { IconName } from './Icon'

const MAX_RESULTS = 50

const KIND_META: Record<SearchKind, { icon: IconName; tone: string }> = {
  employee: { icon: 'users', tone: 'green' },
  permit: { icon: 'permit', tone: 'blue' },
  exception: { icon: 'bolt', tone: 'amber' },
  snapshot: { icon: 'archive', tone: 'green' },
  audit: { icon: 'history', tone: 'slate' },
  page: { icon: 'table', tone: 'blue' },
  action: { icon: 'sparkles', tone: 'gold' },
}

const IS_MAC =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad|iPod/.test(navigator.platform)

const SHORTCUT_LABEL = IS_MAC ? '⌘ K' : 'Ctrl K'

export function GlobalSearch({ navigate }: { navigate: (to: string) => void }) {
  const { data } = useAppData()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<SearchKind | 'all'>('all')
  const [activeIndex, setActiveIndex] = useState(0)
  const rawId = useId()
  const listId = `cmdk-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const triggerRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const wasOpenRef = useRef(false)

  const index = useMemo(
    () => (open ? buildSearchIndex(data) : []),
    [open, data],
  )
  const matches = useMemo(() => searchEntries(index, query), [index, query])

  const counts = useMemo(() => {
    const map = {} as Record<SearchKind, number>
    SEARCH_KIND_ORDER.forEach((key) => {
      map[key] = 0
    })
    matches.forEach((item) => {
      map[item.kind] += 1
    })
    return map
  }, [matches])

  const filtered = useMemo(
    () =>
      kind === 'all' ? matches : matches.filter((item) => item.kind === kind),
    [kind, matches],
  )
  const visible = useMemo(() => filtered.slice(0, MAX_RESULTS), [filtered])

  const groups = useMemo(() => {
    const map = new Map<SearchKind, SearchEntry[]>()
    visible.forEach((item) => {
      const list = map.get(item.kind)
      if (list) list.push(item)
      else map.set(item.kind, [item])
    })
    const result: Array<{
      kind: SearchKind
      items: SearchEntry[]
      start: number
      total: number
    }> = []
    let offset = 0
    SEARCH_KIND_ORDER.forEach((key) => {
      const items = map.get(key)
      if (!items?.length) return
      result.push({ kind: key, items, start: offset, total: counts[key] })
      offset += items.length
    })
    return result
  }, [visible, counts])

  const flat = useMemo(() => groups.flatMap((group) => group.items), [groups])
  const safeIndex = flat.length ? Math.min(activeIndex, flat.length - 1) : 0
  const activeEntry = flat[safeIndex]

  const openSearch = useCallback(() => {
    setQuery('')
    setKind('all')
    setActiveIndex(0)
    setOpen(true)
  }, [])

  const closeSearch = useCallback(() => {
    setOpen(false)
  }, [])

  const choose = useCallback(
    (entry: SearchEntry) => {
      setOpen(false)
      navigate(entry.path)
    },
    [navigate],
  )

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      if (event.key.toLowerCase() !== 'k') return
      event.preventDefault()
      if (open) setOpen(false)
      else openSearch()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, openSearch])

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true
      return
    }
    if (!wasOpenRef.current) return
    wasOpenRef.current = false
    triggerRef.current?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      closeSearch()
    }
    document.addEventListener('keydown', onEscape)
    return () => document.removeEventListener('keydown', onEscape)
  }, [open, closeSearch])

  useEffect(() => {
    if (!open) return
    const original = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = original
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [open])

  useEffect(() => {
    setActiveIndex(0)
  }, [query, kind])

  useEffect(() => {
    if (kind !== 'all' && counts[kind] === 0) setKind('all')
  }, [counts, kind])

  useEffect(() => {
    if (!open) return
    const node = panelRef.current?.querySelector<HTMLElement>(
      `[data-result-index="${safeIndex}"]`,
    )
    node?.scrollIntoView({ block: 'nearest' })
  }, [open, safeIndex, groups])

  useEffect(() => {
    if (!open) return
    const onTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const panel = panelRef.current
      if (!panel) return
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
        ),
      )
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onTab)
    return () => document.removeEventListener('keydown', onTab)
  }, [open])

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (flat.length) {
        setActiveIndex(Math.min(safeIndex + 1, flat.length - 1))
      }
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (flat.length) setActiveIndex(Math.max(safeIndex - 1, 0))
      return
    }
    if (event.key === 'Home') {
      event.preventDefault()
      setActiveIndex(0)
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      if (flat.length) setActiveIndex(flat.length - 1)
      return
    }
    if (event.key === 'Enter') {
      if (!activeEntry) return
      event.preventDefault()
      choose(activeEntry)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      closeSearch()
    }
  }

  const chipKinds = SEARCH_KIND_ORDER.filter((key) => counts[key] > 0)
  const showEmpty = query.trim().length > 0 && !filtered.length
  const countLabel =
    filtered.length > MAX_RESULTS
      ? `عرض أول ${MAX_RESULTS} من ${filtered.length}`
      : `${filtered.length} نتيجة`

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className="search-trigger"
        onClick={openSearch}
        aria-label={`البحث الشامل (${SHORTCUT_LABEL})`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-keyshortcuts="Control+K Meta+K"
        title={`البحث الشامل (${SHORTCUT_LABEL})`}
      >
        <Icon name="search" size={18} />
        <span className="search-trigger__label">بحث شامل</span>
        <kbd className="search-trigger__kbd">{SHORTCUT_LABEL}</kbd>
      </button>

      {open &&
        createPortal(
          <div
            className="cmdk-overlay"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) closeSearch()
            }}
          >
            <div
              className="cmdk"
              role="dialog"
              aria-modal="true"
              aria-label="البحث الشامل"
              ref={panelRef}
            >
              <div className="cmdk__search">
                <Icon name="search" size={19} className="cmdk__search-icon" />
                <input
                  ref={inputRef}
                  type="text"
                  className="cmdk__input"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={onInputKeyDown}
                  placeholder="ابحث عن فرد، إذن، استثناء، كشف، أو إجراء…"
                  aria-label="البحث في كل النظام"
                  role="combobox"
                  aria-expanded="true"
                  aria-controls={listId}
                  aria-autocomplete="list"
                  aria-activedescendant={
                    activeEntry ? `${listId}-opt-${safeIndex}` : undefined
                  }
                  autoComplete="off"
                  spellCheck={false}
                />
                {query && (
                  <button
                    type="button"
                    className="cmdk__clear"
                    onClick={() => {
                      setQuery('')
                      inputRef.current?.focus()
                    }}
                    aria-label="مسح البحث"
                  >
                    <span>مسح</span>
                  </button>
                )}
                <button
                  type="button"
                  className="cmdk__close"
                  onClick={closeSearch}
                  aria-label="إغلاق البحث"
                >
                  <Icon name="close" size={18} />
                </button>
              </div>

              {query.trim() && chipKinds.length > 0 && (
                <div className="cmdk__chips" aria-label="تصفية نوع النتائج">
                  <button
                    type="button"
                    className={`cmdk-chip ${kind === 'all' ? 'is-active' : ''}`}
                    aria-pressed={kind === 'all'}
                    onClick={() => setKind('all')}
                  >
                    الكل
                    <span className="cmdk-chip__count">{matches.length}</span>
                  </button>
                  {chipKinds.map((key) => (
                    <button
                      type="button"
                      key={key}
                      className={`cmdk-chip ${kind === key ? 'is-active' : ''}`}
                      aria-pressed={kind === key}
                      onClick={() => setKind(key)}
                    >
                      {SEARCH_KIND_LABELS[key]}
                      <span className="cmdk-chip__count">{counts[key]}</span>
                    </button>
                  ))}
                </div>
              )}

              <div
                className="cmdk__results"
                id={listId}
                role="listbox"
                aria-label="نتائج البحث"
              >
                {showEmpty ? (
                  <div className="cmdk-empty">
                    <span className="cmdk-empty__icon">
                      <Icon name="search" size={25} />
                    </span>
                    <p className="cmdk-empty__title">
                      لا توجد نتائج لـ «{query.trim()}»
                    </p>
                    <p className="cmdk-empty__text">
                      جرّب كلمة أقصر أو ابحث بالاسم فقط. البحث يتجاهل التشكيل
                      والفروق بين أ/ا وة/ه وى/ي.
                    </p>
                  </div>
                ) : (
                  groups.map((group) => (
                    <div
                      className="cmdk__group"
                      key={group.kind}
                      role="group"
                      aria-labelledby={`${listId}-${group.kind}`}
                    >
                      <div
                        className="cmdk__group-head"
                        id={`${listId}-${group.kind}`}
                      >
                        <span>{SEARCH_KIND_LABELS[group.kind]}</span>
                        <span className="cmdk__group-count">
                          {group.total}
                        </span>
                      </div>
                      {group.items.map((entry, offset) => {
                        const resultIndex = group.start + offset
                        const selected = resultIndex === safeIndex
                        const meta = KIND_META[entry.kind]
                        return (
                          <button
                            type="button"
                            key={entry.id}
                            id={`${listId}-opt-${resultIndex}`}
                            role="option"
                            aria-selected={selected}
                            tabIndex={-1}
                            data-result-index={resultIndex}
                            className={`cmdk-item ${
                              selected ? 'is-active' : ''
                            }`}
                            onMouseMove={() => {
                              if (!selected) setActiveIndex(resultIndex)
                            }}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => choose(entry)}
                          >
                            <span
                              className={`cmdk-item__icon cmdk-item__icon--${meta.tone}`}
                            >
                              <Icon name={meta.icon} size={17} />
                            </span>
                            <span className="cmdk-item__body">
                              <span className="cmdk-item__title">
                                {entry.title}
                              </span>
                              <span className="cmdk-item__subtitle">
                                {entry.subtitle}
                              </span>
                            </span>
                            {entry.meta && (
                              <span className="cmdk-item__meta">
                                {entry.meta}
                              </span>
                            )}
                            <span className="cmdk-item__kind">
                              {SEARCH_KIND_LABELS[entry.kind]}
                            </span>
                            <Icon
                              name="chevron-left"
                              size={15}
                              className="cmdk-item__go"
                            />
                          </button>
                        )
                      })}
                    </div>
                  ))
                )}
              </div>

              <div className="cmdk__foot">
                <div className="cmdk__hints">
                  <span>
                    <kbd>↑</kbd>
                    <kbd>↓</kbd> تنقل
                  </span>
                  <span>
                    <kbd>Enter</kbd> فتح
                  </span>
                  <span>
                    <kbd>Esc</kbd> إغلاق
                  </span>
                </div>
                <span className="cmdk__count">{countLabel}</span>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
