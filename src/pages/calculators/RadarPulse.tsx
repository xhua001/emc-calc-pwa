import { useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Copy, Download, Info } from 'lucide-react'
import { AntennaReferenceDiagram } from '../../components/AntennaReferenceDiagram'
import type { RecordResult } from '../../components/CalculatorShell'
import { Choices, ErrorHint, FormulaField, Panel, numberOf, useInput } from '../../components/FormulaField'
import { FIELD_PROBES } from '../../data/fieldProbes'
import { RADAR_PULSE_ANTENNAS } from '../../data/schwarzbeckAntennas'
import { tools } from '../../data/toolCatalog'
import { parseAntennaTable } from '../../engine/powerSimulation'
import {
  RADAR_PULSE_PRESETS, exportRadarPulseCsv, runRadarPulseSimulation,
  type RadarBand, type RadarPulsePoint, type RadarPulseResult,
} from '../../engine/radarPulse'
import { useI18n } from '../../i18n'

type Preset = (typeof RADAR_PULSE_PRESETS)[number]['id'] | 'custom'
const defaultAntennas = { 'l-band': 'bbha-9120k', 's-band': 'sgh-wr284', 'ls-dual': 'bbha-9120j' }
const presetNames = ['L-Band', 'S-Band', 'L + S']
const format = (n: number, digits = 2) => n !== 0 && (Math.abs(n) < 10 ** -digits || Math.abs(n) >= 1e6)
  ? n.toExponential(digits) : String(Number(n.toFixed(digits)))
const watts = (w: number) => w >= 1000 ? format(w / 1000, 3) + ' kW' : format(w) + ' W'
const db = (n: number) => (n > 0 ? '+' : '') + format(n) + ' dB'
const bandLabel = (bands: readonly RadarBand[]) => bands.map(b =>
  b.minMHz === b.maxMHz ? b.minMHz : b.minMHz + '–' + b.maxMHz).join(' / ') + ' MHz'

function Shortcuts({ input, values, unit, label }: {
  input: ReturnType<typeof useInput>; values: number[]; unit: string; label: string
}) {
  return <div className="radar-input">
    <FormulaField {...input} label={label} unit={unit}/>
    <Choices<number> label={label} value={input.value} onChange={v => input.set(String(v))}
      options={values.map(v => [v, (unit === 'm' ? v.toFixed(1) : v) + ' ' + unit])}/>
  </div>
}

