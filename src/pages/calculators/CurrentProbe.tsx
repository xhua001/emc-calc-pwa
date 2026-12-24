import { currentProbe, transferImpedance, type BasicUnit, type TransferUnit } from '../../engine'
import { ErrorHint, FormulaField, Panel, useInput, useLinked } from '../../components/FormulaField'

export function CurrentProbe() {
  const z = useLinked<TransferUnit>('ohm', 5)
  const transfer = transferImpedance(z.key, z.value)
  const loss = useInput(0)
  const gain = useInput(0)
  const input = useLinked<BasicUnit>('dBuV', 60)
  const r = currentProbe(input.key, input.value, {
    transfer: { unit: z.key, value: z.value }, cableLossDb: loss.value, preampGainDb: gain.value,
  })
  return <>
    <Panel title="探头与测量链路">
      <div className="grid">
        {z.fields([['ohm', '传输阻抗 · Ω'], ['dBOhm', '传输阻抗 · dBΩ']], transfer)}
        <FormulaField label="线损" unit="dB" {...loss}/><FormulaField label="前放增益" unit="dB" {...gain}/>
      </div>
      {!transfer && <ErrorHint>线性传输阻抗须大于零。</ErrorHint>}
    </Panel>
    <Panel title="接收机读数 · 50 Ω">
      <div className="grid">{input.field('dBuV', '电压 · dBμV', r?.receiverDbuv)}{input.field('dBm', '功率 · dBm', r?.receiverDbm)}</div>
    </Panel>
    <Panel title="线束电流">
      <div className="grid">{input.fields([['dBuA','dBμA'], ['mA','mA'], ['uA','μA'], ['A','A']], r)}</div>
      {!r && <ErrorHint>请检查读数和修正参数，线损须非负，线性电流须大于零。</ErrorHint>}
    </Panel>
  </>
}
