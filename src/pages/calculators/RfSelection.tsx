import { useI18n } from '../../i18n'
import { useState } from 'react'
import { CABLES, cableLength, cableLoss, selectConnectors, type CableName } from '../../engine'
import { normalize } from '../../data/toolCatalog'
import { Choices, ErrorHint, FormulaField, Panel, Results, useInput, useLinked } from '../../components/FormulaField'
import { ConnectorTable } from '../StandardsPage'

function Connectors() {
  const { t } = useI18n()
  const [term, search] = useState('')
  const [impedance, set] = useState(0)
  const f = useInput('')
  const power = useInput('')
  const keyword = normalize(term)
  const items = selectConnectors({ frequencyMHz: f.optionalValue, impedanceOhm: impedance || undefined, powerW: power.optionalValue })
    ?.filter(c => {
      const name = c.name.replace('N型', 'Type N').replace('（K型）', ' (K)')
      const coupling = c.coupling === '卡口' ? 'Bayonet' : c.coupling === '快插' ? 'Snap-on' : 'Threaded'
      return normalize([c.name, c.application, c.coupling, name, coupling].join(' ')).includes(keyword)
    })
  return <Panel title={t('射频接头筛选', 'RF connector selection')}>
    <label className="single" data-record={term ? t('关键词 · ', 'Keyword · ') + term : undefined}>{t('关键词', 'Keyword')}
      <input type="search" placeholder={t('型号、连接方式或使用场景', 'Model, coupling or application')} value={term} onChange={e => search(e.target.value)}/>
    </label>
    <Choices label={t('接头阻抗', 'Connector impedance')} value={impedance} onChange={set} options={[[0,t('全部阻抗', 'All impedances')], [50,'50 Ω'], [75,'75 Ω']]}/>
    <div className="grid">
      <FormulaField label={t('频率', 'Frequency')} unit="MHz" optional {...f}/>
      <FormulaField label={t('参考平均功率', 'Typical average power')} unit="W" optional {...power}/>
    </div>
    {!items ? <ErrorHint>{t('频率须大于零，参考功率须非负。', 'Frequency must be positive and power must be non-negative.')}</ErrorHint> : !items.length ?
      <p data-record={t('无匹配接头', 'No matching connectors')}>{t('没有符合条件的接头，请调整筛选条件。', 'No matching connectors. Adjust the filters.')}</p> : <>
        <h3>{t('符合条件 · ' + items.length + ' 种', 'Matches · ' + items.length)}</h3>
        <ConnectorTable items={items}/>
      </>}
  </Panel>
}

function Coax() {
  const { t } = useI18n()
  const [name, set] = useState<CableName>('RG58')
  const f = useInput(100)
  const input = useLinked<'length' | 'loss'>('length', 3)
  const length = input.key === 'length' ? input.value : cableLength(name, f.value, input.value)
  const r = length == null ? null : cableLoss(name, f.value, length)
  const warning = r && t(r.warning, 'For reference only. Use measured S21 for calibration.')
  return <Panel title={t('同轴电缆插损', 'Coaxial cable insertion loss')}>
    <label className="single" data-record={t('电缆 · ', 'Cable · ') + name}>{t('电缆型号', 'Cable model')}
      <select value={name} onChange={e => set(e.target.value as CableName)}>
        {CABLES.map(c => <option key={c.name} value={c.name}>{c.name} · ≤ {c.maxGHz} GHz</option>)}
      </select>
    </label>
    <FormulaField label={t('工作频率', 'Frequency')} unit="MHz" {...f}/>
    <div className="grid">{input.field('length',t('线长 · m', 'Length · m'), length)}{input.field('loss',t('参考插损 · dB', 'Estimated insertion loss · dB'), r?.lossDb)}</div>
    {r ? <>
      <Results highlight rows={[[t('单位长度损耗', 'Loss per unit length'), r.dbPerM, 'dB/m'], [t('参考型号', 'Reference model'), r.model]]}/>
      <p data-record={warning ?? undefined}>{warning}</p>
    </> : <ErrorHint>{t('频率、线长和插损须大于零，频率不能超过型号上限。', 'Frequency, length and insertion loss must be positive. Stay within the frequency limit for this model.')}</ErrorHint>}
  </Panel>
}

export function RfSelection() {
  const { t } = useI18n()
  const [tab, set] = useState('connector')
  return <>
    <Choices label={t('类型', 'Type')} value={tab} onChange={set} options={[['connector',t('射频接头', 'RF connectors')], ['coax',t('同轴电缆', 'Coaxial cables')]]}/>
    {tab === 'connector' ? <Connectors/> : <Coax/>}
  </>
}
