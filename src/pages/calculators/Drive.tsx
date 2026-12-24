import { useState, type ReactNode } from 'react'
import { AM_PRESETS, DEFAULT_MARGIN_DB, modulationPower, pulseTiming, type DriveOptions, type FieldPowerUnit,
  type Modulation, type PowerBasis, type fieldPower } from '../../engine'
import { Choices, ErrorHint, FormulaField, Panel, Results, Warning, useInput, useLinked } from '../../components/FormulaField'

type Power = NonNullable<ReturnType<typeof modulationPower>>
type FieldResult = NonNullable<ReturnType<typeof fieldPower>>

export function useDrive(initial: Modulation['type'] = 'CW') {
  const [type, select] = useState<Modulation['type']>(initial)
  const [timing, setTiming] = useState<'duty' | 'period' | 'prf'>('duty')
  const [conservation, setConservation] = useState<'peak' | 'average'>('peak')
  const depth = useInput(80)
  const duty = useInput(10)
  const width = useInput('0.0001')
  const period = useInput('0.001')
  const prf = useInput(1000)
  const papr = useInput(8)
  const margin = useInput(DEFAULT_MARGIN_DB)
  const loss = useInput(0)
  function configuration(): Modulation {
    switch (type) {
      case 'AM': return { type, depthPercent: depth.value }
      case 'PM':
        if (timing === 'duty') return { type, conservation, dutyPercent: duty.value }
        return timing === 'period' ? { type, conservation, widthS: width.value, periodS: period.value }
          : { type, conservation, widthS: width.value, prfHz: prf.value }
      case 'PAPR': return { type, paprDb: papr.value }
      default: return { type }
    }
  }
  const options: DriveOptions = { modulation: configuration(), marginDb: margin.value, cableLossDb: loss.value }
  function changeTiming(next: typeof timing) {
    if (next === timing) return
    const modulation = configuration()
    const t = modulation.type === 'PM' && pulseTiming(modulation)
    if (t && t.periodS != null) {
      if (next === 'duty') duty.set(String(t.dutyPercent))
      if (timing === 'period') prf.set(String(t.prfHz))
      if (timing === 'prf') period.set(String(t.periodS))
    }
    setTiming(next)
  }
  const controls = <Panel title="调制与链路">
    <Choices<Modulation['type']> label="调制" value={type} onChange={select} options={[
      ['CW','CW'], ['AM','AM'], ['PM','PM'], ['FM','FM'], ['FSK','FSK'], ['PSK','PSK'], ['PAPR','PAPR'],
    ]}/>
    {type === 'AM' && <>
      <Choices label="调制度预设" value={depth.raw} onChange={depth.set}
        options={AM_PRESETS.map(m => [String(m), m + '% AM'] as const)}/>
      <FormulaField label="调制度（可自定义）" unit="%" {...depth}/>
    </>}
    {type === 'PM' && <>
      <Choices<typeof conservation> label="校准基准" value={conservation} onChange={setConservation}
        options={[['peak','峰值保持'], ['average','平均保持']]}/>
      <Choices<typeof timing> label="脉冲参数" value={timing} onChange={changeTiming}
        options={[['duty','占空比'], ['period','脉宽 + 周期'], ['prf','脉宽 + PRF']]}/>
      {timing === 'duty' ? <>
        <FormulaField label="占空比" unit="%" {...duty}/>
        <p>仅凭占空比无法确定脉宽。切换输入方式后请核对脉冲参数。</p>
      </> :
        <div className="grid">
          <FormulaField label="脉宽" unit="s" {...width}/>
          {timing === 'period' ? <FormulaField label="周期" unit="s" {...period}/> : <FormulaField label="PRF" unit="Hz" {...prf}/>}
        </div>}
    </>}
    {type === 'PAPR' && <>
      <FormulaField label="自定义峰均比" unit="dB" {...papr}/>
      <p>以平均功率作为等效 CW 基准。</p>
    </>}
    <div className="grid">
      <FormulaField label="线缆及系统损耗" unit="dB" {...loss}/>
      <FormulaField label="功放余量" unit="dB" {...margin}/>
    </div>
  </Panel>
  return { options, controls }
}

export function DriveError() {
  return <ErrorHint>请检查输入。线性值须大于零，损耗、余量与峰均比须非负。AM 调制度为 0–100%，PM 占空比须大于 0 且不超过 100%，脉宽不能超过周期。</ErrorHint>
}

export function PowerSummary({ power: p }: { power: Power }) {
  return <Panel title="功放选型">
    <Results highlight rows={[['推荐最小输出', p.recommendedW, 'W'], ['对应电平', p.recommendedDbm, 'dBm']]}/>
    <p data-record={p.clippingWarning}>{p.clippingWarning}</p>
    {p.warning && <Warning text={p.warning}/>}
    <Results rows={[
      ['峰值包络功率', p.pepW, 'W'], ['峰值电平', p.pepDbm, 'dBm'], ['相对 CW 峰值增量', p.peakDb, 'dB'],
      ['峰值功率比', p.peakRatio, '倍'], ['包络幅度比', p.envelopeRatio, '倍'],
      ['平均功率', p.averageW, 'W'], ['平均电平', p.averageDbm, 'dBm'], ['相对 CW 平均增量', p.averageDb, 'dB'],
      ['平均功率比', p.averageRatio, '倍'], ['峰均比 PAPR', p.paprDb, 'dB'],
    ]}/>
    {p.timing && <Results rows={[['占空比', p.timing.dutyPercent, '%']]}/>}
    {p.timing?.periodS != null && <Results rows={[['重复周期', p.timing.periodS, 's'], ['PRF', p.timing.prfHz, 'Hz']]}/>}
  </Panel>
}

export function FieldDrive<R extends FieldResult>({ drive, calculate, detail, start = 100, initial = 'VPerM' }: {
  drive: ReturnType<typeof useDrive>
  calculate: (unit: FieldPowerUnit, value: number, options: DriveOptions) => R | null
  detail?: (r: R) => ReactNode
  start?: number
  initial?: FieldPowerUnit
}) {
  const input = useLinked<FieldPowerUnit | PowerBasis>(initial, start)
  const { key, value } = input
  const { modulation, marginDb } = drive.options
  function compute() {
    if (key === 'pepW' || key === 'averageW' || key === 'cwW') {
      const p = modulationPower(value, modulation, key, marginDb)
      return p && calculate('W', p.cwW, drive.options)
    }
    return calculate(key, value, drive.options)
  }
  const r = compute()
  return <>
    {drive.controls}
    <Panel title="场强与功放输出">
      <div className="grid">
        {input.fields([['VPerM','场强 · V/m'], ['dBuVPerM','场强 · dBμV/m']], r)}
        {input.field('W', 'CW · W', r?.cwW)}
        {input.field('dBm', 'CW · dBm', r?.cwDbm)}
        {input.fields([['pepW','峰值 PEP · W'], ['averageW','平均功率 · W']], r)}
      </div>
      {r ? <>
        <Results rows={[['线损后 CW 功率', r.inputW, 'W']]}/>
        {detail?.(r)}
      </> : <DriveError/>}
    </Panel>
    {r && <PowerSummary power={r}/>}
  </>
}
