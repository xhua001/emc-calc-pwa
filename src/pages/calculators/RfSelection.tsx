import { useState } from 'react'
import { CABLES, cableLength, cableLoss, selectConnectors, type CableName } from '../../engine'
import { normalize } from '../../data/toolCatalog'
import { Choices, ErrorHint, FormulaField, Panel, Results, useInput, useLinked } from '../../components/FormulaField'
import { ConnectorTable } from '../StandardsPage'

function Connectors() {
  const [term, search] = useState('')
  const [impedance, set] = useState(0)
  const f = useInput('')
  const power = useInput('')
  const items = selectConnectors({ frequencyMHz: f.optionalValue, impedanceOhm: impedance || undefined, powerW: power.optionalValue })
    ?.filter(c => normalize([c.name, c.application, c.coupling].join(' ')).includes(normalize(term)))
  return <Panel title="射频接头筛选">
    <label className="single" data-record={term ? '关键词 · ' + term : undefined}>关键词
      <input type="search" placeholder="型号、连接方式或使用场景" value={term} onChange={e => search(e.target.value)}/>
    </label>
    <Choices label="接头阻抗" value={impedance} onChange={set} options={[[0,'全部阻抗'], [50,'50 Ω'], [75,'75 Ω']]}/>
    <div className="grid">
      <FormulaField label="频率" unit="MHz" optional {...f}/>
      <FormulaField label="参考平均功率" unit="W" optional {...power}/>
    </div>
    {!items ? <ErrorHint>频率须大于零，参考功率须非负。</ErrorHint> : !items.length ?
      <p data-record="无匹配接头">没有符合条件的接头，请调整筛选条件。</p> : <>
        <h3>符合条件 · {items.length} 种</h3>
        <ConnectorTable items={items}/>
      </>}
  </Panel>
}

function Coax() {
  const [name, set] = useState<CableName>('RG58')
  const f = useInput(100)
  const input = useLinked<'length' | 'loss'>('length', 3)
  const length = input.key === 'length' ? input.value : cableLength(name, f.value, input.value)
  const r = length == null ? null : cableLoss(name, f.value, length)
  return <Panel title="同轴电缆插损">
    <label className="single" data-record={'电缆 · ' + name}>电缆型号
      <select value={name} onChange={e => set(e.target.value as CableName)}>
        {CABLES.map(c => <option key={c.name} value={c.name}>{c.name} · ≤ {c.maxGHz} GHz</option>)}
      </select>
    </label>
    <FormulaField label="工作频率" unit="MHz" {...f}/>
    <div className="grid">{input.field('length','线长 · m', length)}{input.field('loss','参考插损 · dB', r?.lossDb)}</div>
    {r ? <>
      <Results highlight rows={[['单位长度损耗', r.dbPerM, 'dB/m'], ['参考型号', r.model]]}/>
      <p data-record={r.warning}>{r.warning}</p>
    </> : <ErrorHint>频率、线长和插损须大于零，频率不能超过型号上限。</ErrorHint>}
  </Panel>
}

export function RfSelection() {
  const [tab, set] = useState('connector')
  return <>
    <Choices label="类型" value={tab} onChange={set} options={[['connector','射频接头'], ['coax','同轴电缆']]}/>
    {tab === 'connector' ? <Connectors/> : <Coax/>}
  </>
}
