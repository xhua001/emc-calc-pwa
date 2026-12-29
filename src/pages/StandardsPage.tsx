import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useI18n } from '../i18n'
import { BCI_LEVELS, CONNECTORS, CONNECTOR_WARNING, EMISSION_REFERENCE as ref, MEDIA, type Connector } from '../engine'
import { CONDUCTED_IMMUNITY_STANDARDS, ENGINEERING_UNIT_CONVERSIONS, IMMUNITY_INDUSTRIES,
  RADIATED_IMMUNITY_STANDARDS, SI_PREFIXES, convertEngineeringUnit, type EngineeringCategory,
  type EngineeringUnit, type ImmunityIndustry, type ImmunityStandard, type RadiatedImmunityStandard,
  type ReferenceText } from '../data/standardsReference'
import { Choices, ErrorHint, Panel, Warning, useLinked } from '../components/FormulaField'

export const levelNote = '等级电流为预填示例，试验等级和频段请核对项目试验计划。'

export function LimitTable({ showWarning = true }: { showWarning?: boolean }) {
  const { t } = useI18n()
  return <Panel title={t('CISPR 32 辐射发射限值', 'CISPR 32 radiated emission limits')}>
    <p>{ref.standards.join(' / ')}<br/>{t(ref.site, 'OATS / SAC')} · {t(ref.detector, 'Quasi-peak, 120 kHz')}</p>
    <table>
      <thead><tr><th>{t('类别', 'Class')}</th><th>{t('频段 MHz', 'Band MHz')}</th><th>3 m</th><th>10 m</th></tr></thead>
      <tbody>{ref.limits.map(row => <tr key={row.class + row.lowMHz}>
        <td>Class {row.class}</td><td>{row.lowMHz}–{row.highMHz}</td><td>{row.at3m}</td><td>{row.at10m}</td>
      </tr>)}</tbody>
    </table>
    <p>{ref.unit} · {t(ref.note, 'Use the lower limit at 230 MHz. Check EUT size and other conditions before applying 3 m limits.')}</p>
    {showWarning && <Warning text={t(ref.warning, 'Extrapolate only for pretesting. Use the applicable limit at the actual test distance for certification.')}/>}
  </Panel>
}

const precision = 'SMA, 3.5 mm and 2.92 mm can mate. Check pin depth and tolerances and use the lower frequency limit.'
const connectorNotes: Record<string, [string, string]> = {
  BNC: ['Oscilloscopes, low frequencies', 'Match 50 Ω or 75 Ω versions.'],
  TNC: ['Vibration, high-frequency antenna feeds', 'Check polarity. Cannot mate directly with BNC.'],
  'N型': ['Chamber antennas, power meters', '50 Ω and 75 Ω center pins differ. Never force them together.'],
  SMA: ['Microwave measurements, RF boards', precision],
  '3.5mm': ['Extended-range VNA ports', precision],
  '2.92mm（K型）': ['Millimeter-wave measurements', precision],
  '2.4mm': ['High-frequency calibration, millimeter waves', 'An adapter is required for SMA, 3.5 mm and 2.92 mm.'],
  '7/16 DIN': ['High-power amplifiers, low-PIM feeds', 'Cannot mate directly with type N. Check tightening torque.'],
  MCX: ['Compact instruments, PCB tests', 'Different size from MMCX. Do not mate.'],
  MMCX: ['Miniature wireless modules', 'Do not mate with MCX. Avoid lateral loads.'],
}