export function RadarPulse({ record }: { record: RecordResult }) {
  const { t } = useI18n()
  const [preset, setPreset] = useState<Preset>('l-band')
  const [antennaId, setAntenna] = useState<string>(defaultAntennas['l-band'])
  const [overrides, setOverrides] = useState<Record<string, { csv: string; limit: string }>>({})
  const [useCsv, setUseCsv] = useState(false)
  const [probeId, setProbe] = useState(FIELD_PROBES[0].id)
  const field = useInput(600)
  const width = useInput(3)
  const prf = useInput(300)
  const distance = useInput('1.0')
  const loss = useInput(0)
  const margin = useInput(3)
  const rated = useInput(2000)
  const cw = useInput(20)
  const start = useInput(1200)
  const end = useInput(1400)
  const count = useInput(21)
  const results = useRef<HTMLDivElement>(null)
  const setup = useRef<HTMLDivElement>(null)
  const selected = RADAR_PULSE_ANTENNAS.find(a => a.id === antennaId)!
  const probe = FIELD_PROBES.find(p => p.id === probeId)
  const { csv, limit } = overrides[antennaId] ?? { csv: '', limit: String(selected.maxPowerW) }
  function updateCurve(text: string, rating: string) {
    setOverrides(prev => ({ ...prev, [antennaId]: { csv: text, limit: rating } }))
  }
  const parsed = useMemo(() => useCsv ? parseAntennaTable(csv) : null, [useCsv, csv])
  const points = parsed ? parsed.points : selected.points
  const min = points[0]?.freqMHz
  const max = points.at(-1)?.freqMHz
  const bands = useMemo<readonly RadarBand[]>(() => RADAR_PULSE_PRESETS.find(p => p.id === preset)?.bands ??
    [{ minMHz: start.value, maxMHz: end.value, pointCount: start.value === end.value ? 1 : count.value }],
  [preset, start.value, end.value, count.value])
  const model = useCsv ? selected.model + ' (CSV)' : selected.model
  const maxPowerW = useCsv ? numberOf(limit) : selected.maxPowerW

  function loadPreset(id: Preset) {
    setPreset(id)
    if (id === 'custom') {
      if (preset !== 'custom') {
        const band = bands[0]
        start.set(String(band.minMHz))
        end.set(String(band.maxMHz))
      }
      return
    }
    const p = RADAR_PULSE_PRESETS.find(item => item.id === id)!
    field.set(String(p.targetPeakFieldVPerM))
    width.set(String(p.pulseWidthUs))
    prf.set(String(p.prfHz))
    setUseCsv(false)
    setAntenna(defaultAntennas[id])
  }

  function validate() {
    if (parsed?.warnings.length) {
      const lines = parsed.warnings.slice(0, 6).map(w => w.match(/\d+/)?.[0]).join(', ')
      return t('请修正无效或重复的数据行 ', 'Correct invalid or duplicate CSV rows ') + lines +
        (parsed.warnings.length > 6 ? '…' : '')
    }
    if (parsed?.error) return t('请粘贴有效的天线 CSV。', 'Paste a valid antenna CSV.')
    if (preset === 'custom' && (!(start.value > 0 && end.value >= start.value) ||
        (start.value !== end.value && (!Number.isInteger(count.value) || count.value < 2 || count.value > 100000)))) {
      return t('起止频率须为正且升序，区间取 2–100000 个整数点。', 'Use positive ascending frequencies and 2–100000 whole points per range.')
    }
    if (max === undefined || bands.some(b => b.minMHz < min || b.maxMHz > max)) {
      return t('频段超出天线曲线范围，请更换天线或调整频段。可用范围 ', 'Choose a covering antenna or adjust the band. Available range ') + min + '–' + max + ' MHz'
    }
    if (!(width.value >= 0.5 && width.value <= 100 && prf.value >= 50 && prf.value <= 10000)) {
      return t('脉宽须为 0.5–100 μs，PRF 须为 50–10000 Hz。', 'Use 0.5–100 μs and a PRF of 50–10000 Hz.')
    }
    if (!(loss.value >= 0 && margin.value >= 0)) return t('损耗和余量须为非负数。', 'Enter nonnegative loss and margin.')
    if (!(distance.value > 0 && field.value > 0 && maxPowerW > 0 && (rated.optionalValue ?? 1) > 0 && cw.value > 0)) {
      return t('场强、距离和功率须大于零。功放额定值可留空。', 'Field, distance and power must be positive. The PA rating may be blank.')
    }
  }
  const error = validate()
  const result = useMemo(() => error ? null : runRadarPulseSimulation({
    bands, targetPeakFieldVPerM: field.value, pulseWidthUs: width.value, prfHz: prf.value,
    distanceM: distance.value, antenna: { points, model, maxPowerW },
    totalLossDb: loss.value, marginDb: margin.value, paPeakRatedW: rated.optionalValue,
    fieldProbe: probe, cwCalFieldVPerM: cw.value,
  }), [error, bands, field.value, width.value, prf.value, distance.value, points, model, maxPowerW,
    loss.value, margin.value, rated.optionalValue, probe, cw.value])

  // At 100 μs × 10 kHz, binary rounding leaves the duty cycle just short of 1.
  const displayResult = result && width.value === 100 && prf.value === 10000
    ? { ...result, dutyCycle: 1, peakToAvgDb: 0 } : result
  return <div className="simulation sim-workbench">
    <div className="stack sim-config" ref={setup}>
      <Panel title={t('OEM 雷达预设', 'OEM radar presets')}>
        <div className="radar-presets">
          {RADAR_PULSE_PRESETS.map((p, i) => <button key={p.id} aria-pressed={preset === p.id} onClick={() => loadPreset(p.id)}>
            <strong>{i === 2 ? t('L + S 双段', 'L + S dual') : presetNames[i]}</strong>
            <span>{i === 0 ? '1.2–1.4 GHz' : i === 1 ? '2.7–3.1 GHz' : t('两段独立扫频', 'Separate sweeps')} · 600 V/m</span>
          </button>)}
          <button aria-pressed={preset === 'custom'} onClick={() => loadPreset('custom')}>
            <strong>{t('自定义频段', 'Custom band')}</strong><span>{t('起止频率与点数', 'Range and point count')}</span>
          </button>
        </div>
        {preset === 'custom' && <div className="grid">
          <FormulaField label={t('起始频率', 'Start')} unit="MHz" {...start}/>
          <FormulaField label={t('终止频率', 'Stop')} unit="MHz" {...end}/>
          {start.value === end.value ? <p>{t('单频 · 1 点', 'Single frequency · 1 point')}</p> :
            <FormulaField label={t('扫频点数', 'Points')} {...count}/>}
        </div>}
        <button className="sim-jump radar-jump" onClick={() => results.current?.scrollIntoView()}>
          {result ? t('查看结果', 'View results') + ' · ' + watts(result.worst.peakFwdPowerW) : t('查看输入提示', 'Review inputs')} ↓
        </button>
      </Panel>
      <Panel title={t('雷达天线', 'Radar antenna')}>
        <select value={antennaId} aria-label={t('雷达天线', 'Radar antenna')} onChange={e => {
          setAntenna(e.target.value)
          setUseCsv(false)
        }}>
          {RADAR_PULSE_ANTENNAS.map(a => <option key={a.id} value={a.id}>{a.model} · {a.minMHz}–{a.maxMHz} MHz</option>)}
        </select>
        <button className="toggle" role="switch" aria-checked={useCsv} onClick={() => setUseCsv(!useCsv)}>{t('用 CSV 覆盖天线曲线', 'Override curve with CSV')}<span/></button>
        {useCsv ? <>
          <label className="single">{t('频率与天线系数或增益', 'Frequency and AF or gain')}
            <textarea value={csv} placeholder={'MHz,Gain(dBi)\n1200,17\n1400,19'} spellCheck={false} onChange={e => updateCurve(e.target.value, limit)}/>
          </label>
          <p>{t('无表头默认 MHz、AF (dB/m)。仅读取 H 列，线损和失配请计入链路损耗。切换天线或加载预设会关闭覆盖。', 'Default columns are MHz and AF (dB/m). Only H is used. Include cable and mismatch losses below. Changing antenna or loading a preset disables the override.')}</p>
          <FormulaField label={t('天线参考功率', 'Antenna reference rating')} unit="W" raw={limit} set={v => updateCurve(csv, v)}/>
          {points.length > 0 && <p>{points.length} {t('点', 'points')} · {min}–{max} MHz</p>}
        </> : <p>{selected.brand} · {t('参考功率', 'Reference rating')} {selected.maxPowerW} W. {t('典型曲线仅供初选，请核对实测证书。', 'Typical curve only. Check the calibration certificate.')}</p>}
        {!useCsv && antennaId === 'bbha-9120k' && <p>7/16 DIN · 1700 W @ 1 GHz · 1400 W @ 1.5 GHz</p>}
        {!useCsv && selected.brand === 'SGH' && <p>{t('仅为脉冲峰值参考，连续热额定值需另核。', 'Pulse rating only. Verify continuous thermal rating separately.')}</p>}
        <details open>
          <summary>{t('布置与参考点', 'Setup and reference point')} · ISO 11452-2</summary>
          <AntennaReferenceDiagram {...selected} model={model} distanceM={distance.value} freqHintMHz={bands[0].minMHz}/>
        </details>
      </Panel>
      <Panel title={t('脉冲与距离', 'Pulse and distance')}>
        <Shortcuts label={t('目标峰值场强', 'Peak field')} input={field} values={[200, 300, 600]} unit="V/m"/>
        <Shortcuts label={t('脉宽 τ', 'Width τ')} input={width} values={[3, 6]} unit="μs"/>
        <FormulaField label="PRF" unit="Hz" {...prf}/>
        <Shortcuts label={t('测试距离 d', 'Test distance d')} input={distance} values={[0.5, 1, 3]} unit="m"/>
      </Panel>
      <Panel title={t('链路与校准', 'Link and calibration')}>
        <div className="grid">
          <FormulaField label={t('总链路损耗', 'Total link loss')} unit="dB" {...loss}/>
          <FormulaField label={t('功放余量', 'PA margin')} unit="dB" {...margin}/>
          <FormulaField label={t('功放额定峰值（可选）', 'PA peak (optional)')} unit="W" optional {...rated}/>
          <FormulaField label={t('低电平 CW 场强', 'Low-level CW field')} unit="V/m" {...cw}/>
        </div>
        <label className="single">{t('场强探头校核', 'Field probe check')}
          <select value={probeId} onChange={e => setProbe(e.target.value)}>
            <option value="">{t('关闭校核', 'Off')}</option>
            {FIELD_PROBES.map(p => <option key={p.id} value={p.id}>{p.brand} {p.model}</option>)}
          </select>
        </label>
        {probe && <p>{probe.minMHz}–{probe.maxMHz} MHz · {probe.minVPerM}–{probe.maxVPerM} V/m<br/>{t(probe.accuracyNoteZh, probe.accuracyNoteEn)}</p>}
        <button className="sim-jump radar-jump" onClick={() => results.current?.scrollIntoView()}>{t('查看结果', 'View results')} ↓</button>
      </Panel>
    </div>
    <div className="stack radar-results" ref={results}>
      {displayResult ? <Report result={displayResult} bands={bands} record={record}/> :
        <ErrorHint>{error ?? t('无法仿真，请检查输入数值范围和天线曲线。', 'Simulation unavailable. Check values and antenna curve.')}</ErrorHint>}
      <button className="link radar-jump" onClick={() => setup.current?.scrollIntoView()}>↑ {t('调整参数', 'Adjust inputs')}</button>
    </div>
  </div>
}

