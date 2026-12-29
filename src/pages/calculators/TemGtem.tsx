import { useState } from 'react'
import { useI18n } from '../../i18n'
import { TEM_GTEM_PRESETS, temGtem } from '../../engine'
import { Choices, FormulaField, Panel, Results, useImpedance, useInput, useSettings } from '../../components/FormulaField'
import { FieldDrive, useDrive } from './Drive'

export function TemGtem() {
  const { t } = useI18n()
  const [preset, setPreset] = useState<keyof typeof TEM_GTEM_PRESETS>('standard')
  const factors = TEM_GTEM_PRESETS[preset]
  const drive = useDrive()
  const height = useInput(0.6)
  const k = useInput(factors.correctionK)
  const z = useImpedance(useSettings().impedance)
  return <>
    <Panel title={t('小室参数', 'Cell parameters')}>
      <Choices<keyof typeof TEM_GTEM_PRESETS> label={t('小室预设', 'Cell preset')} value={preset}
        onChange={next => {
          setPreset(next)
          k.set(String(TEM_GTEM_PRESETS[next].correctionK))
        }} options={[
          ['standard', t('标准芯板高度', 'Standard septum gap')],
          ['arTem', t('AR TEM · 0.5 × 总高', 'AR TEM · 0.5 × total height')],
          ['arGtem', t('AR GTEM · 功率 ×1.08', 'AR GTEM · power ×1.08')],
        ]}/>
      {z.control}
      <div className="grid">
        <FormulaField label={preset === 'arTem' ? t('小室总高 H', 'Total height H') : t('芯板高度 h', 'Septum gap h')} unit="m" {...height}/>
        <FormulaField label={t('修正系数 K', 'Correction K')} {...k}/>
      </div>
      {preset === 'arTem' && <p>{t('请输入对称小室总高，引擎自动取一半作为芯板间距。', 'Enter the full symmetric cell height. The engine uses half as the septum gap.')}</p>}
    </Panel>
    <FieldDrive drive={drive} calculate={(u, v, options) => temGtem(u, v, {
      ...options, ...factors, heightM: height.value, impedanceOhm: z.ohms, correctionK: k.value,
    })} detail={r => <Results highlight rows={[[t('芯板电压', 'Septum voltage'), r.voltageV, 'V'],
      [t('建议 EUT 高度 ≤ h/3', 'Recommended EUT height ≤ h/3'), r.maxEutHeightM, 'm']]}/>}/>
  </>
}
