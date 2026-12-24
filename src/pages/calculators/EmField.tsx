import { emField, type FieldUnit } from '../../engine'
import { ErrorHint, FormulaField, Panel, Results, Warning, useInput, useLinked } from '../../components/FormulaField'

export function EmField() {
  const input = useLinked<FieldUnit>('dBuVPerM', 100)
  const f = useInput('')
  const d = useInput('')
  const hasLocation = f.optionalValue !== undefined || d.optionalValue !== undefined
  const r = emField(input.key, input.value, hasLocation ? { frequencyMHz: f.value, distanceM: d.value } : undefined)
  return <>
    <Panel title="近场检查">
      <div className="grid">
        <FormulaField label="测试频率" unit="MHz" optional {...f}/>
        <FormulaField label="测试距离" unit="m" optional {...d}/>
      </div>
      {!hasLocation && <p data-record="未判定近场，E/H 仅适用远场平面波">同时填写频率和距离可检查近场。E/H 仅适用远场平面波。</p>}
      {hasLocation && (!(f.value > 0) || !(d.value > 0)) && <ErrorHint>请同时填写大于零的频率和距离，或同时留空。</ErrorHint>}
      {r?.warning && <Warning text={r.warning}/>}
      {r?.nearFieldM != null && <Results rows={[['近场分界 λ/2π', r.nearFieldM, 'm'],
        ['位置检查', r.isNearField ? '近场区' : '达到 λ/2π 分界']]}/>}
    </Panel>
    <Panel title="电场 E · 远场理论值">
      <div className="grid">{input.fields([['dBuVPerM','dBμV/m'], ['VPerM','V/m']], r)}</div>
      {!r && <ErrorHint>请核对测试位置或输入值。线性场量须大于零。</ErrorHint>}
    </Panel>
    <Panel title="磁场强度 H">
      <div className="grid">{input.fields([['dBuAPerM','dBμA/m'], ['APerM','A/m'], ['mAPerM','mA/m'],
        ['uAPerM','μA/m'], ['dBAPerM','dBA/m'], ['Oe','奥斯特 · Oe']], r)}</div>
    </Panel>
    <Panel title="磁感应强度 B · 自由空间">
      <div className="grid">{input.fields([['dBpT','dBpT'], ['T','T'], ['mT','mT'], ['uT','μT'],
        ['nT','nT'], ['pT','pT'], ['G','高斯 · G'], ['mG','mG']], r)}</div>
    </Panel>
    <Panel title="功率通量密度 S · 远场理论值">
      <div className="grid">{input.fields([['WPerM2','W/m²'], ['mWPerCm2','mW/cm²'], ['dBWPerM2','dBW/m²']], r)}</div>
    </Panel>
  </>
}
