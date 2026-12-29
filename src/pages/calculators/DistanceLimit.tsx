import { useI18n } from '../../i18n'
import { useState } from 'react'
import { ArrowLeftRight } from 'lucide-react'
import { DISTANCE_PAIRS_M, DISTANCE_WARNING, distanceLimit, logFreqSlopeInterpolate } from '../../engine'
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
  return <Panel title={compact ? '10 m ↔ 3 m · 20 dB/dec' : t('测试距离与衰减', 'Distance and attenuation')}
    aside={!compact && <button className="link" onClick={swap}><ArrowLeftRight size={16}/>{t('互换', 'Swap')}</button>}>
    {!compact && <>
      <Choices label={t('距离预设', 'Distance presets')} value={preset} options={DISTANCE_PAIRS_M.map(([a,b]) =>
        [a + '/' + b, a + ' m → ' + b + ' m'] as const)}
        onChange={v => {
          const [a,b] = v.split('/')
          from.set(a)
          to.set(b)
          if (mode === 'rounded10' && v !== '10/3') setMode(20)
        }}/>
      <div className="grid">
        <FormulaField label={t('起始距离', 'Initial distance')} unit="m" {...from}/>
        <FormulaField label={t('目标距离', 'Target distance')} unit="m" {...to}/>
      </div>
      <h3>{t('衰减斜率', 'Attenuation slope')} · dB/dec</h3>
      <Choices<Slope> label={t('衰减斜率 dB/dec', 'Attenuation slope dB/dec')} value={mode} onChange={setMode}
        options={[[20,'20'], [40,'40'], ['rounded10',t('简化 10 dB', 'Rounded 10 dB')], ['custom',t('自定义', 'Custom')]]}/>
      {mode === 'custom' && <FormulaField label={t('自定义斜率', 'Custom slope')} unit="dB/dec" {...custom}/>}
    </>}
    <div className="grid">
      {level.field('from', (compact ? '10 m' : t('起始值', 'Initial level')) + ' · dBμV/m', first)}
      {level.field('to', (compact ? '3 m' : t('目标值', 'Target level')) + ' · dBμV/m', last)}
    </div>
    {result && delta != null ? <Results highlight rows={[[t('目标相对起始的增量', 'Level change'), delta, 'dB']]}/>
      : <ErrorHint>{mode === 'rounded10' ? t('简化 10 dB 仅适用 3 m 与 10 m 互换，请核对距离和电平。', 'Rounded 10 dB applies only between 3 m and 10 m. Check distances and levels.') : t('距离与斜率须大于零，请填写有效电平。', 'Use positive distances and slope, and enter a valid level.')}</ErrorHint>}
    {compact ? <p data-record={note}>{note}</p> : <Warning text={t(DISTANCE_WARNING, 'Extrapolate only for pretesting. For certification, use the applicable limit at the actual test distance.')}/>}
  </Panel>
}

function SlopeInterpolation() {
  const { t } = useI18n()
  const [unit, setUnit] = useState('MHz')
  const f1 = useInput(10)
  const v1 = useInput(10)
  const f2 = useInput(100)
  const v2 = useInput(30)
  const target = useInput(31.6228)
  const result = logFreqSlopeInterpolate(f1.value, v1.value, f2.value, v2.value, target.value)
  return <Panel title={t('斜坡限值对数插值', 'Log-frequency limit interpolation')}>
    <p>DO-160 / MIL-STD / CISPR · {t('三个频点共用同一单位。', 'All three frequencies use the selected unit.')}</p>
    <Choices label={t('频率单位', 'Frequency unit')} value={unit} onChange={setUnit}
      options={[['kHz','kHz'], ['MHz','MHz'], ['GHz','GHz']]}/>
    <div className="grid">
      <FormulaField label={t('下限频率 f₁', 'Lower frequency f₁')} unit={unit} {...f1}/>
      <FormulaField label={t('起点限值 V₁', 'Start limit V₁')} unit="dB" {...v1}/>
      <FormulaField label={t('上限频率 f₂', 'Upper frequency f₂')} unit={unit} {...f2}/>
      <FormulaField label={t('终点限值 V₂', 'End limit V₂')} unit="dB" {...v2}/>
    </div>
    <FormulaField label={t('目标频点', 'Target frequency')} unit={unit} {...target}/>
    {result !== null ? <Results highlight rows={[[t('插值限值', 'Interpolated limit'), result, 'dB']]}/>
      : <p className="hint warning" role="status" data-invalid>
        {!(f1.value > 0 && f2.value > f1.value)
          ? t('请按从低到高填写频段，满足 0 < f₁ < f₂。', 'Enter an ascending band with 0 < f₁ < f₂.')
          : target.value < f1.value || target.value > f2.value
            ? t('请将目标频点设在 f₁ 与 f₂ 之间（含端点），区间外不作外推。', 'Choose a target from f₁ to f₂ inclusive. Extrapolation is unavailable.')
            : t('请填写有效的限值和目标频点。', 'Enter valid limits and a target frequency.')}
      </p>}
  </Panel>
}

export function DistanceLimit() {
  const { t } = useI18n()
  const [mode, setMode] = useState('distance')
  return <>
    <Choices label={t('限值计算方式', 'Limit calculation')} value={mode} onChange={setMode} options={[
      ['distance', t('距离换算', 'Distance conversion')], ['slope', t('对数频率斜坡插值', 'Log-frequency interpolation')],
    ]}/>
    {mode === 'distance' ? <><DistancePanel/><LimitTable showWarning={false}/></> : <SlopeInterpolation/>}
  </>
}
