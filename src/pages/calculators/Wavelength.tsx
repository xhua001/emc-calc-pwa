import { useI18n } from '../../i18n'
import { MEDIA, wavelength, type FrequencyUnit, type LengthUnit } from '../../engine'
import { Choices, ErrorHint, FormulaField, Panel, Results, useInput, useLinked } from '../../components/FormulaField'

// The engine supplies the period in seconds. Only select its display prefix here.
function periodDisplay(seconds: number): [number, string] {
  if (seconds >= 1) return [seconds, 's']
  if (seconds >= 1e-3) return [seconds * 1e3, 'ms']
  if (seconds >= 1e-6) return [seconds * 1e6, 'μs']
  if (seconds >= 1e-9) return [seconds * 1e9, 'ns']
  return [seconds * 1e12, 'ps']
}

export function Wavelength() {
  const { t } = useI18n()
  const er = useInput(1)
  const aperture = useInput('')
  const input = useLinked<FrequencyUnit | LengthUnit>('MHz', 100)
  const r = wavelength(input.key, input.value, er.value, aperture.optionalValue)
  return <>
    <Panel title={t('传播介质', 'Propagation medium')}>
      <Choices label={t('介质', 'Medium')} value={er.raw} options={Object.entries(MEDIA).map(([name, value]) =>
        [String(value), name === 'air' ? t('空气', 'Air') : name] as const)} onChange={er.set}/>
      <div className="grid">
        <FormulaField label={t('相对介电常数 εr', 'Relative permittivity εr')} {...er}/>
        <FormulaField label={t('最大口径 D', 'Maximum aperture D')} unit="m" optional {...aperture}/>
      </div>
    </Panel>
    <Panel title={t('频率与波长', 'Frequency and wavelength')}>
      <div className="grid">{input.fields([['MHz','MHz'], ['GHz','GHz'], ['Hz','Hz'], ['kHz','kHz'],
        ['m',t('波长 · m','Wavelength · m')], ['cm',t('波长 · cm','Wavelength · cm')], ['mm',t('波长 · mm','Wavelength · mm')]], r)}</div>
      {r ? <Results highlight rows={[[t('信号周期 T = 1/f', 'Signal period T = 1/f'), ...periodDisplay(r.periodS)]]}/>
        : <ErrorHint>{t('频率、波长、介电常数和已填口径都须大于零。', 'Frequency, wavelength, permittivity and any specified aperture must be positive.')}</ErrorHint>}
    </Panel>
    {r && <Panel title={t('特征尺寸', 'Characteristic lengths')}>
      <Results rows={[[t('相速度', 'Phase velocity'), r.phaseVelocity, 'm/s'], [t('λ/2 · 半波偶极子', 'λ/2 · Dipole'), r.halfM, 'm'],
        [t('λ/4 · 单极子', 'λ/4 · Monopole'), r.quarterM, 'm'], [t('λ/10 · 走线', 'λ/10 · Trace'), r.tenthM, 'm'], [t('λ/20 · 缝隙', 'λ/20 · Slot'), r.twentiethM, 'm']]}/>
      <Results highlight rows={[[t('近场分界 λ/2π', 'Near-field boundary λ/2π'), r.nearFieldM, 'm']]}/>
      {r.fraunhoferM != null && <Results highlight rows={[[t('远场距离 2D²/λ', 'Far-field distance 2D²/λ'), r.fraunhoferM, 'm']]}/>}
    </Panel>}
  </>
}
