import { BCI_LEVELS, bciInjection } from '../../engine'
import { Choices, FormulaField, Panel, useInput, useLinked } from '../../components/FormulaField'
import { levelNote } from '../StandardsPage'
import { DriveError, PowerSummary, useDrive } from './Drive'

export function BciProbe() {
  const drive = useDrive()
  const probe = useInput(10)
  const input = useLinked<Parameters<typeof bciInjection>[0]>('mA', 100)
  const r = bciInjection(input.key, input.value, { ...drive.options, probeLossDb: probe.value })
  return <>
    <Panel title="ISO 11452-4 · 校准电流">
      <Choices label="BCI 等级" value={input.key === 'mA' ? input.raw : ''} onChange={v => input.set('mA', v)}
        options={BCI_LEVELS.map(i => [String(i.mA), i.level + ' · ' + i.mA + ' mA'] as const)}/>
      <p data-record={levelNote}>{levelNote}</p>
      <div className="grid">{input.fields([['mA','电流 · mA'], ['dBuA','电流 · dBμA'], ['A','电流 · A'], ['uA','电流 · μA']], r?.port)}</div>
    </Panel>
    <Panel title="单个测量端口 · 50 Ω">
      <div className="grid">{input.fields([['V','电压 · V'], ['dBuV','电压 · dBμV'], ['W','功率 · W'], ['dBm','功率 · dBm']], r?.port)}</div>
      <FormulaField label="探头插入损耗" unit="dB" {...probe}/>
    </Panel>
    {drive.controls}
    <Panel title="功放前向功率">
      <div className="grid">{input.fields([['forwardW','CW · W'], ['forwardDbm','CW · dBm']], r)}</div>
      {!r && <DriveError/>}
    </Panel>
    {r && <PowerSummary power={r.power}/>}
  </>
}
