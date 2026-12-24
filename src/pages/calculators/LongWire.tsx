import { useState } from 'react'
import { electricalLength, longWireCheck, stripline, wavelength, type LengthUnit } from '../../engine'
import { Choices, ErrorHint, FormulaField, Panel, Results, useImpedance, useInput, useLinked } from '../../components/FormulaField'
import { FieldDrive, useDrive } from './Drive'

function Stripline() {
  const drive = useDrive()
  const z = useImpedance(50, 90)
  const spacing = useLinked<LengthUnit>('mm', 150)
  // Reuse the engine's length representations; only the original input drives stripline.
  const lengths = wavelength(spacing.key, spacing.value)
  const config = { spacing: spacing.value, spacingUnit: spacing.key, impedanceOhm: z.ohms }
  return <>
    <Panel title="ISO 11452-5 · 带状线">
      {z.control}
      <div className="line"><h3>导体板间距</h3></div>
      <div className="grid thirds">{spacing.fields([['mm','板距 · mm'], ['cm','板距 · cm'], ['m','板距 · m']], lengths)}</div>
      <p>任选一个单位输入板距。</p>
    </Panel>
    <FieldDrive drive={drive} calculate={(u, v, options) => stripline(u, v, { ...options, ...config })}
      detail={r => <Results rows={[['板间距', r.spacingM, 'm'], ['板间电压', r.voltageV, 'V']]}/>}/>
  </>
}

function SiteCheck() {
  const source = useLinked<Parameters<typeof longWireCheck>[0]>('dBm', 0)
  const loss = useInput(0)
  const ref = useInput(60)
  const measured = useInput(62)
  const r = longWireCheck(source.key, source.value, ref.value, measured.value, loss.value)
  return <>
    <Panel title="CISPR 25 · 长线法">
      <FormulaField label="系统损耗" unit="dB" {...loss}/>
      <div className="grid">
        {source.field('dBm','源功率 · dBm', r?.sourceDbm)}
        {source.field('W','源功率 · W', r?.sourceW)}
        {source.field('V','端接电压 · V', r?.loadV)}
        {source.field('dBuV','端接电压 · dBμV', r?.loadDbuv)}
      </div>
      <p>端接阻抗 50 Ω。损耗仅影响源与端接换算。</p>
    </Panel>
    <Panel title="ALSE 场地确认">
      <div className="grid">
        <FormulaField label="参考场强" unit="dBμV/m" {...ref}/>
        <FormulaField label="实测场强" unit="dBμV/m" {...measured}/>
      </div>
      {r ? <div className={r.pass ? 'pass' : 'fail'}>
        <Results highlight rows={[['偏差 ΔE', r.deltaDb, 'dB'], ['单点判定 ±6 dB', r.verdict]]}/>
      </div> : <ErrorHint>请检查两项场强、源功率及端接电压，系统损耗不能为负。</ErrorHint>}
    </Panel>
  </>
}

function ElectricalLength() {
  const length = useInput(1)
  const frequency = useInput(100)
  const er = useInput(1)
  const r = electricalLength(length.value, frequency.value, er.value)
  return <Panel title="长线电长度判别">
    <div className="grid">
      <FormulaField label="导线长度" unit="m" {...length}/><FormulaField label="工作频率" unit="MHz" {...frequency}/>
      <FormulaField label="等效介电常数" {...er}/>
    </div>
    {r ? <>
      <Results rows={[['导波波长', r.wavelengthM, 'm'], ['L/λg', r.ratio], ['电长度', r.degrees, '°']]}/>
      <Results highlight rows={[['判别结果', r.region]]}/>
      <p>{r.region === '电短线' ? '可按集总参数初估。' : r.region === '长线' ? '按分布参数处理，注意阻抗匹配。' : '处于 λ/20 至 λ/10，需评估分布效应。'}</p>
    </> : <ErrorHint>导线长度、工作频率和介电常数须大于零。</ErrorHint>}
  </Panel>
}

export function LongWire() {
  const [tab, set] = useState('strip')
  return <>
    <Choices label="方法" value={tab} onChange={set} options={[['strip','带状线'], ['site','长线场地确认'], ['length','电长度']]}/>
    {tab === 'strip' ? <Stripline/> : tab === 'site' ? <SiteCheck/> : <ElectricalLength/>}
  </>
}