interface ReportProps {
  result: RadarPulseResult
  bands: readonly RadarBand[]
  record: RecordResult
}

function Report({ result, bands, record }: ReportProps) {
  const { lang, t } = useI18n()
  const { conditions: c, points, worst: w, dutyCycle, peakToAvgDb, cwScaleUpDb } = result
  const { fieldProbe: probe, paPeakRatedW: rated } = c
  const [downloadError, setDownloadError] = useState(false)
  const paFail = points.some(p => p.paExceeded)
  const antPeak = points.some(p => p.antennaPeakExceeded)
  const antAvg = points.some(p => p.antennaAvgExceeded)
  const probeFail = points.some(p => p.probeExceeded)
  const near = points.some(p => p.isNearField)
  const duty = format(dutyCycle * 100, 5) + '%'
  const cards = [
    [t('最大前向峰值', 'Max forward peak'), watts(w.peakFwdPowerW), format(w.peakFwdPowerDbm) + ' dBm'],
    [t('建议功放峰值', 'PA with margin'), watts(w.recommendedPaPeakW), format(w.recommendedPaPeakDbm) + ' dBm'],
    [t('占空比 D · 峰均差', 'Duty D · Peak/avg'), duty, db(peakToAvgDb)],
    [t('平均热功率', 'Average power'), format(w.avgFwdPowerW, 4) + ' W', format(w.avgFwdPowerDbm) + ' dBm'],
    [t('50 Ω 瞬时峰值', '50 Ω peak voltage'), format(w.peakVoltage50OhmV) + ' V', '√(2 × P × 50 Ω)'],
    [t('CW 外推抬升', 'CW scaling'), db(cwScaleUpDb!), 'CW ' + format(w.cwCalPowerW!, 4) + ' W'],
  ]
  const unchecked = t('未校核', 'Unchecked')
  const checks = [
    {
      label: t('脉冲功放', 'Pulse amplifier'),
      status: !rated ? 'sim-unknown' : paFail ? 'error' : 'sim-ok',
      message: rated ? (paFail ? t('含余量需求超限', 'Insufficient rating') : t('含余量需求在额定值内', 'Within rating')) +
        ' · ' + watts(w.recommendedPaPeakW) + ' / ' + watts(rated) : unchecked,
    },
    {
      label: t('天线与接头', 'Antenna and connectors'),
      status: antAvg || antPeak ? 'error' : 'warning',
      message: [
        t('端口峰值', 'Port peak') + ' ' + watts(w.peakAntPowerW) + (antPeak ? t(' 超限', ' exceeded') : ''),
        t('平均', 'Average') + ' ' + watts(w.peakAntPowerW * dutyCycle) + (antAvg ? t(' 超限', ' exceeded') : ''),
        t('参考值', 'Reference') + ' ' + watts(c.maxPowerW),
        format(w.peakVoltage50OhmV) + ' V · ' + t('按频点核对脉冲、连续功率和接头耐压。', 'Verify pulse, CW and connector voltage limits by frequency.'),
      ].join(' · '),
    },
    {
      label: t('场强探头', 'Field probe'),
      status: !probe ? 'sim-unknown' : probeFail ? 'error' : 'warning',
      message: probe ? [
        probe.model,
        (bands.some(b => b.minMHz < probe.minMHz || b.maxMHz > probe.maxMHz) ? t('超出频段 ', 'Outside band ') : '') +
          probe.minMHz + '–' + probe.maxMHz + ' MHz',
        (c.targetPeakFieldVPerM > probe.maxVPerM || c.targetPeakFieldVPerM < probe.minVPerM ? t('超出量程 ', 'Outside range ') : '') +
          probe.minVPerM + '–' + probe.maxVPerM + ' V/m',
        t('核对窄脉冲响应。', 'Check short-pulse response.'),
      ].join(' · ') : unchecked,
    },
    {
      label: t('实测复核', 'Pulse verification'),
      status: 'warning',
      message: t('平均功率计比峰值低 ', 'Average meter reads below peak by ') + format(peakToAvgDb) +
        t(' dB。GMW3097 / FMC1278 禁止仅用 CW 外推，须用宽带峰值功率计复核脉冲包络。',
          ' dB. For GMW3097 / FMC1278, never rely on CW scaling alone. Verify the envelope with a broadband peak power meter.'),
    },
  ]
  const nearMessage = t('包含近场频点，仅供选型，请按替代法实测标定。', 'Near-field points included. Use substitution calibration for verification.')
  const title = t(tools['radar-pulse'].title, tools['radar-pulse'].titleEn)
  const worst = t('最严酷频点', 'Worst case') + ' ' + format(w.freqMHz, 5) + ' MHz'
  const summary = [
    c.antennaModel + ' · ' + bandLabel(bands) + ' · ' + worst,
    c.targetPeakFieldVPerM + ' V/m · ' + c.distanceM + ' m · τ ' + c.pulseWidthUs + ' μs · PRF ' + c.prfHz + ' Hz',
    t('损耗', 'Loss') + ' ' + c.totalLossDb + ' dB · ' + t('余量', 'Margin') + ' ' + c.marginDb + ' dB · CW ' + c.cwCalFieldVPerM + ' V/m',
    ...cards.map(row => row.join(' · ')),
    ...checks.map(check => check.label + ' · ' + check.message),
    ...(near ? [nearMessage] : []),
  ].join('\n')
  function download() {
    const csv = exportRadarPulseCsv(result, lang)
    if (!csv) return setDownloadError(true)
    const link = document.createElement('a')
    try {
      link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
      link.download = 'Radar-Pulse-' + lang + '.csv'
      document.body.append(link)
      link.click()
      setDownloadError(false)
    } catch {
      setDownloadError(true)
    } finally {
      link.remove()
      if (link.href) window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    }
  }
  return <>
    <div className="sim-row" data-summary={summary}>
      <h2>{t('直接峰值校准', 'Direct peak calibration')}</h2>
      <small>{bandLabel(bands)} · {worst}</small>
    </div>
    <div className="radar-kpis">
      {cards.map(([label, value, detail]) => <section key={label} className="panel">
        <h3>{label}</h3><strong>{value}</strong><small>{detail}</small>
      </section>)}
    </div>
    <div className="radar-checks" role="status">
      {checks.map(({ label, message, status }) => <div key={label} className={'hint ' + status}>
        {status === 'sim-ok' ? <CheckCircle2 size={16}/> : status === 'sim-unknown' ? <Info size={16}/> : <AlertTriangle size={16}/>}
        <div><strong>{label}</strong> · {message}</div>
      </div>)}
      {near && <div className="hint warning"><AlertTriangle size={16}/>{nearMessage}</div>}
    </div>
    <Envelope result={result}/>
    <Spectrum key={bandLabel(bands)} result={result} bands={bands}/>
    <Panel title={t('频点明细', 'Frequency details') + ' · ' + points.length}>
      <div className="sim-buttons">
        <button className="sim-primary" onClick={download}><Download size={17}/>{t('导出 CSV', 'Export CSV')}</button>
        <button onClick={() => record(title, title + '\n' + summary, true)}><Copy size={17}/>{t('复制摘要', 'Copy summary')}</button>
      </div>
      {downloadError && <p className="hint error">{t('CSV 生成失败，请检查数据。', 'Cannot generate CSV. Check input data.')}</p>}
      <DetailTable key={bandLabel(bands) + points.length} result={result}/>
    </Panel>
  </>
}

