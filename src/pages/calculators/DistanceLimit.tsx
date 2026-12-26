import { useI18n } from '../../i18n'
import { useState } from 'react'
import { ArrowLeftRight } from 'lucide-react'
import { DISTANCE_PAIRS_M, DISTANCE_WARNING, distanceLimit } from '../../engine'
import { Choices, ErrorHint, FormulaField, Panel, Results, Warning, useInput, useLinked } from '../../components/FormulaField'
import { LimitTable } from '../StandardsPage'

type Slope = 20 | 40 | 'rounded10' | 'custom'

export function DistancePanel({ compact = false }) {
  const { t } = useI18n()
  const from = useInput(10)
  const to = useInput(3)
  const [mode, setMode] = useState<Slope>(20)
  const custom = useInput(30)
  const slope = mode === 'custom' ? custom.value : mode
  const level = useLinked<'from' | 'to'>('from', 40)
  const direct = level.key === 'from'
  const result = distanceLimit(level.value, direct ? from.value : to.value, direct ? to.value : from.value, slope)
  const first = direct ? level.value : result?.targetDbuvPerM
  const last = direct ? result?.targetDbuvPerM : level.value
  const delta = first == null ? null : distanceLimit(first, from.value, to.value, slope)?.deltaDb
  function swap() {
    from.set(to.raw)
    to.set(from.raw)
    level.set(direct ? 'to' : 'from', level.raw)
  }
  const note = t('仅供预测试，正式判定请查标准限值。', 'For pretesting only. Check standard limits for compliance.')
  const preset = from.raw + '/' + to.raw
  return <Panel title={compact ? '10 m ↔ 3 m · 20 dB/dec' : '测试距离与衰减'}
    aside={!compact && <button className="link" onClick={swap}><ArrowLeftRight size={16}/>互换</button>}>
    {!compact && <>
      <Choices label="距离预设" value={preset} options={DISTANCE_PAIRS_M.map(([a,b]) =>
        [a + '/' + b, a + ' m → ' + b + ' m'] as const)}
        onChange={v => {
          const [a,b] = v.split('/')
          from.set(a)
          to.set(b)
          if (mode === 'rounded10' && v !== '10/3') setMode(20)
        }}/>
      <div className="grid">
        <FormulaField label="起始距离" unit="m" {...from}/>
        <FormulaField label="目标距离" unit="m" {...to}/>
      </div>
      <h3>衰减斜率 · dB/dec</h3>
      <Choices<Slope> label="衰减斜率 dB/dec" value={mode} onChange={setMode}
        options={[[20,'20'], [40,'40'], ['rounded10','简化 10 dB'], ['custom','自定义']]}/>
      {mode === 'custom' && <FormulaField label="自定义斜率" unit="dB/dec" {...custom}/>}
    </>}
    <div className="grid">
      {level.field('from', (compact ? '10 m' : '起始值') + ' · dBμV/m', first)}
      {level.field('to', (compact ? '3 m' : '目标值') + ' · dBμV/m', last)}
    </div>
    {result && delta != null ? <Results highlight rows={[[t('目标相对起始的增量', 'Level change'), delta, 'dB']]}/>
      : <ErrorHint>{mode === 'rounded10' ? '简化 10 dB 仅适用 3 m 与 10 m 互换，请核对距离和电平。' : t('距离与斜率须大于零，请填写有效电平。', 'Use positive distances and slope, and enter a valid level.')}</ErrorHint>}
    {compact ? <p data-record={note}>{note}</p> : <Warning text={DISTANCE_WARNING}/>}
  </Panel>
}

export function DistanceLimit() {
  return <><DistancePanel/><LimitTable showWarning={false}/></>
}
