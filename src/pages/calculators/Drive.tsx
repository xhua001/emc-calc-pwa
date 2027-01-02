import { useI18n } from '../../i18n'
import { useState, type ReactNode } from 'react'
import { AM_PRESETS, DEFAULT_MARGIN_DB, modulationPower, pulseTiming, type DriveOptions, type FieldPowerUnit,
  type Modulation, type PowerBasis, type fieldPower } from '../../engine'
import { Choices, ErrorHint, FormulaField, Panel, Results, Warning, useInput, useLinked } from '../../components/FormulaField'

type Power = NonNullable<ReturnType<typeof modulationPower>>
type FieldResult = NonNullable<ReturnType<typeof fieldPower>>

export function useDrive(initial: Modulation['type'] = 'CW') {
  const { t } = useI18n()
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
    const pulse = modulation.type === 'PM' && pulseTiming(modulation)
    if (pulse && pulse.periodS != null) {
      if (next === 'duty') duty.set(String(pulse.dutyPercent))
      if (timing === 'period') prf.set(String(pulse.prfHz))
      if (timing === 'prf') period.set(String(pulse.periodS))
    }
    setTiming(next)
  }
  const controls = <Panel title={t('调制与链路', 'Modulation and RF path')}>
    <Choices<Modulation['type']> label={t('调制', 'Modulation')} value={type} onChange={select} options={[
      ['CW','CW'], ['AM','AM'], ['PM','PM'], ['FM','FM'], ['FSK','FSK'], ['PSK','PSK'], ['PAPR','PAPR'],
    ]}/>
    {type === 'AM' && <>
      <Choices label={t('调制度预设', 'Modulation depth presets')} value={depth.raw} onChange={depth.set}
        options={AM_PRESETS.map(m => [String(m), m + '% AM'] as const)}/>
      <FormulaField label={t('调制度（可自定义）', 'Modulation depth (adjustable)')} unit="%" {...depth}/>
    </>}
    {type === 'PM' && <>
      <Choices<typeof conservation> label={t('校准基准', 'Calibration basis')} value={conservation} onChange={setConservation}
        options={[['peak',t('峰值保持', 'Hold peak power')], ['average',t('平均保持', 'Hold average power')]]}/>
      <Choices<typeof timing> label={t('脉冲参数', 'Pulse parameters')} value={timing} onChange={changeTiming}
        options={[['duty',t('占空比', 'Duty cycle')], ['period',t('脉宽 + 周期', 'Width + period')], ['prf',t('脉宽 + PRF', 'Width + PRF')]]}/>
      {timing === 'duty' ? <>
        <FormulaField label={t('占空比', 'Duty cycle')} unit="%" {...duty}/>
        <p>{t('仅凭占空比无法确定脉宽。切换输入方式后请核对脉冲参数。', 'Duty cycle alone cannot determine pulse width. Check the pulse parameters after switching input modes.')}</p>
      </> :
        <div className="grid">
          <FormulaField label={t('脉宽', 'Pulse width')} unit="s" {...width}/>
          {timing === 'period' ? <FormulaField label={t('周期', 'Period')} unit="s" {...period}/> : <FormulaField label="PRF" unit="Hz" {...prf}/>}
        </div>}
    </>}
    {type === 'PAPR' && <>
      <FormulaField label={t('自定义峰均比', 'Custom PAPR')} unit="dB" {...papr}/>
      <p>{t('以平均功率作为等效 CW 基准。', 'Average power serves as the equivalent CW reference.')}</p>
    </>}
    <div className="grid">
      <FormulaField label={t('线缆及系统损耗', 'Cable and system loss')} unit="dB" {...loss}/>
      <FormulaField label={t('功放余量', 'PA headroom')} unit="dB" {...margin}/>
    </div>
  </Panel>
  return { options, controls }
}

export function DriveError() {
  const { t } = useI18n()
  return <ErrorHint>{t('请检查输入。线性值须大于零，损耗、余量与峰均比须非负。AM 调制度为 0–100%，PM 占空比须大于 0 且不超过 100%，脉宽不能超过周期。', 'Check the inputs. Linear values must be positive. Loss, headroom and PAPR must be non-negative. Use 0–100% AM depth and a PM duty cycle above 0% and up to 100%. Pulse width cannot exceed the period.')}</ErrorHint>
}

export function PowerSummary({ power: p }: { power: Power }) {
  const { t } = useI18n()
  const clippingWarning = t(p.clippingWarning, 'Insufficient linear PA output can clip the envelope. Check peak power and compression headroom.')
  return <Panel title={t('功放选型', 'PA selection')}>
    <Results highlight rows={[[t('推荐最小输出', 'Recommended minimum output'), p.recommendedW, 'W'], [t('对应电平', 'Output level'), p.recommendedDbm, 'dBm']]}/>
    <p data-record={clippingWarning}>{clippingWarning}</p>
    {p.warning && <Warning text={t(p.warning, 'Filtering may cause envelope ripple. Allow extra headroom for PAPR.')}/>}
    <Results rows={[
      [t('峰值包络功率', 'Peak envelope power'), p.pepW, 'W'], [t('峰值电平', 'Peak level'), p.pepDbm, 'dBm'], [t('相对 CW 峰值增量', 'Peak relative to CW'), p.peakDb, 'dB'],
      [t('峰值功率比', 'Peak power ratio'), p.peakRatio, t('倍', '×')], [t('包络幅度比', 'Envelope amplitude ratio'), p.envelopeRatio, t('倍', '×')],
      [t('平均功率', 'Average power'), p.averageW, 'W'], [t('平均电平', 'Average level'), p.averageDbm, 'dBm'], [t('相对 CW 平均增量', 'Average relative to CW'), p.averageDb, 'dB'],
      [t('平均功率比', 'Average power ratio'), p.averageRatio, t('倍', '×')], [t('峰均比 PAPR', 'Peak-to-average ratio (PAPR)'), p.paprDb, 'dB'],
    ]}/>
    {p.timing && <Results rows={[[t('占空比', 'Duty cycle'), p.timing.dutyPercent, '%']]}/>}
    {p.timing?.periodS != null && <Results rows={[[t('重复周期', 'Repetition period'), p.timing.periodS, 's'], ['PRF', p.timing.prfHz, 'Hz']]}/>}
  </Panel>
}

export function FieldDrive<R extends FieldResult>({ drive, calculate, detail, start = 100, initial = 'VPerM' }: {
  drive: ReturnType<typeof useDrive>
  calculate: (unit: FieldPowerUnit, value: number, options: DriveOptions) => R | null
  detail?: (r: R) => ReactNode
  start?: number
  initial?: FieldPowerUnit
}) {
  const { t } = useI18n()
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
    <Panel title={t('场强与功放输出', 'Field strength and PA output')}>
      <div className="grid">
        {input.fields([['VPerM',t('场强 · V/m', 'Field strength · V/m')], ['dBuVPerM',t('场强 · dBμV/m', 'Field strength · dBμV/m')]], r)}
        {input.field('W', 'CW · W', r?.cwW)}
        {input.field('dBm', 'CW · dBm', r?.cwDbm)}
        {input.fields([['pepW',t('峰值 PEP · W', 'Peak envelope power · W')], ['averageW',t('平均功率 · W', 'Average power · W')]], r)}
      </div>
      {r ? <>
        <Results rows={[[t('线损后 CW 功率', 'CW power after cable loss'), r.inputW, 'W']]}/>
        {detail?.(r)}
      </> : <DriveError/>}
    </Panel>
    {r && <PowerSummary power={r}/>}
  </>
}