export function ConnectorTable({ items }: { items: readonly Connector[] }) {
  const { t } = useI18n()
  const warning = t(CONNECTOR_WARNING, 'Ratings apply at the listed frequencies. Check model, impedance, frequency, temperature, VSWR and cable assembly before use.')
  return <>
    <p>{t('展开接头名称查看应用和互配条件。', 'Expand a connector for applications and mating requirements.')}</p>
    <div className="connectors">
      {items.map(item => {
        const notes = connectorNotes[item.name]
        const c = !notes ? item : {
          ...item,
          name: t(item.name, item.name.replace('N型', 'Type N').replace('（K型）', ' (K)')),
          coupling: t(item.coupling, item.coupling === '卡口' ? 'Bayonet' : item.coupling === '快插' ? 'Snap-on' : 'Threaded'),
          application: t(item.application, notes[0]), compatibility: t(item.compatibility, notes[1]),
        }
        return <details key={item.name} data-record={[
          c.name, c.impedances.join('/') + ' Ω', '≤ ' + c.maxGHz + ' GHz',
          c.cwW + ' W @ ' + c.powerAtGHz + ' GHz', c.coupling, c.application, c.compatibility,
        ].join(' · ')}>
          <summary><strong>{c.name}</strong><span>{c.impedances.join('/')} Ω</span><span>≤ {c.maxGHz} GHz</span></summary>
          <p>{c.coupling} · {c.application}<br/>{t('参考平均功率', 'Typical average power')} {c.cwW} W @ {c.powerAtGHz} GHz<br/>{c.compatibility}</p>
        </details>
      })}
    </div>
    <p data-record={warning}>{warning}</p>
  </>
}

type IndustryFilter = 'all' | ImmunityIndustry

function ImmunityTable({ radiated, industry }: { radiated: boolean; industry: IndustryFilter }) {
  const { t } = useI18n()
  const local = (text: ReferenceText) => t(text.zh, text.en)
  const standards: readonly (ImmunityStandard | RadiatedImmunityStandard)[] =
    radiated ? RADIATED_IMMUNITY_STANDARDS : CONDUCTED_IMMUNITY_STANDARDS
  const rows = standards.filter(row => industry === 'all' || row.industry === industry)
  const columns = [
    ['frequency', t('频段', 'Frequency')], ['level', t('等级', 'Level')], ['modulation', t('调制', 'Modulation')],
    ['calibration', radiated ? t('标定方式', 'Calibration') : t('标定与限流', 'Calibration and limiting')],
  ] as const
  const distance = t('测试距离', 'Test distance')
  return <table className="immunity-table">
    <caption>{radiated ? t('辐射抗扰度', 'Radiated immunity') : t('传导抗扰度', 'Conducted immunity')} · {rows.length}</caption>
    <thead><tr>
      <th scope="col">{t('标准与适用范围', 'Standard and scope')}</th>
      {columns.map(([key, label]) => <th key={key} scope="col">{label}</th>)}
      {radiated && <th scope="col">{distance}</th>}
    </tr></thead>
    <tbody>{rows.map(row => <tr key={row.standard}>
      <th scope="row">{row.standard}<small>{local(row.industryLabel)} · {local(row.scope)}</small></th>
      {columns.map(([key, label]) => <td key={key} data-label={label}>{local(row[key])}</td>)}
      {'distance' in row && <td data-label={distance}>{local(row.distance)}</td>}
    </tr>)}</tbody>
  </table>
}

function ImmunityOverview() {
  const { t } = useI18n()
  const [industry, setIndustry] = useState<IndustryFilter>('all')
  const industries = Object.keys(IMMUNITY_INDUSTRIES) as ImmunityIndustry[]
  return <Panel title={t('抗扰度国际标准总览', 'International immunity standards')}>
    <Choices<IndustryFilter> label={t('行业', 'Industry')} value={industry} onChange={setIndustry} options={[
      ['all', t('全部', 'All')],
      ...industries.map(key => {
        const label = IMMUNITY_INDUSTRIES[key]
        return [key, t(label.zh, label.en)] as const
      }),
    ]}/>
    <p>{t('以下按所列版次汇总，试验要求请核对适用标准和试验计划。',
      'This overview covers the editions shown. Check the applicable standard and test plan for requirements.')}</p>
    <ImmunityTable radiated industry={industry}/>
    <ImmunityTable radiated={false} industry={industry}/>
  </Panel>
}

