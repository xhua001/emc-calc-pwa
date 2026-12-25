import { useMemo, useRef, useState, useEffect, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { basicUnits } from '../engine/basicUnits'
import type { PaSegment, PowerSimulationResult, SimulationPoint, SimulationSeries } from '../engine/powerSimulation'
import { Choices, Panel, useDisplay } from './FormulaField'

type Metric = 'recommended' | 'pep' | 'cw'
type Scale = 'log' | 'linear' | 'dbm'
const metrics = {
  recommended: ['recommendedPaW', 'recommendedPaDbm'],
  pep: ['pepPowerW', 'pepPowerDbm'],
  cw: ['cwPowerW', 'cwPowerDbm'],
} as const

const color = (d: number) => d === 1 ? 'var(--green)' : d === 3 ? 'var(--sim-blue)'
  : d === 10 ? 'var(--sim-orange)' : 'var(--sim-purple)'
const seriesKey = (s: SimulationSeries) => s.distanceM + ' m ' + s.polarization
const label = (f: number) => f >= 1000 ? f / 1000 + ' GHz' : f + ' MHz'
const tick = (n: number) => Number.isFinite(n) ? String(Number(n.toPrecision(3))) : '—'

export interface DetailRow {
  series: SimulationSeries
  point: SimulationPoint
}

export function PowerDetails({ rows, selected = false }: { rows: DetailRow[]; selected?: boolean }) {
  const fmt = useDisplay()
  return <div className="sim-table" tabIndex={0} role="region" aria-label={selected ? '光标频点明细' : '功率仿真明细'}>
    <table>
      <thead><tr>
        <th>{selected ? '距离 / 极化' : 'MHz · 距离 / 极化'}</th>
        <th>推荐 W</th><th>功放余量 dB</th><th>CW W</th><th>PEP W</th>
        <th>AF dB/m</th><th>增益 dBi</th><th>总线损 dB</th>
        <th>功放额定 W</th><th>天线 CW W</th><th>天线 PEP W</th><th>耐受 W</th>
        <th>校核 / 提示</th><th>场强 V/m</th><th>调制</th><th>天线型号</th>
      </tr></thead>
      <tbody>{rows.map(({ series: s, point: p }) => {
        const notes = [
          p.paExceeded ? '功放超限' : p.paRatedW === null && '功放未校核',
          p.antennaPowerExceeded ? '天线超限' : p.antennaMaxPowerW === null && '天线未校核',
          p.isNearField && '近场', p.isDeepNull && '深波谷',
        ].filter(Boolean)
        return <tr key={seriesKey(s) + '/' + p.freqMHz} className={p.paExceeded || p.antennaPowerExceeded ? 'sim-alert-row' : ''}>
          <th scope="row">{!selected && p.freqMHz + ' · '}{seriesKey(s)}</th>
          <td>{fmt(p.recommendedPaW)}</td><td>{fmt(p.paMarginDb)}</td>
          <td>{fmt(p.cwPowerW)}</td><td>{fmt(p.pepPowerW)}</td>
          <td>{fmt(p.afDbPerM)}</td><td>{fmt(p.gainDbi)}</td><td>{fmt(p.totalLossDb)}</td>
          <td>{fmt(p.paRatedW)}</td><td>{fmt(p.antennaCwW)}</td><td>{fmt(p.antennaPepW)}</td>
          <td>{fmt(p.antennaMaxPowerW)}</td><td>{notes.join(' · ') || '参考值内'}</td>
          <td>{fmt(p.targetFieldVPerM)}</td><td>{p.modulation}</td><td>{p.antennaModel}</td>
        </tr>
      })}</tbody>
    </table>
  </div>
}

interface ChartProps {
  result: PowerSimulationResult
  envelope: PaSegment[]
}

const left = 53, top = 45, bottom = 234, height = 268

function geometry({ result, envelope }: ChartProps, width: number, logX: boolean, scale: Scale, metric: Metric) {
  const samples = result.series[0].points
  const low = samples[0].freqMHz
  const high = samples[samples.length - 1].freqMHz
  const right = width - 16
  const axis = logX ? Math.log10 : (n: number) => n
  const span = axis(high) - axis(low)
  const x = (f: number) => left + (right - left) * (span > 0 ? (axis(f) - axis(low)) / span : 0.5)
  const xs = samples.map(p => x(p.freqMHz))
  const key = metrics[metric][scale === 'dbm' ? 1 : 0]
  const transform = scale === 'log' ? Math.log10 : (v: number) => v
  let min = Infinity, max = -Infinity
  function include(value: number) {
    min = Math.min(min, transform(value))
    max = Math.max(max, transform(value))
  }
  for (const s of result.series) for (const p of s.points) include(p[key])
  const bands = envelope.flatMap(b => {
    if (b.minMHz > high || b.maxMHz < low) return []
    const power = scale === 'dbm' ? basicUnits('W', b.ratedPowerW)?.dBm : b.ratedPowerW
    if (power == null) return []
    include(power)
    return [{ start: Math.max(low, b.minMHz), end: Math.min(high, b.maxMHz), power }]
  })

  if (scale === 'log') {
    min = Math.floor(min)
    max = Math.max(min + 1, Math.ceil(max))
  } else if (scale === 'linear') min = 0
  else {
    min = Math.floor(min / 5) * 5
    max = Math.max(min + 5, Math.ceil(max / 5) * 5)
  }
  const y = (v: number) => bottom - (transform(v) - min) / (max - min) * (bottom - top)
  const count = scale === 'log' ? Math.min(5, max - min) : 4
  const gridY = Array.from({ length: count + 1 }, (_, i) => {
    const value = min + (max - min) * (i / count)
    return { pos: bottom - (bottom - top) * i / count, text: scale === 'log' ? tick(10 ** value) : tick(value) }
  })
  const gridX: { pos: number; text: string }[] = []
  function addTick(f: number) {
    const pos = x(f)
    if (f >= low && f <= high && gridX.every(t => Math.abs(t.pos - pos) > 50)) {
      gridX.push({ pos, text: tick(f) })
    }
  }
  addTick(low)
  addTick(high)
  if (logX) {
    for (const step of [1, 2, 5]) {
      for (let i = Math.floor(Math.log10(low)); i <= Math.ceil(Math.log10(high)); i++) addTick(step * 10 ** i)
    }
  } else {
    const n = Math.max(2, Math.floor((right - left) / 70))
    for (let i = 1; i < n; i++) addTick(low + (high - low) * (i / n))
  }
  const cuts = new Set(result.spliceFreqsMHz)
  const curves = result.series.map(s => {
    const ys = s.points.map(p => y(p[key]))
    // Never draw a slope across a change of antenna or a clipped band.
    const path = s.points.map((p, i) => (i === 0 || cuts.has(p.freqMHz) ? 'M' : 'L') + xs[i] + ',' + ys[i]).join('')
    const dots = s.points.flatMap((p, i) => (i === 0 || cuts.has(p.freqMHz)) &&
      (i === samples.length - 1 || cuts.has(samples[i + 1].freqMHz)) ? [i] : [])
    return { id: seriesKey(s), s, ys, path, dots }
  })
  const steps = bands.map(({ start, end, power }, i) =>
    (i && bands[i - 1].end === start ? 'V' + y(power) : 'M' + x(start) + ',' + y(power)) + 'H' + x(end)).join('')
  const exceeded = samples.map((_, i) => result.series.some(s => s.points[i].paExceeded) ?
    'M' + xs[i] + ',' + (bottom - 4) + 'v4' : '').join('')
  return { right, xs, x, gridX, gridY, curves, steps, exceeded, high, bands, y }
}

// The nearest sample in screen space is also the nearest one on the selected axis.
function nearest(xs: number[], x: number) {
  let a = 0, b = xs.length - 1
  while (a < b) {
    const m = Math.floor((a + b) / 2)
    if (xs[m] < x) a = m + 1
    else b = m
  }
  return a && x - xs[a - 1] < xs[a] - x ? a - 1 : a
}

export function PowerSimChart({ result, envelope }: ChartProps) {
  const [logX, setLogX] = useState(true)
  const [scale, setScale] = useState<Scale>('log')
  const [metric, setMetric] = useState<Metric>('recommended')
  const [hidden, setHidden] = useState<string[]>([])
  const [selected, setSelected] = useState<number>()
  const svg = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(416)
  useEffect(() => {
    const el = svg.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setWidth(Math.max(240, Math.round(entry.contentRect.width)))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const g = useMemo(() => geometry({ result, envelope }, width, logX, scale, metric), [result, envelope, width, logX, scale, metric])
  const samples = result.series[0].points
  const index = nearest(g.xs, g.x(Math.max(samples[0].freqMHz, Math.min(selected ?? result.summary.worst.freqMHz, g.high))))
  const current = samples[index]
  const near = result.series.find(s => s.distanceM === 1 && s.points[0].isNearField)
  // A change of distance or polarization can remove the last visible series.
  const restore = g.curves.every(c => hidden.includes(c.id))
  const effectiveHidden = restore ? hidden.filter(id => !g.curves.some(c => c.id === id)) : hidden
  const shown = (id: string) => !effectiveHidden.includes(id)
  function toggle(id: string) {
    setHidden(shown(id) ? [...effectiveHidden, id] : effectiveHidden.filter(v => v !== id))
  }
  function inspect(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    if (rect.width) setSelected(samples[nearest(g.xs, (e.clientX - rect.left) * width / rect.width)].freqMHz)
  }
  function overlay(id: string, title: string) {
    return <button aria-pressed={shown(id)} onClick={() => toggle(id)}>{title}</button>
  }
  const visible = g.curves.filter(c => shown(c.id))
  return <Panel title="频响功率曲线" aside={<small>{samples.length} 个频点</small>}>
    <Choices<Metric> label="曲线指标" value={metric} onChange={setMetric}
      options={[[ 'recommended','推荐功放'], ['pep','调制峰值 PEP'], ['cw','CW 功率']]}/>
    <div className="sim-axes">
      <Choices label="频率轴" value={logX ? 'log' : 'linear'} onChange={v => setLogX(v === 'log')}
        options={[['log','对数 Log'], ['linear','线性']]}/>
      <Choices<Scale> label="功率轴" value={scale} onChange={setScale}
        options={[[ 'log','W 对数'], ['linear','W 线性'], ['dbm','dBm']]}/>
    </div>
    <div className="sim-legend" role="group" aria-label="显示曲线与标记">
      {g.curves.map(({ id, s }) => <button key={id} aria-pressed={shown(id)}
        disabled={shown(id) && visible.length === 1} onClick={() => toggle(id)}>
        <i style={{ borderColor: color(s.distanceM), borderTopStyle: s.polarization === 'H' ? 'solid' : 'dashed' }}/>{id}
      </button>)}
      {!!envelope.length && overlay('pa', '功放红线')}
      {!!result.spliceFreqsMHz.length && overlay('cut', '换天线')}
      {near && overlay('near', '近场阴影')}
    </div>
    <svg ref={svg} className="sim-plot" viewBox={'0 0 ' + width + ' ' + height} preserveAspectRatio="none"
      role="img" aria-label="功率随频率变化，横轴 MHz，水平实线，垂直虚线"
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); inspect(e) }} onPointerMove={inspect}>
      {near && shown('near') && <rect x={left} y={top} height={bottom - top}
        width={(near.nearFieldUpperMHz >= g.high ? g.right : g.x(near.nearFieldUpperMHz)) - left} fill="#fbbf24" opacity=".19"/>}
      <text x={left - 8} y={16} textAnchor="end">{scale === 'dbm' ? 'dBm' : 'W'}</text>
      {g.gridY.map(t => <g key={t.pos}>
        <path d={'M' + left + ' ' + t.pos + 'H' + g.right} stroke="var(--border)"/>
        <text x={left - 7} y={t.pos + 4} textAnchor="end">{t.text}</text>
      </g>)}
      {g.gridX.map(t => <g key={t.pos}>
        <path d={'M' + t.pos + ' ' + top + 'V' + bottom} stroke="var(--border)" strokeDasharray="2 4"/>
        <text x={t.pos} y={bottom + 19} textAnchor={t.pos === g.right ? 'end' : t.pos === left ? 'start' : 'middle'}>{t.text}</text>
      </g>)}
      <text x={left - 8} y={bottom + 19} textAnchor="end">MHz</text>
      {shown('cut') && result.spliceFreqsMHz.map((f, i) => <g key={i}>
        <path d={'M' + g.x(f) + ' ' + top + 'V' + bottom} stroke="var(--muted)" strokeDasharray="4 3"/>
        <text x={Math.max(left + 32, Math.min(g.right - 30, g.x(f)))} y={15 + i * 17} textAnchor="middle">{label(f)}</text>
      </g>)}
      {visible.map(({ id, s, path, ys, dots }) => <g key={id} fill={color(s.distanceM)}>
        <path d={path} fill="none" stroke={color(s.distanceM)} strokeWidth={s.polarization === 'H' ? 2 : 2.6}
          strokeDasharray={s.polarization === 'V' ? '6 4' : undefined} strokeLinejoin="round"/>
        {dots.map(i => <circle key={i} cx={g.xs[i]} cy={ys[i]} r="3"/>)}
      </g>)}
      {shown('pa') && <g stroke="var(--sim-red)" fill="none" strokeWidth="2">
        <path d={g.steps} strokeDasharray="7 4"/>
        {g.bands.map(b => b.start === b.end && <circle key={b.start} r="3" cx={g.x(b.start)} cy={g.y(b.power)}/>)}
        <path d={g.exceeded} strokeWidth="3"/>
      </g>}
      <path d={'M' + g.xs[index] + ' ' + top + 'V' + bottom} stroke="var(--text)" opacity=".7"/>
      {visible.map(c => <circle key={c.id} cx={g.xs[index]} cy={c.ys[index]} r="4"
        fill={color(c.s.distanceM)} stroke="var(--card)" strokeWidth="1.5"/>)}
    </svg>
    <p>H 实线，V 虚线。相同结果会重合。{near && shown('near') && '浅黄区 < ' + near.nearFieldUpperMHz.toFixed(1) + ' MHz @ 1 m。'}
      {!!envelope.length && shown('pa') && '红色虚线为功放额定值，底部红标按全部推荐功率判定超限。'}</p>
    <div className="sim-cursor">
      <button className="icon" aria-label="上一频点" disabled={!index} onClick={() => setSelected(samples[index - 1].freqMHz)}><ChevronLeft/></button>
      <div><strong>{current.freqMHz} MHz · {current.modulation}</strong><p>{current.antennaModel} · {current.targetFieldVPerM} V/m</p></div>
      <button className="icon" aria-label="下一频点" disabled={index === samples.length - 1} onClick={() => setSelected(samples[index + 1].freqMHz)}><ChevronRight/></button>
    </div>
    <PowerDetails selected rows={result.series.map(series => ({ series, point: series.points[index] }))}/>
    <p>点选或横滑曲线查看采样点，左右滑表查看 AF、增益、线损与天线端功率。功放余量为负表示不足，— 表示未校核。</p>
  </Panel>
}
