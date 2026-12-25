import { useState } from 'react'
import { createPortal } from 'react-dom'
import { immunityField } from '../../engine'
import { Choices, FormulaField, Panel, useInput } from '../../components/FormulaField'
import { FieldDrive, useDrive } from './Drive'
import type { SimulationStart } from './PowerSimulation'

export function ImmunityModulation({ openSimulation }: { openSimulation: (start: SimulationStart) => void }) {
  const [footer, setFooter] = useState<HTMLDivElement | null>(null)
  const drive = useDrive('AM')
  const distance = useInput(3)
  const gain = useInput(0)
  return <>
    <Panel title="自由空间远场">
      <Choices label="距离预设" value={distance.raw} options={[['1','1 m'], ['3','3 m']]} onChange={distance.set}/>
      <div className="grid">
        <FormulaField label="测试距离" unit="m" {...distance}/>
        <FormulaField label="天线增益" unit="dBi" {...gain}/>
      </div>
    </Panel>
    <FieldDrive drive={drive} initial="W" calculate={(u, v, options) =>
      immunityField(u, v, { ...options, distanceM: distance.value, gainDbi: gain.value })}
      detail={r => footer && createPortal(
        <button className="sim-jump" onClick={() => openSimulation({
          field: r.VPerM, modulation: drive.options.modulation ?? { type: 'CW' },
        })}>进入多频点功放功率仿真 →</button>, footer
      )}/>
    <div ref={setFooter} className="sim-footer"/>
  </>
}
