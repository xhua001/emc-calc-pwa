import { useI18n } from '../../i18n'
import { basicUnits, directionalPower, vswr, vswrFromImpedance, type VswrUnit } from '../../engine'
import { ErrorHint, FormulaField, Panel, Results, useInput, useLinked } from '../../components/FormulaField'

function LoadMatch() {
  const { t } = useI18n()
  const source = useInput(50)
  const load = useInput(75)
  const r = vswrFromImpedance(load.value, source.value)
  return <Panel title={t('由负载阻抗算 VSWR', 'VSWR from load impedance')}>
    <div className="grid">
      <FormulaField label={t('系统阻抗 Z₀', 'System impedance Z₀')} unit="Ω" {...source}/>
      <FormulaField label={t('纯阻性负载 ZL', 'Resistive load ZL')} unit="Ω" {...load}/>
    </div>
    {r ? <Results highlight rows={[
      [t('驻波比 VSWR', 'VSWR'), r.vswr], [t('反射系数 |Γ|', 'Reflection |Γ|'), r.gamma],
      [t('回波损耗 RL', 'Return loss RL'), r.returnLossDb ?? t('理想匹配', 'Perfect match'), r.returnLossDb == null ? undefined : 'dB'],
      [t('失配损耗 ML', 'Mismatch loss ML'), r.mismatchLossDb, 'dB'],
    ]}/> : <ErrorHint>{t('请检查两个阻抗，均须大于零。', 'Check both impedances. Both must be positive.')}</ErrorHint>}
  </Panel>
}

export function Vswr() {
  const { t } = useI18n()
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
  const matched = t('理想匹配，回波损耗无有限值。', 'Perfect match. Return loss has no finite value.')
  const reflected = t('全反射，驻波比与失配损耗无有限值。', 'Total reflection. VSWR and mismatch loss have no finite values.')
  const zeroReverse = t('反向功率为零，无有限 dBm 读数。', 'Zero reverse power has no finite dBm reading.')
  return <>
    <Panel title={t('匹配与反射', 'Matching and reflection')}>
      <div className="grid">{input.fields([['vswr',t('驻波比 VSWR','VSWR')], ['gamma',t('反射系数 |Γ|','Reflection |Γ|')],
        ['returnLossDb',t('回波 RL · dB','Return loss · dB')], ['mismatchLossDb',t('失配 ML · dB','Mismatch loss · dB')],
        ['reflectedPercent',t('反射功率 · %','Reflected power · %')], ['transmittedPercent',t('透射功率 · %','Transmitted power · %')]], r)}</div>
      {!r ? <ErrorHint>{t('驻波比至少为 1，反射系数在 0 至 1 之间，损耗非负，百分比不超过 100。',
        'Use VSWR ≥ 1, reflection magnitude from 0 to 1, nonnegative losses and percentages from 0 to 100.')}</ErrorHint>
        : r.gamma === 0 ? <p data-record={matched}>{matched}</p>
        : r.gamma === 1 && <p data-record={reflected}>{reflected}</p>}
    </Panel>
    <Panel title={t('由方向功率反算', 'From directional power')}>
      <div className="grid">{forward.fields([['W',t('前向 · W','Forward · W')], ['dBm',t('前向 · dBm','Forward · dBm')]], pf)}</div>
      <div className="grid">{reverse.fields([['W',t('反向 · W','Reverse · W')], ['dBm',t('反向 · dBm','Reverse · dBm')]], pr)}</div>
      {rw === 0 && <p data-record={zeroReverse}>{zeroReverse}</p>}
      {p ? <Results highlight rows={[[t('驻波比 VSWR','VSWR'), p.vswr], [t('净注入功率','Net power'), p.netW, 'W'], [t('净功率电平','Net level'), p.netDbm, 'dBm']]}/>
        : <ErrorHint>{t('前向功率须大于 0 W，反向功率须在 0 W 与前向功率之间。零功率请用 W 输入。',
          'Use positive forward power and reverse power between zero and forward power. Enter zero in watts.')}</ErrorHint>}
    </Panel>
    <LoadMatch/>
  </>
}
