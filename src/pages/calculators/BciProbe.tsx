import { useState } from 'react'
import { useI18n } from '../../i18n'
import { AM_PRESETS, BCI_LEVELS, DEFAULT_MARGIN_DB, bciInjection, emClamp150Power } from '../../engine'
import { Choices, ErrorHint, FormulaField, Panel, Results, useInput, useLinked } from '../../components/FormulaField'
import { levelNote } from '../StandardsPage'
import { DriveError, PowerSummary, useDrive } from './Drive'

function EmClamp({ active }: { active: boolean }) {
  const { t } = useI18n()
  const input = useLinked<'V' | 'A'>('V', 10)
  const insertion = useInput(6)
  const cable = useInput(0)
  const margin = useInput(DEFAULT_MARGIN_DB)
  const [mode, setMode] = useState<'CW' | 'AM'>('AM')
  const depth = useInput(80)
  if (!active) return null
  const r = emClamp150Power({
    mode: input.key === 'V' ? 'voltage' : 'current', value: input.value,
    insertionLossDb: insertion.value, cableLossDb: cable.value, marginDb: margin.value,
    modulation: mode === 'AM' ? { type: mode, depthPercent: depth.value } : { type: mode },
  })
  const warning = r && t(r.power.clippingWarning, 'Check peak capability and compression headroom to avoid envelope clipping.')
  return <>
    <Panel title={t('150 Ω 注入 · EM 钳 / CDN', '150 Ω injection · EM clamp / CDN')}>
      <Choices label={t('目标电压', 'Target voltage')} value={input.key === 'V' ? input.raw : ''}
        options={[['1','1 V'], ['3','3 V'], ['10','10 V']]} onChange={v => input.set('V', v)}/>
      <p>{t('填写端口电压或电流的有效值。', 'Enter either RMS voltage or RMS current at the port.')}</p>
      <div className="grid">
        {input.fields([['V', t('目标电压 · V', 'Target voltage · V')], ['A', t('目标电流 · A', 'Target current · A')]], r?.port)}
        <FormulaField label={t('探头插损 IL', 'Insertion loss IL')} unit="dB" {...insertion}/>
        <FormulaField label={t('线损', 'Cable loss')} unit="dB" {...cable}/>
      </div>
    </Panel>
    <Panel title={t('调制与功放余量', 'Modulation and headroom')}>
      <Choices<'CW' | 'AM'> label={t('调制', 'Modulation')} value={mode} onChange={setMode} options={[['CW','CW'], ['AM','AM']]}/>
      {mode === 'AM' && <Choices label={t('调制度预设', 'Modulation presets')} value={depth.raw} onChange={depth.set}
        options={AM_PRESETS.map(v => [String(v), v + '% AM'] as const)}/>}
      <div className="grid">
        {mode === 'AM' && <FormulaField label={t('调制度', 'AM depth')} unit="%" {...depth}/>}
        <FormulaField label={t('功放余量', 'Amplifier margin')} unit="dB" {...margin}/>
      </div>
    </Panel>
    {r ? <>
      <Panel title={t('功放前向功率', 'Forward amplifier power')}>
        <Results highlight rows={[['CW', r.forwardW, 'W'], [t('CW 电平', 'CW level'), r.forwardDbm, 'dBm']]}/>
        <Results rows={[[t('端口功率', 'Port power'), r.portW, 'W'], [t('端口电流', 'Port current'), r.port.mA, 'mA'],
          [t('平均功率', 'Average power'), r.power.averageW, 'W']]}/>
      </Panel>
      <Panel title={t('功放选型', 'Amplifier sizing')}>
        <Results highlight rows={[[t('推荐最小输出', 'Minimum rated output'), r.recommendedW, 'W'],
          [t('对应电平', 'Output level'), r.power.recommendedDbm, 'dBm']]}/>
        <Results rows={[[t('峰值包络功率 PEP', 'Peak envelope power'), r.pepW, 'W'],
          [t('相对 CW 峰值增量', 'Peak above CW'), r.power.peakDb, 'dB']]}/>
        {warning && <p data-record={warning}>{warning}</p>}
      </Panel>
    </> : <ErrorHint>{t('目标值须大于零，插损、线损和余量须非负，AM 调制度应在 0–100% 之间。',
      'Use a positive target, nonnegative losses and margin, and AM depth from 0 to 100%.')}</ErrorHint>}
  </>
}

function CalibrationFixture({ active }: { active: boolean }) {
  const { t } = useI18n()
  const drive = useDrive()
  const probe = useInput(10)
  const input = useLinked<Parameters<typeof bciInjection>[0]>('mA', 100)
  if (!active) return null
  const r = bciInjection(input.key, input.value, { ...drive.options, probeLossDb: probe.value })
  const note = t(levelNote, 'Example currents only. Confirm the level and frequency range in the test plan.')
  return <>
    <Panel title={t('ISO 11452-4 · 校准电流', 'ISO 11452-4 · Calibration current')}>
      <Choices label={t('BCI 等级', 'BCI level')} value={input.key === 'mA' ? input.raw : ''} onChange={v => input.set('mA', v)}
        options={BCI_LEVELS.map(i => [String(i.mA), i.level + ' · ' + i.mA + ' mA'] as const)}/>
      <p data-record={note}>{note}</p>
      <div className="grid">{input.fields([['mA',t('电流 · mA','Current · mA')], ['dBuA',t('电流 · dBμA','Current · dBμA')],
        ['A',t('电流 · A','Current · A')], ['uA',t('电流 · μA','Current · μA')]], r?.port)}</div>
    </Panel>
    <Panel title={t('单个测量端口 · 50 Ω', 'Single measurement port · 50 Ω')}>
      <div className="grid">{input.fields([['V',t('电压 · V','Voltage · V')], ['dBuV',t('电压 · dBμV','Voltage · dBμV')],
        ['W',t('功率 · W','Power · W')], ['dBm',t('功率 · dBm','Power · dBm')]], r?.port)}</div>
      <FormulaField label={t('探头插入损耗', 'Probe insertion loss')} unit="dB" {...probe}/>
    </Panel>
    {drive.controls}
    <Panel title={t('功放前向功率', 'Forward amplifier power')}>
      <div className="grid">{input.fields([['forwardW','CW · W'], ['forwardDbm','CW · dBm']], r)}</div>
      {!r && <DriveError/>}
    </Panel>
    {r && <PowerSummary power={r.power}/>}
  </>
}

export function BciProbe() {
  const { t } = useI18n()
  const [mode, setMode] = useState<50 | 150>(50)
  return <>
    <Choices<50 | 150> label={t('注入模式', 'Injection mode')} value={mode} onChange={setMode}
      options={[[50, '50 Ω · ISO 11452-4 / CS114'], [150, '150 Ω · IEC 61000-4-6 / EM Clamp']]}/>
    {/* Keep each mode's inputs, but expose only the active form to RecordPanel. */}
    <CalibrationFixture active={mode === 50}/>
    <EmClamp active={mode === 150}/>
  </>
}
