import { basicUnits, directionalPower, vswr, type VswrUnit } from '../../engine'
import { ErrorHint, Panel, Results, useLinked } from '../../components/FormulaField'

export function Vswr() {
  const input = useLinked<VswrUnit>('vswr', 1.5)
  const r = vswr(input.key, input.value)
  const forward = useLinked<'W' | 'dBm'>('W', 100)
  const reverse = useLinked<'W' | 'dBm'>('W', 4)
  const pf = basicUnits(forward.key, forward.value)
  const pr = basicUnits(reverse.key, reverse.value)
  const watts = (input: typeof forward, converted: typeof pf) => input.key === 'W' ? input.value : converted?.W
  const fw = watts(forward, pf)
  const rw = watts(reverse, pr)
  const p = fw == null || rw == null ? null : directionalPower('W', fw, rw)
  return <>
    <Panel title="匹配与反射">
      <div className="grid">{input.fields([['vswr','驻波比 VSWR'], ['gamma','反射系数 |Γ|'], ['returnLossDb','回波 RL · dB'],
        ['mismatchLossDb','失配 ML · dB'], ['reflectedPercent','反射功率 · %'], ['transmittedPercent','透射功率 · %']], r)}</div>
      {!r ? <ErrorHint>驻波比至少为 1，反射系数在 0 至 1 之间，损耗非负，百分比不超过 100。</ErrorHint>
        : r.gamma === 0 ? <p data-record="理想匹配，RL 无有限值">理想匹配，回波损耗无有限值。</p>
        : r.gamma === 1 && <p data-record="全反射，VSWR 与 ML 无有限值">全反射，驻波比与失配损耗无有限值。</p>}
    </Panel>
    <Panel title="由方向功率反算">
      <div className="grid">{forward.fields([['W','前向 · W'], ['dBm','前向 · dBm']], pf)}</div>
      <div className="grid">{reverse.fields([['W','反向 · W'], ['dBm','反向 · dBm']], pr)}</div>
      {rw === 0 && <p data-record="反向功率为零，无有限 dBm 读数">反向功率为零，无有限 dBm 读数。</p>}
      {p ? <Results highlight rows={[['驻波比 VSWR', p.vswr], ['净注入功率', p.netW, 'W'], ['净功率电平', p.netDbm, 'dBm']]}/>
        : <ErrorHint>前向功率须大于 0 W，反向功率须在 0 W 与前向功率之间。零功率请用 W 输入。</ErrorHint>}
    </Panel>
  </>
}
