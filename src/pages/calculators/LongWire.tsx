import { useI18n } from '../../i18n'
import { useState } from 'react'
import { electricalLength, longWireCheck, stripline, wavelength, type LengthUnit } from '../../engine'
import { Choices, ErrorHint, FormulaField, Panel, Results, useImpedance, useInput, useLinked } from '../../components/FormulaField'
import { FieldDrive, useDrive } from './Drive'

function Stripline() {
  const { t } = useI18n()
  const drive = useDrive()
  const z = useImpedance(50, 90)
  const spacing = useLinked<LengthUnit>('mm', 150)
  // Reuse the engine's length representations; only the original input drives stripline.
  const lengths = wavelength(spacing.key, spacing.value)
  const config = { spacing: spacing.value, spacingUnit: spacing.key, impedanceOhm: z.ohms }
  return <>
    <Panel title={t('ISO 11452-5 · 带状线', 'ISO 11452-5 · Stripline')}>
      {z.control}
      <div className="line"><h3>{t('导体板间距', 'Conductor spacing')}</h3></div>
      <div className="grid thirds">{spacing.fields([['mm',t('板距 · mm', 'Spacing · mm')], ['cm',t('板距 · cm', 'Spacing · cm')], ['m',t('板距 · m', 'Spacing · m')]], lengths)}</div>
      <p>{t('任选一个单位输入板距。', 'Enter the spacing in any one unit.')}</p>
    </Panel>
    <FieldDrive drive={drive} calculate={(u, v, options) => stripline(u, v, { ...options, ...config })}
      detail={r => <Results rows={[[t('板间距', 'Plate spacing'), r.spacingM, 'm'], [t('板间电压', 'Voltage between plates'), r.voltageV, 'V']]}/>}/>
  </>
}

function SiteCheck() {
  const { t } = useI18n()
  const source = useLinked<Parameters<typeof longWireCheck>[0]>('dBm', 0)
  const loss = useInput(0)
  const ref = useInput(60)
  const measured = useInput(62)
  const r = longWireCheck(source.key, source.value, ref.value, measured.value, loss.value)
  return <>
    <Panel title={t('CISPR 25 · 长线法', 'CISPR 25 · Long-wire method')}>
      <FormulaField label={t('系统损耗', 'System loss')} unit="dB" {...loss}/>
      <div className="grid">
        {source.field('dBm',t('源功率 · dBm', 'Source power · dBm'), r?.sourceDbm)}
        {source.field('W',t('源功率 · W', 'Source power · W'), r?.sourceW)}
        {source.field('V',t('端接电压 · V', 'Load voltage · V'), r?.loadV)}
        {source.field('dBuV',t('端接电压 · dBμV', 'Load voltage · dBμV'), r?.loadDbuv)}
      </div>
      <p>{t('端接阻抗 50 Ω。损耗仅影响源与端接换算。', 'The load is 50 Ω. Loss only affects conversions between source and load.')}</p>
    </Panel>
    <Panel title={t('ALSE 场地确认', 'ALSE site validation')}>
      <div className="grid">
        <FormulaField label={t('参考场强', 'Reference field')} unit="dBμV/m" {...ref}/>
        <FormulaField label={t('实测场强', 'Measured field')} unit="dBμV/m" {...measured}/>
      </div>
      {r ? <div className={r.pass ? 'pass' : 'fail'}>
        <Results highlight rows={[[t('偏差 ΔE', 'Deviation ΔE'), r.deltaDb, 'dB'], [t('单点判定 ±6 dB', 'Single-point check ±6 dB'), t(r.verdict, r.pass ? 'Pass' : 'Fail')]]}/>
      </div> : <ErrorHint>{t('请检查两项场强、源功率及端接电压，系统损耗不能为负。', 'Check both field strengths, source power and load voltage. System loss must be non-negative.')}</ErrorHint>}
    </Panel>
  </>
}

function ElectricalLength() {
  const { t } = useI18n()
  const length = useInput(1)
  const frequency = useInput(100)
  const er = useInput(1)
  const r = electricalLength(length.value, frequency.value, er.value)
  return <Panel title={t('长线电长度判别', 'Wire length classification')}>
    <div className="grid">
      <FormulaField label={t('导线长度', 'Wire length')} unit="m" {...length}/><FormulaField label={t('工作频率', 'Frequency')} unit="MHz" {...frequency}/>
      <FormulaField label={t('等效介电常数', 'Effective relative permittivity')} {...er}/>
    </div>
    {r ? <>
      <Results rows={[[t('导波波长', 'Guided wavelength'), r.wavelengthM, 'm'], ['L/λg', r.ratio], [t('电长度', 'Electrical length'), r.degrees, '°']]}/>
      <Results highlight rows={[[t('判别结果', 'Classification'), t(r.region,
        r.region === '电短线' ? 'Electrically short wire' : r.region === '长线' ? 'Long wire' : 'Transition region')]]}/>
      <p>{r.region === '电短线' ? t('可按集总参数初估。', 'A lumped model gives a first estimate.')
        : r.region === '长线' ? t('按分布参数处理，注意阻抗匹配。', 'Use a distributed model and check impedance matching.')
        : t('处于 λ/20 至 λ/10，需评估分布效应。', 'Between λ/20 and λ/10, assess distributed effects.')}</p>
    </> : <ErrorHint>{t('导线长度、工作频率和介电常数须大于零。', 'Wire length, frequency and permittivity must be positive.')}</ErrorHint>}
  </Panel>
}

export function LongWire() {
  const { t } = useI18n()
  const [tab, set] = useState('strip')
  return <>
    <Choices label={t('方法', 'Method')} value={tab} onChange={set} options={[['strip',t('带状线', 'Stripline')], ['site',t('长线场地确认', 'Long-wire site validation')], ['length',t('电长度', 'Electrical length')]]}/>
    {tab === 'strip' ? <Stripline/> : tab === 'site' ? <SiteCheck/> : <ElectricalLength/>}
  </>
}