function Envelope({ result }: { result: RadarPulseResult }) {
  const { t } = useI18n()
  const { worst: w, periodUs, dutyCycle, peakToAvgDb, conditions: c } = result
  const title = t('时域脉冲包络', 'Pulse envelope')
  // Enlarge narrow pulses and the peak-average gap so both remain visible.
  const continuous = dutyCycle >= 1 - Number.EPSILON
  const width = continuous ? 175 : Math.max(58, Math.min(152, dutyCycle * 175))
  const avgY = continuous ? 66 : 143 - dutyCycle * 40
  const path = continuous ? 'M18 66H402' : `M18 163H36V66h${width}V163H211V66h${width}V163H402`
  return <Panel title={title}>
    <svg className="radar-chart" viewBox="0 0 420 204" role="img" aria-label={title}>
      <path className="plot-grid" d="M18 39V163H402M18 66H402M18 114H402"/>
      <path d={path + (continuous ? 'V163H18Z' : 'Z')} fill="var(--tint)" stroke="none"/>
      <path d={path} className="plot-peak"/>
      <path d={`M36 40V29H${36+width}V40M36 171v9H211v-9`} className="dimension"/>
      <text x="36" y="20">τ = {c.pulseWidthUs} μs</text>
      <text x="36" y="198">T = {format(periodUs)} μs</text>
      <text x="402" y="198" textAnchor="end">D = {format(dutyCycle * 100, 5)}%</text>
      <text x="402" y="54" textAnchor="end">{t('峰值', 'Peak')} · {watts(w.peakFwdPowerW)}</text>
      {!continuous && <>
        <path d={`M18 ${avgY}H402M390 66V${avgY}`} className="plot-average"/>
        <text x="382" y="91" textAnchor="end">−{format(peakToAvgDb)} dB</text>
      </>}
      <text x="28" y={continuous ? 118 : avgY-8}>{t('平均', 'Average')} · {format(w.avgFwdPowerW, 4)} W</text>
    </svg>
    <p>{t('示意图，脉宽和功率差不按比例绘制。', 'Schematic. Pulse width and power gap are not to scale.')}</p>
  </Panel>
}

