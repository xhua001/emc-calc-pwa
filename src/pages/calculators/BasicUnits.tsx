import { useI18n } from '../../i18n'
import { useState } from 'react'
import { applyDbDelta, basicUnits, cascadeGain, dbRatios, impedanceDbOhm, sineWave,
  type BasicUnit, type DbDeltaKind, type ImpedanceUnit, type RatioUnit, type SineWaveUnit } from '../../engine'
import { Choices, ErrorHint, FormulaField, Panel, Results, numberOf, useImpedance, useInput, useLinked, useSettings } from '../../components/FormulaField'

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
      <Panel title={t('电压 · 有效值', 'RMS voltage')}>{group('dBuV', 'V', 'mV', 'uV', 'dBV', 'dBmV')}</Panel>
      <Panel title={t('电流 · 有效值', 'RMS current')}>{group('dBuA', 'A', 'mA', 'uA', 'dBA')}</Panel>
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
  const { t } = useI18n()
  const [stages, set] = useState(['10', '-3'])
  const r = cascadeGain(stages.map(numberOf))
  return <Panel title={t('多级增益累加', 'Cascaded gain')}>
    <p>{t('增益填正值，衰减填负值。', 'Enter positive gain and negative attenuation.')}</p>
    <div className="grid">{stages.map((raw, i) => <FormulaField key={i} label={t('第 ' + (i + 1) + ' 级', 'Stage ' + (i + 1))} unit="dB"
      raw={raw} set={v => set(stages.map((s, j) => i === j ? v : s))}/>)}</div>
    <div className="line">
      <button className="link" onClick={() => set([...stages, '0'])}>{t('添加一级', 'Add stage')}</button>
      <button className="link" disabled={stages.length < 2} onClick={() => set(stages.slice(0, -1))}>{t('移除末级', 'Remove last')}</button>
    </div>
    {r ? <Results highlight rows={[[t('总增益', 'Total gain'), r.dB, 'dB'], [t('功率比', 'Power ratio'), r.powerRatio], [t('幅度比', 'Amplitude ratio'), r.amplitudeRatio]]}/>
      : <ErrorHint>{t('请检查各级的增益值。', 'Check the gain of each stage.')}</ErrorHint>}
  </Panel>
}

type VoltageScale = 'V' | 'mV' | 'uV'

function SineVoltages() {
  const { t } = useI18n()
  const [unit, setUnit] = useState<VoltageScale>('V')
  const input = useLinked<SineWaveUnit>('Vrms', 1)
  const r = sineWave(input.key, input.value)
  const converted = basicUnits(unit, input.value)
  function changeUnit(next: VoltageScale) {
    if (next === unit || (r && !converted)) return
    if (converted) input.set(input.key, String(converted[next]))
    setUnit(next)
  }
  const suffix = ' · ' + unitLabel(unit)
  return <Panel title={t('正弦波电压互算', 'Sine wave voltages')}>
    <Choices<VoltageScale> label={t('电压单位', 'Voltage unit')} value={unit} onChange={changeUnit}
      options={[['V','V'], ['mV','mV'], ['uV','μV']]}/>
    <div className="grid">{input.fields([
      ['Vpk', t('峰值 Vpk', 'Peak Vpk') + suffix], ['Vrms', t('有效值 Vrms', 'RMS Vrms') + suffix],
      ['Vavg', t('整流平均值 Vavg', 'Rectified mean Vavg') + suffix], ['Vpp', t('峰峰值 Vpp', 'Peak-to-peak Vpp') + suffix],
    ], r)}</div>
    {!r && <ErrorHint>{t('请填写大于零的电压。', 'Enter a positive voltage.')}</ErrorHint>}
    {r && !converted && <p role="status" className="hint warning">{t('超出单位换算范围，保留当前单位。', 'Outside the conversion range. The current unit is unchanged.')}</p>}
    <svg className="sine-diagram" viewBox="0 0 340 154" role="img"
      aria-label={t('正弦波的峰值、有效值、全波整流平均值和峰峰值', 'Sine wave with peak, RMS, full-wave rectified mean and peak-to-peak levels')}>
      <g fill="none" stroke="currentColor">
        <path d="M44 77H328M48 10V144" opacity=".5"/>
        <path d="M44 17H288M44 35H167M48 39H175L186 52H198M228 137H288" strokeDasharray="4 3"/>
        <path d="M284 17V137M279 22L284 17L289 22M279 132L284 137L289 132"/>
        <path d="M48 77C68 45.6 86 17 108 17S148 45.6 168 77S206 137 228 137S268 108.4 288 77"
          stroke="var(--green)" strokeWidth="3" strokeLinecap="round"/>
      </g>
      <text x="9" y="21">Vpk</text><text x="5" y="40">Vrms</text>
      <text x="201" y="56">Vavg</text><text x="295" y="69">Vpp</text><text x="30" y="81">0</text>
    </svg>
    <p>{t('Vavg 为全波整流后的平均值。', 'Vavg is the mean after full-wave rectification.')}</p>
  </Panel>
}

