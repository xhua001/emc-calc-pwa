import { useI18n } from '../i18n'
import { BCI_LEVELS, CONNECTORS, CONNECTOR_WARNING, EMISSION_REFERENCE as ref, MEDIA, type Connector } from '../engine'
import { Panel, Warning } from '../components/FormulaField'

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
    <Panel title={t('射频接头速查', 'RF connectors')}><ConnectorTable items={CONNECTORS}/></Panel>
    <Panel title={t('相对介电常数', 'Relative permittivity')}>
      <table><thead><tr><th>{t('介质', 'Medium')}</th><th>{t('参考 εr', 'Typical εr')}</th></tr></thead>
        <tbody>{Object.entries(MEDIA).map(([name, er]) =>
          <tr key={name}><td>{name === 'air' ? t('空气 / 自由空间', 'Air / free space') : name}</td><td>{er}</td></tr>)}</tbody>
      </table>
    </Panel>
  </>
}
