import { MEDIA, wavelength, type FrequencyUnit, type LengthUnit } from '../../engine'
import { Choices, ErrorHint, FormulaField, Panel, Results, useInput, useLinked } from '../../components/FormulaField'

export function Wavelength() {
  const er = useInput(1)
  const aperture = useInput('')
  const input = useLinked<FrequencyUnit | LengthUnit>('MHz', 100)
  const r = wavelength(input.key, input.value, er.value, aperture.optionalValue)
  return <>
    <Panel title="传播介质">
      <Choices label="介质" value={er.raw} options={Object.entries(MEDIA).map(([name, value]) =>
        [String(value), name === 'air' ? '空气' : name] as const)} onChange={er.set}/>
      <div className="grid">
        <FormulaField label="相对介电常数 εr" {...er}/>
        <FormulaField label="最大口径 D" unit="m" optional {...aperture}/>
      </div>
    </Panel>
    <Panel title="频率与波长">
      <div className="grid">{input.fields([['MHz','MHz'], ['GHz','GHz'], ['Hz','Hz'], ['kHz','kHz'],
        ['m','波长 · m'], ['cm','波长 · cm'], ['mm','波长 · mm']], r)}</div>
      {!r && <ErrorHint>频率、波长、介电常数和已填口径都须大于零。</ErrorHint>}
    </Panel>
    {r && <Panel title="特征尺寸">
      <Results rows={[['相速度', r.phaseVelocity, 'm/s'], ['λ/2 · 半波偶极子', r.halfM, 'm'],
        ['λ/4 · 单极子', r.quarterM, 'm'], ['λ/10 · 走线', r.tenthM, 'm'], ['λ/20 · 缝隙', r.twentiethM, 'm']]}/>
      <Results highlight rows={[['近场分界 λ/2π', r.nearFieldM, 'm']]}/>
      {r.fraunhoferM != null && <Results highlight rows={[['远场距离 2D²/λ', r.fraunhoferM, 'm']]}/>}
    </Panel>}
  </>
}
