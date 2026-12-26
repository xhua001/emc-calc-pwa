import { useI18n } from '../../i18n'
import { useState } from 'react'
import { basicUnits, cascadeGain, dbRatios, type BasicUnit, type RatioUnit } from '../../engine'
import { Choices, ErrorHint, FormulaField, Panel, Results, numberOf, useImpedance, useLinked, useSettings } from '../../components/FormulaField'

const units: BasicUnit[] = ['dBm', 'dBuV', 'mW', 'V', 'dBuA', 'W', 'uW', 'dBW', 'mV', 'uV', 'dBV', 'dBmV', 'A', 'mA', 'uA', 'dBA']
const unitLabel = (unit: BasicUnit) => unit.replace('u', 'μ')

function QuickPair({ input, result }: {
  input: ReturnType<typeof useLinked<BasicUnit>>
  result: ReturnType<typeof basicUnits>
}) {
  const { t } = useI18n()
  const [pair, setPair] = useState<BasicUnit[]>(['dBm', 'dBuV'])
  function choose(index: number, unit: BasicUnit) {
    setPair(pair.map((current, i) => i === index ? unit : current === unit ? pair[index] : current))
  }
  // Switching units changes only the view. Keep the original source for later impedance changes.
  return <>
    <div className="grid">{pair.map((unit, index) => {
      const active = input.key === unit
      const name = unitLabel(unit)
      return <div className="unit-pair" key={index}>
        <select aria-label={index ? t('右侧单位', 'Right unit') : t('左侧单位', 'Left unit')} value={unit}
          disabled={!result && active} onChange={e => choose(index, e.target.value as BasicUnit)}>
          {units.map(u => <option key={u} value={u}>{unitLabel(u)}</option>)}
        </select>
        {input.field(unit, name, result?.[unit])}
      </div>
    })}</div>
    {!pair.includes(input.key) && <button className="link" onClick={() => choose(0, input.key)}
      data-record={t('原始输入 = ', 'Original input = ') + input.raw + ' ' + unitLabel(input.key)}>
      {t('恢复原始输入', 'Restore input')} {input.raw} {unitLabel(input.key)}
    </button>}
  </>
}

export function Units({ compact = false }) {
  const { t } = useI18n()
  const z = useImpedance(useSettings().impedance)
  const input = useLinked<BasicUnit>('dBm', 0)
  const r = basicUnits(input.key, input.value, z.ohms)
  function group(...groupUnits: BasicUnit[]) {
    return <div className="grid">{groupUnits.map(u => input.field(u, unitLabel(u), r?.[u]))}</div>
  }
  return <>
    <Panel title={compact ? t('电平换算', 'Level conversion') : t('系统阻抗与功率', 'Impedance and power')}>
      {z.control}
      {!r && <ErrorHint>{t('阻抗和线性量须大于零，对数单位可填负数。请检查数值范围。', 'Impedance and linear values must be positive. Logarithmic units can be negative. Check the range.')}</ErrorHint>}
      {compact ? <QuickPair input={input} result={r}/> : group('dBm', 'W', 'mW', 'uW', 'dBW')}
    </Panel>
    {!compact && <>
      <Panel title="电压 · 有效值">{group('dBuV', 'V', 'mV', 'uV', 'dBV', 'dBmV')}</Panel>
      <Panel title="电流 · 有效值">{group('dBuA', 'A', 'mA', 'uA', 'dBA')}</Panel>
    </>}
  </>
}

export function Ratios() {
  const { t } = useI18n()
  const input = useLinked<RatioUnit>('dB', 6)
  const r = dbRatios(input.key, input.value)
  return <Panel title={t('dB 与线性比值', 'dB and linear ratios')}>
    <div className="grid thirds">{input.fields([['dB', t('增益 dB', 'Gain dB')], ['powerRatio', t('功率比', 'Power')], ['amplitudeRatio', t('幅度比', 'Amplitude')]], r)}</div>
    {!r && <ErrorHint>{t('请填写有效增益，线性比值须大于零。', 'Enter a valid gain and positive linear ratios.')}</ErrorHint>}
  </Panel>
}

function Cascade() {
  const [stages, set] = useState(['10', '-3'])
  const r = cascadeGain(stages.map(numberOf))
  return <Panel title="多级增益累加">
    <p>增益填正值，衰减填负值。</p>
    <div className="grid">{stages.map((raw, i) => <FormulaField key={i} label={'第 ' + (i + 1) + ' 级'} unit="dB"
      raw={raw} set={v => set(stages.map((s, j) => i === j ? v : s))}/>)}</div>
    <div className="line">
      <button className="link" onClick={() => set([...stages, '0'])}>添加一级</button>
      <button className="link" disabled={stages.length < 2} onClick={() => set(stages.slice(0, -1))}>移除末级</button>
    </div>
    {r ? <Results highlight rows={[['总增益', r.dB, 'dB'], ['功率比', r.powerRatio], ['幅度比', r.amplitudeRatio]]}/>
      : <ErrorHint>请检查各级的增益值。</ErrorHint>}
  </Panel>
}

export function BasicUnits() {
  const [mode, set] = useState('units')
  return <>
    <Choices label="换算类型" options={[['units', '功率 / 电压 / 电流'], ['db', 'dB 比值与累加']]} value={mode} onChange={set}/>
    {mode === 'units' ? <Units/> : <><Ratios/><Cascade/></>}
  </>
}
