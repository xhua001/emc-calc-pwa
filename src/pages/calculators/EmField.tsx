import { useI18n } from '../../i18n'
import { emField, formatNumber, type FieldUnit } from '../../engine'
import { ErrorHint, FormulaField, Panel, Results, Warning, useInput, useLinked, useSettings } from '../../components/FormulaField'

export function EmField() {
  const { t } = useI18n()
  const { digits, scientific } = useSettings()
  const input = useLinked<FieldUnit>('dBuVPerM', 100)
  const f = useInput('')
  const d = useInput('')
  const hasLocation = f.optionalValue !== undefined || d.optionalValue !== undefined
  const r = emField(input.key, input.value, hasLocation ? { frequencyMHz: f.value, distanceM: d.value } : undefined)
  const densityInput = input.key === 'dBmPerM2'
  const noLocation = t('未判定近场，E/H 仅适用远场平面波', 'Location unchecked. E/H conversion assumes a far-field plane wave.')
  return <>
    <Panel title={t('近场检查', 'Near-field check')}>
      <div className="grid">
        <FormulaField label={t('测试频率', 'Test frequency')} unit="MHz" optional {...f}/>
        <FormulaField label={t('测试距离', 'Test distance')} unit="m" optional {...d}/>
      </div>
      {!hasLocation && <p data-record={noLocation}>{t('同时填写频率和距离可检查近场。E/H 仅适用远场平面波。', 'Enter frequency and distance to check the near field. E/H conversion assumes a far-field plane wave.')}</p>}
      {hasLocation && (!(f.value > 0) || !(d.value > 0)) && <ErrorHint>{t('请同时填写大于零的频率和距离，或同时留空。', 'Enter a positive frequency and distance or leave both blank.')}</ErrorHint>}
      {r?.warning && <Warning text={t(r.warning, 'Near field detected. Wave impedance differs from 377 Ω. E/H conversion is a theoretical far-field reference only.')}/>}
      {r?.nearFieldM != null && <Results rows={[[t('近场分界 λ/2π', 'Near-field boundary λ/2π'), r.nearFieldM, 'm'],
        [t('位置检查', 'Location'), r.isNearField ? t('近场区', 'Near field') : t('达到 λ/2π 分界', 'At or beyond λ/2π')]]}/>}
    </Panel>
    <Panel title={t('电场 E · 远场理论值', 'Electric field E · Far field')}>
      <div className="grid">{input.fields([['dBuVPerM','dBμV/m'], ['VPerM','V/m']], r)}</div>
      {!r && <ErrorHint>{t('请核对测试位置或输入值。线性场量须大于零。', 'Check the test location and input. Linear values must be positive.')}</ErrorHint>}
    </Panel>
    <Panel title={t('磁场强度 H', 'Magnetic field strength H')}>
      <div className="grid">{input.fields([['dBuAPerM','dBμA/m'], ['APerM','A/m'], ['mAPerM','mA/m'],
        ['uAPerM','μA/m'], ['dBAPerM','dBA/m'], ['Oe',t('奥斯特 · Oe', 'Oersted · Oe')]], r)}</div>
    </Panel>
    <Panel title={t('磁感应强度 B · 自由空间', 'Magnetic flux density B · Free space')}>
      <div className="grid">{input.fields([['dBpT','dBpT'], ['T','T'], ['mT','mT'], ['uT','μT'],
        ['nT','nT'], ['pT','pT'], ['G',t('高斯 · G', 'Gauss · G')], ['mG','mG']], r)}</div>
    </Panel>
    <Panel title={t('功率通量密度 S · 远场理论值', 'Power flux density S · Far field')}>
      <div className="grid">
        {input.fields([['WPerM2','W/m²'], ['mWPerCm2','mW/cm²'], ['dBWPerM2','dBW/m²']], r)}
        {/* A logarithmic level near zero should round to 0.00, unlike a small linear reading. */}
        <FormulaField label="dBm/m²" source={densityInput} set={raw => input.set('dBmPerM2', raw)}
          raw={densityInput ? input.raw : r ? formatNumber(r.dBmPerM2, digits, scientific) ?? '' : ''}
          exact={!densityInput && r ? String(r.dBmPerM2) : undefined}/>
      </div>
    </Panel>
  </>
}
