import { BCI_LEVELS, CONNECTORS, CONNECTOR_WARNING, EMISSION_REFERENCE as ref, MEDIA, type Connector } from '../engine'
import { Panel, Warning } from '../components/FormulaField'

export const levelNote = '等级电流为预填示例，试验等级和频段请核对项目试验计划。'

export function LimitTable({ showWarning = true }: { showWarning?: boolean }) {
  return <Panel title="CISPR 32 辐射发射限值">
    <p>{ref.standards.join(' / ')}<br/>{ref.site} · {ref.detector}</p>
    <table>
      <thead><tr><th>类别</th><th>频段 MHz</th><th>3 m</th><th>10 m</th></tr></thead>
      <tbody>{ref.limits.map(row => <tr key={row.class + row.lowMHz}>
        <td>Class {row.class}</td><td>{row.lowMHz}–{row.highMHz}</td><td>{row.at3m}</td><td>{row.at10m}</td>
      </tr>)}</tbody>
    </table>
    <p>单位 {ref.unit}。{ref.note}</p>
    {showWarning && <Warning text={ref.warning}/>}
  </Panel>
}

export function ConnectorTable({ items }: { items: readonly Connector[] }) {
  return <>
    <p>展开接头名称查看应用和互配条件。</p>
    <div className="connectors">
      {items.map(c => <details key={c.name} data-record={[
        c.name, c.impedances.join('/') + ' Ω', '≤ ' + c.maxGHz + ' GHz',
        c.cwW + ' W @ ' + c.powerAtGHz + ' GHz', c.coupling, c.application, c.compatibility,
      ].join(' · ')}>
        <summary><strong>{c.name}</strong><span>{c.impedances.join('/')} Ω</span><span>≤ {c.maxGHz} GHz</span></summary>
        <p>{c.coupling} · {c.application}<br/>参考平均功率 {c.cwW} W @ {c.powerAtGHz} GHz<br/>{c.compatibility}</p>
      </details>)}
    </div>
    <p data-record={CONNECTOR_WARNING}>{CONNECTOR_WARNING}</p>
  </>
}

export function StandardsPage() {
  return <>
    <LimitTable/>
    <Panel title="ISO 11452-4 · BCI 等级">
      <table>
        <thead><tr><th>等级</th>{BCI_LEVELS.map(i => <th key={i.level}>{i.level}</th>)}</tr></thead>
        <tbody><tr><th>电流 mA</th>{BCI_LEVELS.map(i => <td key={i.level}>{i.mA}</td>)}</tr></tbody>
      </table>
      <p>{levelNote}</p>
    </Panel>
    <Panel title="射频接头速查"><ConnectorTable items={CONNECTORS}/></Panel>
    <Panel title="相对介电常数">
      <table><thead><tr><th>介质</th><th>参考 εr</th></tr></thead>
        <tbody>{Object.entries(MEDIA).map(([name, er]) =>
          <tr key={name}><td>{name === 'air' ? '空气 / 自由空间' : name}</td><td>{er}</td></tr>)}</tbody>
      </table>
    </Panel>
  </>
}