const unitSymbols: Partial<Record<EngineeringUnit, string>> = {
  in2: 'in²', ft2: 'ft²', m2: 'm²', F: '°F', C: '°C',
}

function EngineeringFields({ category }: { category: EngineeringCategory }) {
  const { t } = useI18n()
  const units = Object.keys(ENGINEERING_UNIT_CONVERSIONS[category].units) as EngineeringUnit[]
  const input = useLinked<EngineeringUnit>(units[0],
    category === 'temperature' ? ENGINEERING_UNIT_CONVERSIONS.temperature.freezingPointF : 1)
  const conversions = units.map(unit => ({
    unit, value: convertEngineeringUnit(category, input.key, unit, input.value),
  }))
  return <>
    <div className="grid">{conversions.map(({ unit, value }) => input.field(unit, unitSymbols[unit] ?? unit, value))}</div>
    {conversions.some(row => row.value === null) && <ErrorHint>{t('请输入有效且在换算范围内的数值。', 'Enter a valid value within the conversion range.')}</ErrorHint>}
  </>
}

function EngineeringConverter() {
  const { t } = useI18n()
  const [category, setCategory] = useState<EngineeringCategory>('length')
  const categories = Object.keys(ENGINEERING_UNIT_CONVERSIONS) as EngineeringCategory[]
  return <Panel title={t('工程单位快捷换算', 'Engineering unit converter')}>
    <Choices<EngineeringCategory> label={t('换算类别', 'Category')} value={category} onChange={setCategory}
      options={categories.map(key => {
        const { label } = ENGINEERING_UNIT_CONVERSIONS[key]
        return [key, t(label.zh, label.en)] as const
      })}/>
    <p>{t('编辑任一数值，其他单位同步换算。', 'Edit any value to update the other units.')}</p>
    <EngineeringFields key={category} category={category}/>
  </Panel>
}

function PrefixTable() {
  const { t } = useI18n()
  return <details className="panel formulas">
    <summary>{t('SI 国际词头速查表', 'SI prefixes')} · Y – y <ChevronDown size={18}/></summary>
    <table>
      <thead><tr><th>{t('符号', 'Symbol')}</th><th>{t('名称', 'Name')}</th><th>{t('倍率', 'Factor')}</th></tr></thead>
      <tbody>{SI_PREFIXES.map(prefix => <tr key={prefix.symbol}>
        <th scope="row">{prefix.symbol}</th><td>{t(prefix.zh + ' · ' + prefix.name, prefix.name)}</td>
        <td>10<sup>{prefix.exponent}</sup></td>
      </tr>)}</tbody>
    </table>
  </details>
}

export function StandardsPage() {
  const { t } = useI18n()
  return <>
    <LimitTable/>
    <Panel title={t('ISO 11452-4 · BCI 等级', 'ISO 11452-4 · BCI levels')}>
      <table>
        <thead><tr><th>{t('等级', 'Level')}</th>{BCI_LEVELS.map(i => <th key={i.level}>{i.level}</th>)}</tr></thead>
        <tbody><tr><th>{t('电流 mA', 'Current mA')}</th>{BCI_LEVELS.map(i => <td key={i.level}>{i.mA}</td>)}</tr></tbody>
      </table>
      <p>{t(levelNote, 'Example currents only. Confirm the level and frequency range in the test plan.')}</p>
    </Panel>
    <EngineeringConverter/>
    <PrefixTable/>
    <ImmunityOverview/>
    <Panel title={t('射频接头速查', 'RF connectors')}><ConnectorTable items={CONNECTORS}/></Panel>
    <Panel title={t('相对介电常数', 'Relative permittivity')}>
      <table><thead><tr><th>{t('介质', 'Medium')}</th><th>{t('参考 εr', 'Typical εr')}</th></tr></thead>
        <tbody>{Object.entries(MEDIA).map(([name, er]) =>
          <tr key={name}><td>{name === 'air' ? t('空气 / 自由空间', 'Air / free space') : name}</td><td>{er}</td></tr>)}</tbody>
      </table>
    </Panel>
  </>
}
