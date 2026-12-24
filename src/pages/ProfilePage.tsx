import { useState } from 'react'
import { ChevronRight, Copy, HardDrive, Trash2 } from 'lucide-react'
import { Choices, Panel, useSettings } from '../components/FormulaField'
import { tools, type ToolId } from '../data/toolCatalog'
import type { LocalData, Settings } from '../utils/storage'

interface Props {
  data: LocalData
  update: (value: Partial<Settings>) => void
  open: (id: ToolId) => void
  clear: () => void
  copy: (text: string) => void
  offline: string
}
function Toggle({ label, checked, change }: { label: string; checked: boolean; change: () => void }) {
  return <button className="toggle" role="switch" aria-checked={checked} onClick={change}>{label}<span/></button>
}
export function ProfilePage({ data, update, open, clear, copy, offline }: Props) {
  const s = useSettings()
  const [confirming, confirm] = useState(false)
  return <>
    <Panel title="显示与计算">
      <div className="setting"><span>小数位数</span>
        <Choices<Settings['digits']> label="小数位数" value={s.digits} options={[[2,'2'], [3,'3'], [4,'4']]} onChange={digits => update({ digits })}/>
      </div>
      <Toggle label="科学计数法" checked={s.scientific} change={() => update({ scientific: !s.scientific })}/>
      {!s.scientific && <p>非零结果若按当前精度会显示为零，自动改用科学计数法。</p>}
      <div className="setting"><span>默认系统阻抗</span>
        <Choices<Settings['impedance']> label="默认系统阻抗" value={s.impedance} options={[[50,'50 Ω'], [75,'75 Ω']]} onChange={impedance => update({ impedance })}/>
      </div>
      <Toggle label="暗室深色模式" checked={s.dark} change={() => update({ dark: !s.dark })}/>
      <p>固定阻抗的校准夹具、探头和接收机按各自条件计算。</p>
    </Panel>
    <Panel title="我的收藏">
      {data.favorites.length ? data.favorites.map(id =>
        <button className="favorite-row" key={id} onClick={() => open(id)}>{tools[id].title}<ChevronRight size={17}/></button>)
        : <p>点击工具右上角的星标即可收藏并置顶。</p>}
    </Panel>
    <Panel title="计算历史" aside={data.history.length > 0 &&
      <button className="link danger" onClick={() => confirm(true)}><Trash2 size={16}/>清空</button>}>
      {confirming && <div className="confirm">
        <p>清空本机全部计算历史？清空后无法恢复。</p>
        <div className="line">
          <button className="link" onClick={() => confirm(false)}>取消</button>
          <button className="link danger" onClick={() => { clear(); confirm(false) }}>确认清空</button>
        </div>
      </div>}
      <p>保存或复制结果后自动记录，仅保留最近 30 条。</p>
      {data.history.map((entry, index) => <details className="history" key={entry.time + '-' + index}>
        <summary><strong>{entry.title}</strong><small>{new Date(entry.time).toLocaleString('zh-CN')}</small></summary>
        <pre>{entry.text}</pre>
        <button className="link" onClick={() => copy(entry.text)}><Copy size={16}/>复制此记录</button>
      </details>)}
    </Panel>
    <Panel title="离线 PWA" aside={<HardDrive size={19}/>}>
      <p role="status">{offline}</p>
      <p>收藏、设置和历史保存在当前浏览器，清除站点数据会一并移除。</p>
    </Panel>
  </>
}
