import { useLayoutEffect } from 'react'
import type { ReactNode } from 'react'
import { useAppData } from './store'

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩']

/** Elements whose text is kept in Latin digits on purpose. */
const SKIP_SELECTOR = [
  'input',
  'textarea',
  'select',
  'script',
  'style',
  'code',
  'pre',
  '.sheet-link__url',
  '.search__input',
  '[data-latin-numerals]',
].join(',')

function toArabicDigits(text: string): string {
  return text.replace(/[0-9]/g, (digit) => ARABIC_DIGITS[Number(digit)])
}

function toLatinDigits(text: string): string {
  return text.replace(/[\u0660-\u0669]/g, (digit) =>
    String(digit.charCodeAt(0) - 0x0660),
  )
}

function shouldSkip(node: Node): boolean {
  const parent = node.parentElement
  return !parent || Boolean(parent.closest(SKIP_SELECTOR))
}

function convertTextNode(node: Node, arabic: boolean): void {
  if (node.nodeType !== Node.TEXT_NODE || shouldSkip(node)) return
  const current = node.nodeValue ?? ''
  const next = arabic ? toArabicDigits(current) : toLatinDigits(current)
  if (next !== current) node.nodeValue = next
}

function convertAddedNode(node: Node, arabic: boolean): void {
  if (node.nodeType === Node.TEXT_NODE) {
    convertTextNode(node, arabic)
    return
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return
  if ((node as Element).matches(SKIP_SELECTOR)) return
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) convertTextNode(walker.currentNode, arabic)
}

function applyNumerals(arabic: boolean): void {
  convertAddedNode(document.body, arabic)
}

/**
 * Converts rendered digits without touching the data layer. Form controls and
 * identifiers (the Google Sheet URL) stay Latin so editing and copying still
 * work normally. Every new render is normalised by the observer.
 */
export function NumeralsProvider({ children }: { children: ReactNode }) {
  const { data } = useAppData()
  const arabic = data.settings.numerals === 'arabic'

  useLayoutEffect(() => {
    document.documentElement.dataset.numerals = arabic ? 'arabic' : 'latin'
    applyNumerals(arabic)

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'characterData') {
          convertTextNode(mutation.target, arabic)
          continue
        }
        mutation.addedNodes.forEach((node) => convertAddedNode(node, arabic))
      }
    })

    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    })

    return () => observer.disconnect()
  }, [arabic])

  return <>{children}</>
}