function DbDelta() {
  const { t } = useI18n()
  const [kind, setKind] = useState<DbDeltaKind>('power')
  const [amplitude, setAmplitude] = useState('V')
  const unit = kind === 'power' ? 'W' : amplitude
  const base = useInput(1)
  const delta = useInput(6)
  const r = applyDbDelta(kind, base.value, delta.value)
  return <Panel title={t('按 dB 增量推新值', 'Apply a dB change')}>
    <Choices<DbDeltaKind> label={t('物理量', 'Quantity')} value={kind} onChange={setKind} options={[
      ['power', t('功率 · 10 log', 'Power · 10 log')], ['amplitude', t('幅度 · 20 log', 'Amplitude · 20 log')],
    ]}/>
    {kind === 'amplitude' && <Choices label={t('幅度单位', 'Amplitude unit')} value={amplitude} onChange={setAmplitude}
      options={[['V','V'], ['A','A'], ['V/m','V/m']]}/>}
    <div className="grid">
      <FormulaField label={t('原值', 'Initial value')} unit={unit} {...base}/>
      <FormulaField label={t('增量 ΔdB', 'Change ΔdB')} {...delta}/>
    </div>
    {r ? <Results highlight rows={[[t('新值', 'New value'), r.newValue, unit], [t('倍数', 'Ratio'), r.ratio, '×']]}/>
      : <ErrorHint>{t('原值须大于零，增量可以为负。', 'Enter a positive initial value. The change can be negative.')}</ErrorHint>}
  </Panel>
}

function ImpedanceConversion() {
  const { t } = useI18n()
  const input = useLinked<ImpedanceUnit>('ohm', 50)
  const r = impedanceDbOhm(input.key, input.value)
  return <Panel title={t('阻抗换算 · Ω ↔ dBΩ', 'Impedance · Ω ↔ dBΩ')}>
    <div className="grid">{input.fields([['ohm', 'Ω'], ['dBOhm', 'dBΩ']], r)}</div>
    {!r && <ErrorHint>{t('阻抗须大于 0 Ω，dBΩ 可为负值。', 'Use a positive impedance in Ω. Negative dBΩ values are valid.')}</ErrorHint>}
  </Panel>
}

export function BasicUnits() {
  const { t } = useI18n()
  const [mode, set] = useState('units')
  return <>
    <Choices label={t('换算类型', 'Conversion')} value={mode} onChange={set} options={[
      ['units', t('功率 / 电压 / 电流', 'Power / voltage / current')], ['db', t('dB 比值与累加', 'Ratios & gain')],
      ['sine', t('正弦波', 'Sine wave')], ['delta', t('dB 增量', 'dB change')], ['impedance', 'Ω ↔ dBΩ'],
    ]}/>
    {mode === 'units' && <Units/>}
    {mode === 'db' && <><Ratios/><Cascade/></>}
    {mode === 'sine' && <SineVoltages/>}
    {mode === 'delta' && <DbDelta/>}
    {mode === 'impedance' && <ImpedanceConversion/>}
  </>
}
