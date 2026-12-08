import { PRINT_FONTS } from '../lib/printFont'

export function PrintFontSelect({
  value,
  onChange,
}: {
  value: string
  onChange: (font: string) => void
}) {
  return (
    <label className="doc-font">
      <span>الخط</span>
      <select
        className="doc-font__select"
        value={value}
        aria-label="خط الطباعة"
        onChange={(event) => onChange(event.target.value)}
      >
        {PRINT_FONTS.map((item) => (
          <option key={item.stack} value={item.stack}>
            {item.label}
          </option>
        ))}
      </select>
    </label>
  )
}