function Spectrum({ result, bands }: Pick<ReportProps, 'result' | 'bands'>) {
  const { t } = useI18n()
  const { points, worst, conditions: { paPeakRatedW: rated } } = result
  const [index, setIndex] = useState<number>()
  const selected = index === undefined || index >= points.length ? points.indexOf(worst) : index
  const point = points[selected]
  const title = t('频域峰值功率', 'Peak power by frequency')
  const peak = t('前向峰值', 'Forward peak')
  const pa = t('含余量', 'With margin')
  const min = points[0].freqMHz
  const max = points[points.length - 1].freqMHz
  const top = Math.max(worst.recommendedPaPeakW, rated ?? 0)
  const x = (f: number) => min === max ? 239 : 76 + (f-min)/(max-min)*326
  const y = (w: number) => 190 - w/top*164
  const ticks = min === max ? [min] : [min, min + (max-min)/2, max]
  const paths = useMemo(() => bands.map(band => {
    const segment = points.filter(p => p.freqMHz >= band.minMHz && p.freqMHz <= band.maxMHz)
    const line = (key: 'peakFwdPowerW' | 'recommendedPaPeakW') =>
      segment.map(p => x(p.freqMHz).toFixed(2) + ',' + y(p[key]).toFixed(2)).join(' ')
    return { band, peakLine: line('peakFwdPowerW'), paLine: line('recommendedPaPeakW') }
  }), [bands, points, top, min, max])

  function inspect(event: React.PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const mouseX = (event.clientX - bounds.left) / bounds.width * 440
    const f = min + (max-min) * ((mouseX - 76) / 326)
    let lo = 0
    let hi = points.length-1
    while (lo < hi) {
      const mid = Math.floor((lo+hi)/2)
      if (points[mid].freqMHz < f) lo = mid + 1
      else hi = mid
    }
    setIndex(lo && f - points[lo-1].freqMHz < points[lo].freqMHz - f ? lo-1 : lo)
  }

  return <Panel title={title}>
    <div className="radar-legend">
      <span>{peak}</span><span>{pa}</span>
      {rated && <span>{t('功放额定', 'PA rating')} · {watts(rated)}</span>}
    </div>
    <svg className="radar-chart spectrum" viewBox="0 0 440 234" role="img" aria-label={title}
      onPointerDown={inspect} onPointerMove={inspect}>
      {[0, .25, .5, .75, 1].map(k => <g key={k}>
        <path className="plot-grid" d={'M76 ' + y(k*top) + 'H402'}/>
        <text x="68" y={y(k*top)+5} textAnchor="end">{format(k*top, 1)}</text>
      </g>)}
      <text x="68" y="13" textAnchor="end">W</text>
      {ticks.map(f => <g key={f}>
        <path className="plot-grid" d={'M' + x(f) + ' 26V190'}/>
        <text x={x(f)} y="211" textAnchor="middle">{format(f, 3)}</text>
      </g>)}
      <text x="239" y="231" textAnchor="middle">MHz</text>
      {paths.map(({ band, peakLine, paLine }) => <g key={band.minMHz}>
        <polyline className="plot-pa" points={paLine}/>
        <polyline className="plot-peak" points={peakLine}/>
      </g>)}
      {rated && <path className="plot-rated" d={'M76 ' + y(rated) + 'H402'}/>}
      <path d={'M' + x(point.freqMHz) + ' 26V190'} stroke="var(--muted)" strokeDasharray="3 3"/>
      <circle cx={x(point.freqMHz)} cy={y(point.recommendedPaPeakW)} r="4" fill="var(--sim-blue)"/>
      <circle cx={x(point.freqMHz)} cy={y(point.peakFwdPowerW)} r="3" fill="var(--green)"/>
    </svg>
    <div className="sim-note">{format(point.freqMHz, 6)} MHz · {peak} {watts(point.peakFwdPowerW)} · {pa} {watts(point.recommendedPaPeakW)}</div>
    {points.length > 1 && <input type="range" min={0} max={points.length-1} value={selected}
      aria-label={t('查看频点', 'Inspect frequency')} onChange={e => setIndex(Number(e.target.value))}/>}
  </Panel>
}

