import { useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, BookOpen, ChevronDown, Copy, RotateCcw, Save, Star } from 'lucide-react'
import { tools, type ToolId } from '../data/toolCatalog'

export type RecordResult = (title: string, text: string, copy: boolean) => void
export interface FavoriteProps {
  favorites: ToolId[]
  toggleFavorite: (id: ToolId) => void
}

export function Favorite({ id, favorites, toggleFavorite }: FavoriteProps & { id: ToolId }) {
  const active = favorites.includes(id)
  return <button className="icon star" aria-pressed={active}
    aria-label={(active ? '取消收藏' : '收藏') + tools[id].title} onClick={() => toggleFavorite(id)}>
    <Star size={20} fill={active ? 'currentColor' : 'none'}/>
  </button>
}

export function RecordPanel({ title, record, children }: {
  title: string; record: RecordResult; children: ReactNode
}) {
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
    const lines = Array.from(container.querySelectorAll<HTMLElement>('[data-record]'), el => el.dataset.record)
      .filter((line, i, all) => !line?.startsWith('【') || (all[i + 1] && !all[i + 1]?.startsWith('【')))
    record(title, [title, ...lines].join('\n'), copy)
  }
  return <>
    <div ref={body} key={revision} className="stack">{children}</div>
    <div className="actions">
      <button className="primary" onClick={() => submit(true)}><Copy size={17}/>复制结果</button>
      <button onClick={() => submit(false)}><Save size={17}/>保存</button>
      <button onClick={() => { setRevision(r => r + 1); window.scrollTo(0, 0) }}><RotateCcw size={17}/>重置</button>
    </div>
  </>
}

export function CalculatorShell({ id, back, record, children, ...favorite }: FavoriteProps & {
  id: ToolId; back: () => void; record: RecordResult; children: ReactNode
}) {
  const tool = tools[id]
  return <>
    <div className="calc-head">
      <button className="icon" aria-label="返回" onClick={back}><ArrowLeft/></button>
      <h1>{tool.title}</h1><Favorite id={id} {...favorite}/>
    </div>
    <RecordPanel title={tool.title} record={record}>{children}</RecordPanel>
    <details className="panel formulas">
      <summary><BookOpen size={19}/>公式原理与工程避坑<ChevronDown size={18}/></summary>
      <p className="equation">{tool.formula}</p>
      <h3>适用条件</h3><p>{tool.context}</p>
      <h3>工程避坑</h3><p>{tool.pitfall}</p>
    </details>
  </>
}
