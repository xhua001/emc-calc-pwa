import { useState } from 'react'
import { useI18n } from '../../i18n'
import { antennaBeamCoverage, antennaParameters, radiatedPower, receivedField, type AntennaBeamInput } from '../../engine'
import { Choices, ErrorHint, FormulaField, Panel, Results, useDisplay, useInput, useLinked } from '../../components/FormulaField'

type BeamTarget = keyof AntennaBeamInput

function BeamCoverage() {
  const { t } = useI18n()
  const display = useDisplay()
  const [target, setTarget] = useState<BeamTarget>('spotSizeM')
  const [width, setWidth] = useState(1.5)
  const distance = useInput(3)
  const angle = useInput(60)
  const spot = useInput(1.5)
  const fields = {
    spotSizeM: { input: spot, label: t('光斑直径 Spot', 'Spot diameter'), unit: 'm' },
    distanceM: { input: distance, label: t('最小距离 d', 'Minimum distance d'), unit: 'm' },
    beamwidthDeg: { input: angle, label: t('所需波束角 θ₃dB', 'Required beamwidth θ₃dB'), unit: '°' },
  }
  const r = antennaBeamCoverage({
    distanceM: target === 'distanceM' ? undefined : distance.value,
    beamwidthDeg: target === 'beamwidthDeg' ? undefined : angle.value,
    spotSizeM: target === 'spotSizeM' ? undefined : spot.value,
  })
  function solveFor(next: BeamTarget) {
    if (next === target) return
    if (r) fields[target].input.set(String(r[target]))
    setTarget(next)
  }
  function selectWidth(next: number) {
    setWidth(next)
    if (target !== 'spotSizeM') spot.set(String(next))
  }
  const verdict = r && (r.spotSizeM >= width
    ? t('光斑直径可单次覆盖参考宽度。', 'The spot covers the reference width in one exposure.')
    : display(r.spotSizeM) === display(width)
      ? t('光斑接近覆盖边界，请核实实际余量。', 'The spot is near the coverage threshold. Check the available margin.')
      : t('光斑直径不足，可增大距离或分区照射。', 'The spot is too narrow. Increase distance or use multiple exposures.'))
  return <Panel title={t('天线 3 dB 波束光斑覆盖', '3 dB antenna beam coverage')}>
    <Choices<BeamTarget> label={t('求解量', 'Solve for')} value={target} onChange={solveFor} options={[
      ['spotSizeM', t('光斑尺寸', 'Spot size')], ['distanceM', t('最小距离 d', 'Minimum d')], ['beamwidthDeg', t('波束角 θ₃dB', 'Beamwidth θ₃dB')],
    ]}/>
    <div className="grid">
      {target !== 'distanceM' && <FormulaField label={t('距离 d', 'Distance d')} unit="m" {...distance}/>}
      {target !== 'beamwidthDeg' && <FormulaField label={t('全波束角 θ₃dB', 'Full beamwidth θ₃dB')} unit="°" {...angle}/>}
      {target !== 'spotSizeM' && <FormulaField label={t('光斑直径 Spot', 'Spot diameter')} unit="m" {...spot}/>}
    </div>
    {r ? <Results highlight rows={[[fields[target].label, r[target], fields[target].unit]]}/>
      : <ErrorHint>{t('距离和光斑直径须大于零，波束角须在 0° 与 180° 之间。', 'Use positive lengths and a beamwidth strictly between 0° and 180°.')}</ErrorHint>}
    <h3>{t('覆盖参考宽度', 'Reference width')}</h3>
    <Choices label={t('覆盖参考宽度', 'Reference width')} value={width} onChange={selectWidth}
      options={[[1, '1.0 m'], [1.5, '1.5 m · IEC 61000-4-3']]}/>
    {verdict && <p role="status" data-record={verdict}>{verdict}</p>}
    <p>{t('仅比较光斑直径与均匀域边长，场均匀性需实测确认。', 'This compares diameter with the side of the uniform field area. Verify field uniformity by measurement.')}</p>
  </Panel>
}

export function Antenna() {
  const { t } = useI18n()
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
    <Panel title={t('天线系数与增益 · 50 Ω', 'Antenna factor and gain · 50 Ω')}>
      <div className="grid">
        <FormulaField label={t('频率', 'Frequency')} unit="MHz" {...frequency}/>
        {gain.fields([['afDbPerM', 'AF · dB/m'], ['dBi', t('增益 · dBi', 'Gain · dBi')], ['dBd', t('增益 · dBd', 'Gain · dBd')],
          ['areaM2', t('有效面积 Ae · m²', 'Effective area Ae · m²')]], antenna)}
      </div>
      {antenna ? <Results rows={[[t('线性增益', 'Linear gain'), antenna.gain]]}/>
        : <ErrorHint>{t('请检查增益，频率和有效面积须大于零。', 'Check gain. Frequency and effective area must be positive.')}</ErrorHint>}
    </Panel>
    <Panel title={t('接收机与场强', 'Receiver and field strength')}>
      <p>{t('使用上方天线系数 AF。', 'Uses the antenna factor above.')}</p>
      <div className="grid">
        <FormulaField label={t('线损', 'Cable loss')} unit="dB" {...loss}/><FormulaField label={t('前放增益', 'Preamp gain')} unit="dB" {...preamp}/>
        {rx.fields([['receiverDbuv', t('接收读数 · dBμV', 'Reading · dBμV')], ['fieldDbuvPerM', t('场强 · dBμV/m', 'Field · dBμV/m')]], received)}
      </div>
      {!received && <ErrorHint>{t('请核对天线系数与读数，线损不能为负。', 'Check the antenna factor and reading. Cable loss must be nonnegative.')}</ErrorHint>}
    </Panel>
    <Panel title={t('辐射功率与远场场强', 'Radiated power and far-field strength')}>
      <div className="grid">
        <FormulaField label={t('距离', 'Distance')} unit="m" {...distance}/>
        {tx.fields([['fieldDbuvPerM', t('场强 · dBμV/m', 'Field · dBμV/m')], ['eirpDbm', 'EIRP · dBm'], ['erpDbm', 'ERP · dBm']], power)}
      </div>
      {!power && <ErrorHint>{t('请填写有效电平和大于零的距离。', 'Enter a valid level and positive distance.')}</ErrorHint>}
    </Panel>
    <BeamCoverage/>
  </>
}