function DetailTable({ result }: { result: RadarPulseResult }) {
  const { t } = useI18n()
  const { conditions, points } = result
  const [page, setPage] = useState(0)
  const size = 50
  const begin = page * size
  const headers = [
    'MHz', t('前向峰值 W', 'Peak W'), 'dBm', t('含余量 W', 'PA W'), t('平均 W', 'Avg W'), 'Vpk · 50 Ω',
    'CW W', 'AF dB/m', 'dBi', t('天线峰值 W', 'Ant. peak W'), t('校核', 'Checks'),
  ]
  function verdict(p: RadarPulsePoint) {
    return [p.paExceeded && t('功放', 'PA'), p.antennaAvgExceeded && t('天线平均', 'Ant. avg'),
      p.antennaPeakExceeded && t('天线峰值', 'Ant. peak'), p.probeExceeded && t('探头', 'Probe'),
      p.isNearField && t('近场', 'Near field')].filter(Boolean).join(' · ')
  }
  return <>
    <div className="sim-table" key={page}>
      <table>
        <thead><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{points.slice(begin, begin+size).map(p => {
          const alert = verdict(p)
          return <tr key={p.freqMHz} className={alert ? 'sim-alert-row' : undefined}>
            <th scope="row">{format(p.freqMHz, 6)}</th>
            <td>{format(p.peakFwdPowerW, 3)}</td><td>{format(p.peakFwdPowerDbm)}</td>
            <td>{format(p.recommendedPaPeakW, 3)}</td><td>{format(p.avgFwdPowerW, 5)}</td>
            <td>{format(p.peakVoltage50OhmV)}</td><td>{format(p.cwCalPowerW!, 5)}</td>
            <td>{format(p.afDbPerM)}</td><td>{format(p.gainDbi)}</td><td>{format(p.peakAntPowerW, 3)}</td>
            <td>{alert || (conditions.fieldProbe && conditions.paPeakRatedW ? t('未超限', 'Within limits') : t('部分校核', 'Partial'))}</td>
          </tr>
        })}</tbody>
      </table>
    </div>
    {points.length > size && <div className="line">
      <button className="link" disabled={!page} onClick={() => setPage(page-1)}>{t('上一页', 'Previous')}</button>
      <small>{begin+1}–{Math.min(begin+size, points.length)} / {points.length}</small>
      <button className="link" disabled={begin+size >= points.length} onClick={() => setPage(page+1)}>{t('下一页', 'Next')}</button>
    </div>}
  </>
}
