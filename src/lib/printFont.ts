export interface PrintFontOption {
  label: string
  stack: string
}

export const PRINT_FONTS: PrintFontOption[] = [
  {
    label: 'Arabic Typesetting',
    stack: "'Arabic Typesetting', 'Cairo', 'Times New Roman', serif",
  },
  {
    label: 'Cairo',
    stack: "'Cairo', 'Segoe UI', Tahoma, sans-serif",
  },
  {
    label: 'Traditional Arabic',
    stack: "'Traditional Arabic', 'Arabic Typesetting', serif",
  },
  {
    label: 'Simplified Arabic',
    stack: "'Simplified Arabic', 'Arabic Typesetting', serif",
  },
  {
    label: 'Times New Roman',
    stack: "'Times New Roman', 'Traditional Arabic', serif",
  },
  {
    label: 'Arial',
    stack: "'Arial', 'Segoe UI', Tahoma, sans-serif",
  },
  {
    label: 'Tahoma',
    stack: "'Tahoma', 'Segoe UI', Arial, sans-serif",
  },
]

export const PRINT_FONT_KEY = 'sh2on.print-font'

export const DEFAULT_PRINT_FONT = PRINT_FONTS[0].stack

export function readPrintFont(): string {
  try {
    const saved = localStorage.getItem(PRINT_FONT_KEY)
    if (saved && PRINT_FONTS.some((font) => font.stack === saved)) return saved
  } catch {
    // localStorage may be unavailable in private mode.
  }
  return DEFAULT_PRINT_FONT
}
