import { useI18n } from '../i18n'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { AlertTriangle, CircleAlert, Minus } from 'lucide-react'
import { formatNumber } from '../engine'
import type { Settings } from '../utils/storage'

export const Preferences = createContext<Settings>({ lang: 'zh', digits: 2, scientific: false, dark: false, impedance: 50 })
export const useSettings = () => useContext(Preferences)

export function useDisplay() {
  const { digits, scientific } = useSettings()
  return (n?: number | null) => {
    if (n == null) return '—'
    const text = formatNumber(n, digits, scientific)
    // Keep small, nonzero linear readings distinguishable from zero.
    return text && Number(text) === 0 && n !== 0 ? formatNumber(n, digits, true) ?? '—' : text ?? '—'
  }
}

export function numberOf(raw: string) {
  return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim()) ? Number(raw) : Number.NaN
}

export function useInput(initial: string | number) {
  const [raw, set] = useState(String(initial))
  const value = numberOf(raw)
  return { raw, set, value, optionalValue: raw.trim() ? value : undefined }
}

interface FieldProps {
  label: string
  raw: string
  set: (v: string) => void
  source?: boolean
  optional?: boolean
  unit?: string
  exact?: string
}
export function FormulaField({ label, raw, set, source, optional, unit, exact = raw }: FieldProps) {
  const { t } = useI18n()
  const invalid = !!raw && !Number.isFinite(numberOf(raw))
  const caption = label + (unit ? ' · ' + unit : '')
  function change(value: string) {
    const clean = value.replace(/[−－]/g, '-').replace(/[，,。]/g, '.')
    set(/nan|infinity/i.test(clean) ? '' : clean)
  }
  return <div className={'field' + (source ? ' source' : '')}
    data-record={raw ? caption + (source ? t('（输入）', ' (input)') : '') + ' = ' + raw : undefined}>
    <label><span>{caption}</span>
      <input type="text" inputMode="decimal" autoComplete="off" spellCheck={false} value={raw}
        placeholder={optional ? t('可选', 'Optional') : '—'} aria-invalid={invalid}
        onFocus={e => e.currentTarget.select()} onChange={e => change(e.target.value)} />
    </label>
    <button className="sign" aria-label={caption + t(' 切换正负号', ' Toggle sign')} onMouseDown={e => e.preventDefault()}
      onClick={() => change(exact.startsWith('-') ? exact.slice(1) : '-' + exact.replace(/^\+/, ''))}><Minus size={15}/></button>
    {invalid && <small>{t('请输入有效数字', 'Enter a valid number')}</small>}
  </div>
}

export function useLinked<K extends string>(initial: K, start: number) {
  const [source, setSource] = useState({ key: initial, raw: String(start) })
  const display = useDisplay()
  const set = (key: K, raw: string) => setSource({ key, raw })
  function field(key: K, label: string, value?: number | null) {
    const active = source.key === key
    return <FormulaField key={key} label={label} source={active} exact={!active && value != null ? String(value) : undefined}
      raw={active ? source.raw : value == null ? '' : display(value)} set={raw => set(key, raw)} />
  }
  function fields(rows: readonly (readonly [K, string])[], values?: Partial<Record<K, number | null>> | null) {
    return rows.map(([key, label]) => field(key, label, values?.[key]))
  }
  return { ...source, value: numberOf(source.raw), set, field, fields }
}

export function Panel({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  const { t } = useI18n()
  return <section className="panel">
    <div className="line"><h2 data-record={t('【' + title + '】', '[' + title + ']')}>{title}</h2>{aside}</div>
    {children}
  </section>
}

export function Choices<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (key: T) => void
}) {
  return <div className="choices" role="group" aria-label={label}>
    {options.map(([k, text]) => <button key={k} aria-pressed={value === k}
      data-record={value === k ? label + ' · ' + text : undefined} onClick={() => onChange(k)}>{text}</button>)}
  </div>
}

export function ErrorHint({ children }: { children: ReactNode }) {
  return <p role="alert" data-invalid className="hint error"><CircleAlert size={17}/>{children}</p>
}
export function Warning({ text }: { text: string }) {
  return <p role="status" data-record={text} className="hint warning"><AlertTriangle size={18}/>{text}</p>
}

type Row = readonly [string, number | string | null, string?]
export function Results({ rows, highlight = false }: { rows: readonly Row[]; highlight?: boolean }) {
  const { t } = useI18n()
  const display = useDisplay()
  return <dl className={highlight ? 'results emphasis' : 'results'}>
    {rows.map(([label, value, unit]) => {
      const text = typeof value === 'string' ? value : display(value)
      const result = text === '—' ? t('无有限值', 'No finite value') : text + (unit ? ' ' + unit : '')
      return <div key={label} data-record={label + ' = ' + result}><dt>{label}</dt><dd>{result}</dd></div>
    })}
  </dl>
}

export function useImpedance(initial: number, alternate = 75) {
  const { t } = useI18n()
  const [mode, set] = useState<number | 'custom'>(initial)
  const custom = useInput(initial)
  return {
    ohms: mode === 'custom' ? custom.value : mode,
    control: <>
      <Choices<number | 'custom'> label={t('系统阻抗', 'System impedance')} value={mode} onChange={set}
        options={[[50, '50 Ω'], [alternate, alternate + ' Ω'], ['custom', t('自定义', 'Custom')]]} />
      {mode === 'custom' && <FormulaField label={t('自定义阻抗', 'Custom impedance')} unit="Ω" {...custom}/>}
    </>,
  }
}
