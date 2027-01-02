import { useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, BookOpen, ChevronDown, Copy, RotateCcw, Save, Star } from 'lucide-react'
import { useI18n } from '../i18n'
import { copyText } from '../utils/storage'
import { tools, type ToolId } from '../data/toolCatalog'

export type RecordResult = (title: string, text: string, copy: boolean) => void
export interface FavoriteProps {
  favorites: ToolId[]
  toggleFavorite: (id: ToolId) => void
}

export function Favorite({ id, favorites, toggleFavorite }: FavoriteProps & { id: ToolId }) {
  const { t } = useI18n()
  const active = favorites.includes(id)
  return <button className="icon star" aria-pressed={active}
    aria-label={(active ? t('取消收藏', 'Unpin ') : t('收藏', 'Pin ')) + t(tools[id].title, tools[id].titleEn)} onClick={() => toggleFavorite(id)}>
    <Star size={20} fill={active ? 'currentColor' : 'none'}/>
  </button>
}

// Native WebViews can silently discard blob downloads. Copy the full export without adding it to history.
export function useFileExport() {
  const { t } = useI18n()
  const [status, setStatus] = useState<'copied' | 'copyError' | 'failed'>()
  async function exportFile(content: string | null, filename: string) {
    if (!content) return setStatus('failed')
    setStatus(undefined)
    try {
      if ((window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()) {
        setStatus(await copyText(content) ? 'copied' : 'copyError')
        return
      }
      const type = filename.endsWith('.json') ? 'application/json' : 'text/csv;charset=utf-8'
      const link = document.createElement('a')
      const url = URL.createObjectURL(new Blob([content], { type }))
      try {
        link.href = url
        link.download = filename
        document.body.appendChild(link)
        link.click()
      } finally {
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    } catch { setStatus('failed') }
  }
  const feedback = status === 'copied'
    ? <p role="status">{t('导出内容已复制到剪贴板，请粘贴保存。', 'Export copied to the clipboard. Paste it to save.')}</p>
    : status && <p className="hint error" role="alert">{status === 'copyError'
      ? t('复制失败，请检查剪贴板权限。', 'Copy failed. Check clipboard permissions.')
      : t('导出失败，请检查数据和下载权限。', 'Export failed. Check data and download permissions.')}</p>
  return { exportFile, feedback }
}

export function RecordPanel({ title, record, children }: {
  title: string; record: RecordResult; children: ReactNode
}) {
  const { t } = useI18n()
  const body = useRef<HTMLDivElement>(null)
  const [revision, setRevision] = useState(0)
  function submit(copy: boolean) {
    const container = body.current
    if (!container) return
    const invalid = container.querySelector('[data-invalid], [aria-invalid="true"]')
    if (invalid) {
      invalid.scrollIntoView({ block: 'center' })
      return
    }
    // Only the active form is mounted. Read its labeled values in display order.
    const lines = Array.from(container.querySelectorAll<HTMLElement>('[data-record]'))
      .filter((el, i, all) => el.tagName !== 'H2' || (all[i + 1] && all[i + 1].tagName !== 'H2'))
      .map(el => el.dataset.record)
    const summary = container.querySelector<HTMLElement>('[data-summary]')?.dataset.summary
    record(title, [title, ...(summary ? [summary] : lines)].join('\n'), copy)
  }
  return <>
    <div ref={body} key={revision} className="stack">{children}</div>
    <div className="actions">
      <button className="primary" onClick={() => submit(true)}><Copy size={17}/>{t('复制结果', 'Copy results')}</button>
      <button onClick={() => submit(false)}><Save size={17}/>{t('保存', 'Save')}</button>
      <button onClick={() => { setRevision(r => r + 1); window.scrollTo(0, 0) }}><RotateCcw size={17}/>{t('重置', 'Reset')}</button>
    </div>
  </>
}

export function CalculatorShell({ id, back, record, children, ...favorite }: FavoriteProps & {
  id: ToolId; back: () => void; record: RecordResult; children: ReactNode
}) {
  const { t } = useI18n()
  const tool = tools[id]
  const title = t(tool.title, tool.titleEn)
  return <>
    <div className="calc-head">
      <button className="icon" aria-label={t('返回', 'Back')} onClick={back}><ArrowLeft/></button>
      <h1>{title}</h1><Favorite id={id} {...favorite}/>
    </div>
    <RecordPanel title={title} record={record}>{children}</RecordPanel>
    <details className="panel formulas">
      <summary><BookOpen size={19}/>{t('公式原理与工程避坑', 'Formulas & practical notes')}<ChevronDown size={18}/></summary>
      <p className="equation">{t(tool.formula, tool.formulaEn)}</p>
      <h3>{t('适用条件', 'When to use')}</h3><p>{t(tool.context, tool.contextEn)}</p>
      <h3>{t('工程避坑', 'Common pitfalls')}</h3><p>{t(tool.pitfall, tool.pitfallEn)}</p>
    </details>
  </>
}
