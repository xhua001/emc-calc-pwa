import { antennaParameters, radiatedPower, receivedField } from '../../engine'
import { ErrorHint, FormulaField, Panel, Results, useInput, useLinked } from '../../components/FormulaField'

export function Antenna() {
  const frequency = useInput(100)
  const gain = useLinked<Parameters<typeof antennaParameters>[0]>('dBi', 2.15)
  const antenna = antennaParameters(gain.key, gain.value, frequency.value)
  const loss = useInput(0)
  const preamp = useInput(0)
  const rx = useLinked<Parameters<typeof receivedField>[0]>('receiverDbuv', 40)
  const received = antenna && receivedField(rx.key, rx.value, antenna.afDbPerM, loss.value, preamp.value)
  const distance = useInput(3)
  const tx = useLinked<Parameters<typeof radiatedPower>[0]>('eirpDbm', 0)
  const power = radiatedPower(tx.key, tx.value, distance.value)
  return <>
    <Panel title="天线系数与增益 · 50 Ω">
      <div className="grid">
        <FormulaField label="频率" unit="MHz" {...frequency}/>
        {gain.fields([['afDbPerM', 'AF · dB/m'], ['dBi', '增益 · dBi'], ['dBd', '增益 · dBd'], ['areaM2', '有效面积 Ae · m²']], antenna)}
      </div>
      {antenna ? <Results rows={[['线性增益', antenna.gain]]}/> : <ErrorHint>请检查增益，频率和有效面积须大于零。</ErrorHint>}
    </Panel>
    <Panel title="接收机与场强">
      <p>使用上方天线系数 AF。</p>
      <div className="grid">
        <FormulaField label="线损" unit="dB" {...loss}/><FormulaField label="前放增益" unit="dB" {...preamp}/>
        {rx.fields([['receiverDbuv', '接收读数 · dBμV'], ['fieldDbuvPerM', '场强 · dBμV/m']], received)}
      </div>
      {!received && <ErrorHint>请核对天线系数与读数，线损不能为负。</ErrorHint>}
    </Panel>
    <Panel title="辐射功率与远场场强">
      <div className="grid">
        <FormulaField label="距离" unit="m" {...distance}/>
        {tx.fields([['fieldDbuvPerM', '场强 · dBμV/m'], ['eirpDbm', 'EIRP · dBm'], ['erpDbm', 'ERP · dBm']], power)}
      </div>
      {!power && <ErrorHint>请填写有效电平和大于零的距离。</ErrorHint>}
    </Panel>
  </>
}
