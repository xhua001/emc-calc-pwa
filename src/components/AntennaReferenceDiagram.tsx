import { useId } from 'react'
import { useI18n } from '../i18n'
import type { SchwarzbeckAntennaPreset } from '../data/schwarzbeckAntennas'

export interface AntennaReferenceDiagramProps {
  model: string
  brand?: string
  geometryType: SchwarzbeckAntennaPreset['geometryType']
  distanceM: number
  antennaHeightM?: number
  dutHeightM?: number
  polarization?: 'H' | 'V' | 'HV'
  referencePointZh?: string
  referencePointEn?: string
  freqHintMHz?: number
}

function metres(n: number) {
  return Number.isFinite(n) && n >= 0 ? (Number.isInteger(n) ? n.toFixed(1) : String(n)) + ' m' : '—'
}

export function AntennaReferenceDiagram({
  model, brand, geometryType: type, distanceM, antennaHeightM = 1, dutHeightM = 1,
  polarization = 'H', referencePointZh, referencePointEn, freqHintMHz,
}: AntennaReferenceDiagramProps) {
  const { t } = useI18n()
  const marker = useId()
  const arrow = 'url(#' + marker + ')'
  const both = { markerStart: arrow, markerEnd: arrow }
  const efg = type === 'efg'
  const lp = type === 'log-periodic'
  const horn = type === 'horn'
  const x = horn || lp ? 174 : 114
  const harness = (freqHintMHz ?? (horn ? 1000 : 100)) < 1000
  const target = harness ? 284 : 322
  // Preserve the direction of the height offset within the space available in the sketch.
  const offset = 75 * (antennaHeightM - dutHeightM)
  const dy = !Number.isFinite(offset) ? 0 : efg ? Math.max(-4, Math.min(10, offset)) : Math.max(-21, Math.min(35, offset))
  const targetY = 115 + dy
  const label = {
    biconical: t('巴伦馈电点中心', 'Balun feed center'),
    hpba: t('中心馈电点', 'Feed center'),
    efg: t('有效辐射区', 'Active field region'),
    'log-periodic': t('最短振子前端', 'Shortest element tip'),
    horn: t('喇叭口面中心', 'Aperture center'),
  }[type]
  const aim = harness ? t('线束中心', 'Harness center') : t('DUT 本体中心', 'DUT center')
  const note = t(referencePointZh ?? label, referencePointEn ?? label)
  const name = [brand, t(model, model.replace('锥形振子', 'biconical elements'))].filter(Boolean).join(' ')
  return <figure className="antenna-diagram">
    <figcaption>{name}</figcaption>
    <svg viewBox="0 0 420 256" role="img" aria-label={[name, label, metres(distanceM), aim, polarization].join(' · ')}>
      <defs>
        <marker id={marker} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0 8 4 0 8Z" fill="var(--deep)"/>
        </marker>
      </defs>
      <g className="drawing">
        <path d="M18 221H402" strokeWidth="3"/>
        {Array.from({ length: 31 }, (_, i) => <path key={i} d={'M' + (22 + 12*i) + ' 222l-6 7'} opacity=".45"/>)}
        <path d={efg ? 'M63 162V221M362 162V221' : 'M110 119V210m-25 11 25-25 25 25'}/>
        <path d={`M270 ${144+dy}V221M350 ${144+dy}V221`}/>
        <g transform={`translate(0 ${dy})`}>
          <path d="M258 144H360"/>
          <rect x="301" y="96" width="42" height="38" rx="4" fill="var(--card)"/>
          <path d="M305 134v10m34-10v10M301 114h-44l-8 6h-10m62-1h-42l-8 6h-12"/>
        </g>
        {type === 'biconical' && <>
          <path d="M105 110 53 77V153L105 120ZM123 110 175 77V153L123 120Z" fill="var(--tint)"/>
          <path d="M53 96 105 115 53 134M175 96 123 115 175 134M53 115H175"/>
          <rect x="104" y="101" width="20" height="28" rx="4" fill="var(--card)"/>
        </>}
        {type === 'hpba' && <g fill="var(--tint)" strokeWidth="3">
          <path d="M111 115 78 70 48 115 78 160ZM117 115 150 70 180 115 150 160Z"/>
          <path d="M48 115H180M78 70V160M150 70V160" strokeWidth="1.5"/>
        </g>}
        {efg && <>
          <rect x="98" y="76" width="259" height="84" fill="var(--green)" opacity=".09" stroke="none"/>
          <path d="M60 74H365M60 162H365" strokeWidth="6"/>
          <path d="M63 76V160M362 76V160M50 119H63"/>
          {[141, 177, 213].map(a => <path key={a} d={'M' + a + ' 81v72'} markerEnd={arrow} stroke="var(--deep)" strokeDasharray="4 4"/>)}
        </>}
        {lp && <>
          <path d="M47 112H174M47 118H174"/>
          {[40, 32, 26, 21, 17, 13, 10, 7].map((h, i) =>
            <path key={i} d={'M' + [58,84,106,125,141,154,165,174][i] + ' ' + (115-h) + 'v' + 2*h} strokeWidth="3"/>)}
          <path d="M97 75V164L78 178H54" strokeDasharray="4 3" stroke="var(--sim-blue, var(--deep))"/>
        </>}
        {horn && <>
          <path d="M50 104H92L174 67V163L92 126H50Z" fill="var(--tint)"/>
          <path d="M50 99v32m9-27v22m33-22v22M65 110h35l74-25M65 120h35l74 25"/>
          <path d="M174 65v100" stroke="var(--deep)" strokeWidth="3"/>
        </>}
      </g>
      <g className="dimension">
        <path d={`M${x} 29V115L${target} ${targetY}V68M${target} 44V29M32 115H${x}M${target} ${targetY}H388`} strokeDasharray="4 4" opacity=".65"/>
        <path d={`M${x} 36H${target}`} {...both}/>
        <path d="M32 115V220" {...both}/><path d={`M388 ${targetY}V220`} {...both}/>
        <path d={`M${x} 115V59H48`} stroke="var(--danger)" strokeWidth="1.3"/>
        {polarization !== 'V' && <path d="M358 44H404" {...both}/>}
        {polarization !== 'H' && <path d="M381 21V67" {...both}/>}
      </g>
      <g stroke="var(--danger)" strokeWidth="2" fill="var(--card)">
        <circle cx={x} cy="115" r="8"/>
        <path d={`M${x-13} 115h26M${x} 102v26`}/>
        <circle cx={target} cy={targetY} r="4" fill="var(--danger)"/>
      </g>
      <g textAnchor="middle">
        <text x={(x+target)/2} y="24">d = {metres(distanceM)}</text>
        <text transform="translate(21 167) rotate(-90)">hₜ {metres(antennaHeightM)}</text>
        <text transform={`translate(405 ${167+dy/2}) rotate(-90)`}>hᵣ {metres(dutHeightM)}</text>
        <text x="46" y="53" textAnchor="start" className="ref-label">{label}</text>
        <text x="381" y="15">E · {polarization}</text>
        <text x={target} y="61">{aim}</text>
        <text x="321" y={131+dy}>DUT</text>
        {lp && <text x="54" y="194" textAnchor="start">Δ {t('相位中心', 'Phase center')}</text>}
        <text x="210" y="248">{t('金属参考地', 'Metal reference ground')}</text>
      </g>
    </svg>
    <p>{note} · {t('示意图不按比例', 'Not to scale')}</p>
    <div className="aim-key">
      <span aria-current={harness}>&lt; 1 GHz · {t('线束中心', 'Harness')}</span>
      <span aria-current={!harness}>≥ 1 GHz · DUT</span>
    </div>
  </figure>
}
