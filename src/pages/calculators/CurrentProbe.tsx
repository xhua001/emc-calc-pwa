import { useI18n } from '../../i18n'
import { currentProbe, transferImpedance, type BasicUnit, type TransferUnit } from '../../engine'
import { ErrorHint, FormulaField, Panel, useInput, useLinked } from '../../components/FormulaField'

export function CurrentProbe() {
  const { t } = useI18n()
  const z = useLinked<TransferUnit>('ohm', 5)
  const transfer = transferImpedance(z.key, z.value)
  const loss = useInput(0)
  const gain = useInput(0)
  const input = useLinked<BasicUnit>('dBuV', 60)
  const r = currentProbe(input.key, input.value, {
    transfer: { unit: z.key, value: z.value }, cableLossDb: loss.value, preampGainDb: gain.value,
  })
  return <>
    <Panel title={t('探头与测量链路', 'Probe and measurement chain')}>
      <div className="grid">
        {z.fields([['ohm', t('传输阻抗 · Ω', 'Transfer impedance · Ω')], ['dBOhm', t('传输阻抗 · dBΩ', 'Transfer impedance · dBΩ')]], transfer)}
        <FormulaField label={t('线损', 'Cable loss')} unit="dB" {...loss}/><FormulaField label={t('前放增益', 'Preamp gain')} unit="dB" {...gain}/>
      </div>
      {!transfer && <ErrorHint>{t('线性传输阻抗须大于零。', 'Transfer impedance in ohms must be positive.')}</ErrorHint>}
    </Panel>
    <Panel title={t('接收机读数 · 50 Ω', 'Receiver reading · 50 Ω')}>
      <div className="grid">{input.field('dBuV', t('电压 · dBμV', 'Voltage · dBμV'), r?.receiverDbuv)}{input.field('dBm', t('功率 · dBm', 'Power · dBm'), r?.receiverDbm)}</div>
    </Panel>
    <Panel title={t('线束电流', 'Harness current')}>
      <div className="grid">{input.fields([['dBuA','dBμA'], ['mA','mA'], ['uA','μA'], ['A','A']], r)}</div>
      {!r && <ErrorHint>{t('请检查读数和修正参数，线损须非负，线性电流须大于零。', 'Check the reading and correction factors. Cable loss must be non-negative and current in linear units must be positive.')}</ErrorHint>}
    </Panel>
  </>
}
