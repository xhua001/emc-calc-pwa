import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '../../i18n'
import { immunityField, scaleImmunityPower } from '../../engine'
import { Choices, ErrorHint, FormulaField, Panel, Results, useInput } from '../../components/FormulaField'
import { FieldDrive, useDrive } from './Drive'
import type { SimulationStart } from './PowerSimulation'

function PowerScaling() {
  const { t } = useI18n()
  const power = useInput(25)
  const oldField = useInput(10)
  const newField = useInput(100)
  const oldDistance = useInput(1)
  const newDistance = useInput(1)
  const r = scaleImmunityPower({
    oldPowerW: power.value, oldFieldVPerM: oldField.optionalValue, newFieldVPerM: newField.optionalValue,
    oldDistanceM: oldDistance.optionalValue, newDistanceM: newDistance.optionalValue,
  })
  return <Panel title={t('同天线功率快速缩放', 'Power scaling for the same antenna')}>
    <p>{t('天线增益不变时，未变化的场强或距离可成对留空。', 'Keep antenna gain fixed. Leave both fields of an unchanged pair blank if desired.')}</p>
    <FormulaField label={t('原功率 P_old', 'Original power P_old')} unit="W" {...power}/>
    <div className="grid">
      <FormulaField label={t('原场强', 'Original field')} unit="V/m" optional {...oldField}/>
      <FormulaField label={t('新场强', 'Target field')} unit="V/m" optional {...newField}/>
      <FormulaField label={t('原距离', 'Original distance')} unit="m" optional {...oldDistance}/>
      <FormulaField label={t('新距离', 'Target distance')} unit="m" optional {...newDistance}/>
    </div>
    {r ? <>
      <Results highlight rows={[[t('新功率', 'New power'), r.newPowerW, 'W'], [t('对应电平', 'Power level'), r.newPowerDbm, 'dBm']]}/>
      <Results rows={[[t('场强增量', 'Field change'), r.fieldDeltaDb, 'dB'], [t('距离增量', 'Distance change'), r.distanceDeltaDb, 'dB'],
        [t('总增量', 'Total change'), r.totalDeltaDb, 'dB'], [t('总倍率', 'Power ratio'), r.ratio, '×']]}/>
    </> : <ErrorHint>{t('请填写原功率和至少一组完整的新旧参数，所有数值须大于零。', 'Enter positive power and at least one complete pair of positive values.')}</ErrorHint>}
  </Panel>
}

export function ImmunityModulation({ openSimulation }: { openSimulation: (start: SimulationStart) => void }) {
  const { t } = useI18n()
  const [footer, setFooter] = useState<HTMLDivElement | null>(null)
  const drive = useDrive('AM')
  const distance = useInput(3)
  const gain = useInput(0)
  return <>
    <Panel title={t('自由空间远场', 'Free-space far field')}>
      <Choices label={t('距离预设', 'Distance presets')} value={distance.raw} options={[['1','1 m'], ['3','3 m']]} onChange={distance.set}/>
      <div className="grid">
        <FormulaField label={t('测试距离', 'Test distance')} unit="m" {...distance}/>
        <FormulaField label={t('天线增益', 'Antenna gain')} unit="dBi" {...gain}/>
      </div>
    </Panel>
    <FieldDrive drive={drive} initial="W" calculate={(u, v, options) =>
      immunityField(u, v, { ...options, distanceM: distance.value, gainDbi: gain.value })}
      detail={r => footer && createPortal(
        <button className="sim-jump" onClick={() => openSimulation({
          field: r.VPerM, modulation: drive.options.modulation ?? { type: 'CW' },
        })}>{t('进入多频点功放功率仿真', 'Open multi-frequency power simulation')} →</button>, footer
      )}/>
    <div ref={setFooter} className="sim-footer"/>
    <PowerScaling/>
  </>
}
