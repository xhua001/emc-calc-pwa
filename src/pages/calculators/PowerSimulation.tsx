import { useMemo, useRef, useState } from 'react'
import { Copy, Download, FileUp, RotateCcw, Trash2 } from 'lucide-react'
import type { RecordResult } from '../../components/CalculatorShell'
import { Choices, ErrorHint, FormulaField, Panel, Warning, numberOf, useDisplay, useInput } from '../../components/FormulaField'
import { PowerDetails, PowerSimChart, type DetailRow } from '../../components/PowerSimChart'
import { CABLES, CABLE_WARNING } from '../../data/rfReference'
import { ANTENNA_REFERENCE_NOTE, ISO_11452_2_DEFAULT_KIT, ISO_SEVERITY_PRESETS, SCHWARZBECK_ANTENNAS } from '../../data/schwarzbeckAntennas'
import { tools } from '../../data/toolCatalog'
import { DEFAULT_MARGIN_DB, positive, nonNegative, type Modulation } from '../../engine'
import {
  exportSimulationCsv, interpolateCurve, parseAntennaTable, runPowerSimulation,
  type AntennaSegment, type InterpolationMode, type PowerSimulationConfig, type PowerSimulationResult,
  type SimulationModulation, type WorstPoint,
} from '../../engine/powerSimulation'
import { loadCustomAntennas, saveCustomAntennas, type CustomAntenna } from '../../utils/storage'

export interface SimulationStart { field: number; modulation: Modulation }

type Source = 'kit' | 'single' | 'custom'
const kit = ISO_11452_2_DEFAULT_KIT
const builtins = SCHWARZBECK_ANTENNAS
const defaultIds = kit.map(s => s.antenna.id)
const emptyDraft: CustomAntenna = { id: '', text: '', model: '', freqUnit: 'auto' }
const first = kit[0].minMHz
const last = kit[2].maxMHz

function useSource() {
  const [source, setSource] = useState<Source>('kit')
  const [models, setModels] = useState(defaultIds)
  const [single, setSingle] = useState(builtins[0].id)
  const cut1 = useInput(kit[0].maxMHz)
  const cut2 = useInput(kit[1].maxMHz)
  const [mode, setMode] = useState<InterpolationMode>('log')
  const [library, setLibrary] = useState(loadCustomAntennas)
  const [draft, setDraft] = useState(emptyDraft)
  const limit = useInput('')
  const sample = useInput('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState('')
  const request = useRef(0)
  const { text, valueKind, freqUnit } = draft
  const parsed = useMemo(() => parseAntennaTable(text, { valueKind, freqUnit }), [text, valueKind, freqUnit])
  const custom = useMemo(() => library.flatMap(a => {
    const { points } = parseAntennaTable(a.text, a)
    return points.length ? [{ id: a.id, model: a.model, points, maxPowerW: a.maxPowerW,
      minMHz: points[0].freqMHz, maxMHz: points[points.length - 1].freqMHz }] : []
  }), [library])
  const pool = [...builtins, ...custom]
  const selected = builtins.find(a => a.id === single)!
  const edges = [first, cut1.value, cut2.value, last]
  let segments: AntennaSegment[] = []
  let error = ''
  const invalidLimit = limit.optionalValue !== undefined && !positive(limit.value)
  if (source === 'kit') {
    if (!(first < cut1.value && cut1.value < cut2.value && cut2.value < last)) {
      error = '切换频点应在 20 与 8000 MHz 之间，并按从小到大排列。'
    } else {
      models.forEach((id, i) => {
        const antenna = pool.find(a => a.id === id)
        if (!antenna || antenna.minMHz > edges[i + 1] || antenna.maxMHz < edges[i]) {
          error ||= '第 ' + (i + 1) + ' 段未选择适用天线，请核对频段覆盖。'
        } else segments.push({ antenna, minMHz: edges[i], maxMHz: edges[i + 1] })
      })
    }
  } else if (source === 'single') {
    segments = [{ antenna: selected, minMHz: selected.minMHz, maxMHz: selected.maxMHz }]
  } else if (busy || parsed.error || invalidLimit) {
    error = busy ? '正在读取本地文件…' : invalidLimit ? '天线耐受功率应为正数或留空。'
      : text.trim() ? parsed.error! : '请选择文件或粘贴天线数据。'
  } else {
    let points = parsed.points
    if (sample.optionalValue !== undefined) {
      const extra = interpolateCurve(points, sample.value, mode)
      if (!extra) error = '插值频点必须在有效导入范围内，禁止外推。'
      else if (!points.some(p => p.freqMHz === sample.value)) points = [...points, extra]
    }
    segments = [{
      minMHz: parsed.points[0].freqMHz, maxMHz: parsed.points.at(-1)!.freqMHz,
      antenna: { model: draft.model.trim() || '自定义天线', points, maxPowerW: limit.optionalValue },
    }]
  }
  function restoreKit() {
    setModels(defaultIds)
    cut1.set(String(kit[0].maxMHz))
    cut2.set(String(kit[1].maxMHz))
    setMode('log')
  }
  function edit(changes: Partial<CustomAntenna>) {
    setDraft(prev => ({ ...prev, ...changes }))
    setNotice('')
  }
  function load(a: CustomAntenna) {
    request.current++
    setBusy(false)
    setDraft(a)
    limit.set(String(a.maxPowerW ?? ''))
    sample.set('')
    setDeleting('')
    setNotice(a.id ? '已加载 ' + a.model : '')
  }
  async function read(file: File) {
    const current = ++request.current
    setBusy(true)
    setNotice('')
    try {
      const body = await file.text()
      if (current !== request.current) return
      // Keep explicit choices made before the first upload, never inherit a prior table's units.
      setDraft(prev => ({ ...(prev.text.trim() ? emptyDraft : prev),
        id: '', model: file.name.replace(/\.[^.]+$/, ''), text: body }))
      setNotice('已读取 ' + file.name + '，请核对导入列与频率单位。')
      limit.set('')
      sample.set('')
    } catch {
      if (current === request.current) setNotice('文件读取失败，已保留原表格。请改用粘贴。')
    } finally {
      if (current === request.current) setBusy(false)
    }
  }
  function persist(next: CustomAntenna[]) {
    if (!saveCustomAntennas(next)) {
      setNotice('本机存储不可用或空间不足，天线库未更改。')
      return false
    }
    setLibrary(next)
    setDeleting('')
    return true
  }
  function save(asNew: boolean) {
    const model = draft.model.trim()
    const id = asNew ? 'custom-' + Date.now() : draft.id
    if (library.some(a => a.id !== id && a.model === model)) {
      setNotice('已有同名天线，请更名或加载原记录后更新。')
      return
    }
    const item = { ...draft, id, model, maxPowerW: limit.optionalValue }
    if (persist([item, ...library.filter(a => a.id !== id)])) {
      setDraft(item)
      setNotice('已保存到我的天线库。')
    }
  }
  function remove(id: string) {
    if (!persist(library.filter(a => a.id !== id))) return
    if (draft.id === id) setDraft({ ...draft, id: '' })
    setModels(models.map((m, i) => m === id ? defaultIds[i] : m))
    setNotice('已删除。套装中引用该天线的频段已恢复默认型号。')
  }
  const canSave = !busy && !parsed.error && !invalidLimit && !!draft.model.trim()
  const reference = segments.some(s => s.antenna.typicalNote)
  const controls = <Panel title="天线来源">
    <Choices<Source> label="天线来源" value={source} onChange={setSource} options={[
      ['kit', 'ISO 三段套装'], ['single', '单副 Schwarzbeck 天线'], ['custom', '导入自定义曲线 / 我的天线库'],
    ]}/>
    {source === 'kit' && <>
      <div className="sim-row"><h3>20 MHz – 8 GHz</h3>
        <button className="link" onClick={restoreKit}><RotateCcw size={15}/>一键加载默认三段</button></div>
      {models.map((id, i) => <label className="single" key={i}>第 {i + 1} 段 · {Number.isFinite(edges[i]) ? edges[i] : '—'} – {Number.isFinite(edges[i + 1]) ? edges[i + 1] : '—'} MHz
        <select value={id} onChange={e => setModels(models.map((m, j) => i === j ? e.target.value : m))}>
          {pool.map(a => <option key={a.id} value={a.id}>{a.id.startsWith('custom-') ? '我的 · ' : ''}{a.model} · {a.minMHz}–{a.maxMHz} MHz · {a.maxPowerW ? a.maxPowerW + ' W' : '耐受未知'}</option>)}
        </select>
      </label>)}
      <div className="grid">
        <FormulaField label="切换点 1" unit="MHz" {...cut1}/>
        <FormulaField label="切换点 2" unit="MHz" {...cut2}/>
      </div>
      <p>共用端点归下一段。曲线覆盖不足时截断，缺段不外推。保存的自定义天线也可用于拼接。</p>
    </>}
    {source === 'single' && <>
      <label className="single">Schwarzbeck 型号
        <select value={single} onChange={e => setSingle(e.target.value)}>
          {builtins.map(a => <option key={a.id} value={a.id}>{a.model}</option>)}
        </select>
      </label>
      <div className="sim-note"><strong>{selected.type}</strong>
        <p>{selected.minMHz}–{selected.maxMHz} MHz · 参考最大耐受 {selected.maxPowerW} W</p></div>
    </>}
    {reference && <Warning text={ANTENNA_REFERENCE_NOTE}/>}
    {segments.map(({ antenna }, i) => antenna.typicalNote &&
      <p key={i} className={antenna.typicalNote.includes('切勿') ? 'hint error' : ''}>
        {antenna.model} · {antenna.typicalNote.replace(ANTENNA_REFERENCE_NOTE, '')}</p>)}
    {source === 'custom' && <>
      <div className="sim-upload"><FileUp size={21}/><strong>选择 CSV / TXT / TSV</strong>
        <input aria-label="上传天线表格" type="file" accept=".csv,.txt,.tsv" onChange={e => {
          const file = e.target.files?.[0]
          if (file) void read(file)
          e.target.value = ''
        }}/></div>
      <div className="grid">
        <label className="single">导入列
          <select value={valueKind ?? 'auto'} onChange={e => edit({ valueKind: e.target.value === 'auto' ? undefined : e.target.value as CustomAntenna['valueKind'] })}>
            <option value="auto">跟随表头（默认 AF）</option><option value="af">AF (dB/m)</option><option value="gainDbi">增益 (dBi)</option>
          </select>
        </label>
        <label className="single">频率单位
          <select value={freqUnit ?? 'auto'} onChange={e => edit({ freqUnit: e.target.value as CustomAntenna['freqUnit'] })}>
            <option value="auto">自动</option><option>MHz</option><option>GHz</option>
          </select>
        </label>
      </div>
      <label className="single">粘贴 Excel / PDF 表格
        <textarea rows={5} spellCheck={false} disabled={busy} value={text} placeholder={'频率(MHz),AF_H,AF_V,VSWR,Loss(dB)\n20,18,19,1.5,0.3\n100,15,16,1.2,0.5'}
          onChange={e => edit({ text: e.target.value })}/>
      </label>
      <p>按频率、H、V、VSWR、Loss 排列，后 3 列可选。省略 V 时共用 H，无单位默认 MHz。换文件时恢复自动识别，粘贴新表前可点「新建」。仅在本机解析。</p>
      <div role="status" className="sim-note">
        {busy ? '正在读取…' : <>已解析 {parsed.points.length} 个频点
          {!!parsed.points.length && ' · ' + parsed.points[0].freqMHz + '–' + parsed.points.at(-1)!.freqMHz + ' MHz'}
          {!!parsed.warnings.length && <details open><summary>{parsed.warnings.length} 条导入警告</summary>
            <div className="sim-warnings">{parsed.warnings.map(w => <p key={w}>{w}</p>)}</div></details>}</>}
      </div>
      <div className="grid">
        <label className="single">天线名称<input placeholder="型号或序列号" value={draft.model} onChange={e => edit({ model: e.target.value })}/></label>
        <FormulaField label="耐受功率" unit="W" optional {...limit}/>
      </div>
      <div className="sim-buttons">
        <button disabled={!canSave} className="sim-primary" onClick={() => save(!draft.id)}>{draft.id ? '更新所选天线' : '保存到我的天线库'}</button>
        {draft.id && <button disabled={!canSave} onClick={() => save(true)}>另存为</button>}
        <button onClick={() => load(emptyDraft)}>新建</button>
      </div>
      {notice && <p role="status">{notice}</p>}
      <h3>我的天线库 · {library.length}</h3>
      {library.map(a => <div key={a.id} className="sim-library">
        <button className="link" onClick={() => load(a)}>{a.model} · 加载编辑</button>
        {deleting === a.id ? <>
          <button className="danger" onClick={() => remove(a.id)}>确认删除</button>
          <button onClick={() => setDeleting('')}>取消</button>
        </> : <button className="icon danger" aria-label={'删除 ' + a.model} onClick={() => setDeleting(a.id)}><Trash2 size={17}/></button>}
      </div>)}
      <FormulaField label="追加插值频点（仅本次仿真）" unit="MHz" optional {...sample}/>
    </>}
    {source !== 'single' && <Choices<InterpolationMode> label="曲线插值" value={mode} onChange={setMode}
      options={[[ 'log', '对数频率插值'], ['linear', '线性插值']]}/>}
    {error && <ErrorHint>{error}</ErrorHint>}
  </Panel>
  return { controls, segments, interpolation: mode, error }
}

type BandInputs = [string, string, string]
const defaultPa: BandInputs[] = [['20', '200', '500'], ['200', '1000', '250'], ['1000', '8000', '100']]
const defaultField: BandInputs[] = [['20', '1000', '100'], ['1000', '8000', '100']]
function useBands(title: string, defaults: BandInputs[], unit: string, max?: number) {
  const [enabled, setEnabled] = useState(false)
  const [rows, setRows] = useState(defaults)
  const bands = enabled ? rows.map(([from, to, value]) => ({
    minMHz: numberOf(from), maxMHz: numberOf(to), value: numberOf(value),
  })) : []
  const invalid = bands.some((b, i) => !positive(b.minMHz, b.maxMHz, b.value) ||
    b.minMHz > b.maxMHz || (i > 0 && b.minMHz < bands[i - 1].maxMHz))
  const control = <>
    <Switch label={title} active={enabled} set={setEnabled}/>
    {enabled && <>
      {rows.map((row, i) => <div className="sim-band" key={i}>
        {row.map((raw, j) => <FormulaField key={j} label={['起始', '截止', unit === 'W' ? '额定' : '场强'][j]}
          unit={j < 2 ? 'MHz' : unit} raw={raw} set={text => {
            const updated: BandInputs = [...row]
            updated[j] = text
            setRows(rows.map((r, k) => i === k ? updated : r))
          }}/>)}
        <button className="danger" aria-label={'移除第 ' + (i + 1) + ' 段'} disabled={rows.length === 1}
          onClick={() => setRows(rows.filter((_, k) => k !== i))}><Trash2 size={16}/></button>
      </div>)}
      <div className="sim-row">
        <button className="link" disabled={!!max && rows.length >= max}
          onClick={() => setRows([...rows, [rows.at(-1)![1], '', rows.at(-1)![2]]])}>＋ 添加频段</button>
        <button className="link" onClick={() => setRows(defaults)}>恢复预设</button>
      </div>
      <p>共用端点由后一段接管。{unit === 'W' ? '可配置 1–3 段，缺段不校核。' : '须覆盖每个仿真频点。'}</p>
      {invalid && <ErrorHint>请输入正数，频段需按频率递增排列且不可重叠。</ErrorHint>}
    </>}
  </>
  return { enabled, bands, invalid, control }
}

function Switch({ label, active, set }: { label: string; active: boolean; set: (v: boolean) => void }) {
  return <button className="toggle" role="switch" aria-checked={active} onClick={() => set(!active)}>
    {label}<span/>
  </button>
}

type ModChoice = Exclude<SimulationModulation, 'CUSTOM'> | 'PM' | 'PAPR' | 'AM' | 'FM' | 'FSK' | 'PSK'
const modulationLabels: Record<ModChoice, string> = {
  ISO_AUTO: 'ISO 自动分段', CW: 'CW', AM80: '80% AM', ISO_PM: 'GSM PM (577/4600 μs)',
  PM: '自定义雷达脉冲 PM', PAPR: '自定义 PAPR', AM: '自定义 AM', FM: 'FM', FSK: 'FSK', PSK: 'PSK',
}
function useModulation(initial?: Modulation) {
  const [mode, setMode] = useState<ModChoice>(initial?.type === 'AM' && initial.depthPercent === 80
    ? 'AM80' : initial?.type ?? 'ISO_AUTO')
  const pulse = initial?.type === 'PM' ? initial : undefined
  const [timing, setTiming] = useState<'period' | 'prf' | 'duty'>(pulse && 'dutyPercent' in pulse
    ? 'duty' : pulse && 'prfHz' in pulse ? 'prf' : 'period')
  const [basis, setBasis] = useState(pulse?.conservation ?? 'peak')
  const duty = useInput(pulse && 'dutyPercent' in pulse ? pulse.dutyPercent : 10)
  const width = useInput(pulse && 'widthS' in pulse ? pulse.widthS : 0.0001)
  const period = useInput(pulse && 'periodS' in pulse ? pulse.periodS : 0.001)
  const prf = useInput(pulse && 'prfHz' in pulse ? pulse.prfHz : 1000)
  const papr = useInput(initial?.type === 'PAPR' ? initial.paprDb : 8)
  const depth = useInput(initial?.type === 'AM' ? initial.depthPercent : 80)
  function config(): Pick<PowerSimulationConfig, 'modulation' | 'customModulation'> {
    switch (mode) {
      case 'ISO_AUTO': case 'ISO_PM': case 'CW': case 'AM80': return { modulation: mode }
      case 'AM': return { modulation: 'CUSTOM', customModulation: { type: mode, depthPercent: depth.value } }
      case 'PAPR': return { modulation: 'CUSTOM', customModulation: { type: mode, paprDb: papr.value } }
      case 'PM': {
        const params = timing === 'duty' ? { dutyPercent: duty.value }
          : timing === 'period' ? { widthS: width.value, periodS: period.value } : { widthS: width.value, prfHz: prf.value }
        return { modulation: 'CUSTOM', customModulation: { type: mode, conservation: basis, ...params } }
      }
      default: return { modulation: 'CUSTOM', customModulation: { type: mode } }
    }
  }
  const control = <>
    <label className="single" data-record={'调制 · ' + modulationLabels[mode]}>调制方式
      <select value={mode} onChange={e => setMode(e.target.value as ModChoice)}>
        {Object.entries(modulationLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </label>
    {mode === 'ISO_AUTO' && <p>≤ 800 MHz 采用 1 kHz、80% AM，&gt; 800 MHz 采用 GSM PM（577/4600 μs，峰值保持）。</p>}
    {mode === 'AM' && <FormulaField label="调制度" unit="%" {...depth}/>}
    {mode === 'PAPR' && <FormulaField label="峰均比" unit="dB" {...papr}/>}
    {mode === 'PM' && <>
      <Choices<typeof basis> label="校准基准" value={basis} onChange={setBasis} options={[[ 'peak','峰值保持'], ['average','平均保持']]}/>
      <Choices<typeof timing> label="脉冲输入" value={timing} onChange={setTiming}
        options={[[ 'period','脉宽 + 周期'], ['prf','脉宽 + PRF'], ['duty','占空比']]}/>
      {timing === 'duty' ? <FormulaField label="占空比" unit="%" {...duty}/> : <div className="grid">
        <FormulaField label="脉宽" unit="s" {...width}/>
        {timing === 'prf' ? <FormulaField label="PRF" unit="Hz" {...prf}/> : <FormulaField label="周期" unit="s" {...period}/>}
      </div>}
    </>}
  </>
  return { control, config: config(), label: modulationLabels[mode] }
}

const presets = [1, 3, 10]
function useConditions(initial?: SimulationStart) {
  const [distances, setDistances] = useState([1])
  const [custom, setCustom] = useState(false)
  const distance = useInput(5)
  const distancesM = custom ? [...distances, distance.value] : distances
  const ht = useInput(1)
  const hr = useInput(1)
  const [pol, setPol] = useState<'both' | 'H' | 'V'>('both')
  const [reflection, setReflection] = useState(false)
  const [rho, setRho] = useState(0.2)
  const field = useInput(initial?.field ?? 100)
  const fields = useBands('使用分频段场强表', defaultField, 'V/m')
  const mod = useModulation(initial?.modulation)
  const loss = useInput(1.5)
  const margin = useInput(DEFAULT_MARGIN_DB)
  const [useCable, setUseCable] = useState(false)
  const [cable, setCable] = useState('Sucoflex')
  const model = CABLES.find(a => a.name === cable)!
  const length = useInput(3)
  const [vswr, setVswr] = useState(true)
  const pa = useBands('现有功放能力包络', defaultPa, 'W', 3)
  const envelope = pa.bands.map(({ minMHz, maxMHz, value }) => ({ minMHz, maxMHz, ratedPowerW: value }))
  const config: PowerSimulationConfig = {
    distancesM, antennaHeightM: ht.value, dutHeightM: hr.value, rho: reflection ? rho : 0,
    polarizations: pol === 'both' ? ['H', 'V'] : [pol],
    targetFieldVPerM: fields.enabled ? undefined : field.value,
    targetFieldSegments: fields.bands.map(({ minMHz, maxMHz, value }) => ({ minMHz, maxMHz, targetFieldVPerM: value })),
    ...mod.config, extraLossDb: loss.value, marginDb: margin.value, includeVswr: vswr,
    cable: useCable ? { name: model.name, lengthM: length.value } : undefined, paEnvelope: envelope,
  }
  const invalidDistance = !distancesM.length || !positive(...distancesM) || new Set(distancesM).size !== distancesM.length
  const controls = <Panel title="ISO 11452-2 工况">
    {initial && <p className="sim-note">已从模块 2 带入场强和调制参数。几何布置与链路使用本页设置。</p>}
    <h3>测试距离 · 可多选</h3>
    <div className="choices" role="group" aria-label="测试距离">
      {presets.map(d => <button key={d} aria-pressed={distances.includes(d)} onClick={() =>
        setDistances(presets.filter(v => v === d ? !distances.includes(v) : distances.includes(v)))}>{d} m</button>)}
      <button aria-pressed={custom} onClick={() => setCustom(!custom)}>自定义</button>
    </div>
    {custom && <FormulaField label="自定义距离" unit="m" {...distance}/>}
    {invalidDistance && <ErrorHint>请至少选择一个距离，距离须为正数且不可重复。</ErrorHint>}
    <div className="grid">
      <FormulaField label="天线高度 hₜ" unit="m" {...ht}/>
      <FormulaField label="DUT 高度 hᵣ" unit="m" {...hr}/>
    </div>
    <Choices<typeof pol> label="极化" value={pol} onChange={setPol}
      options={[[ 'both','H/V 对比'], ['H','仅水平 (H)'], ['V','仅垂直 (V)']]}/>
    <p>V 通常覆盖全频段，H 通常从 200 MHz 起测，更低频段按 OEM 规范选择。</p>
    <Choices label="场地模型" value={reflection ? 'ground' : 'free'} onChange={v => setReflection(v === 'ground')}
      options={[[ 'free','ALSE 自由空间基准 (ρ=0)'], ['ground','地面反射双径修正']]}/>
    {reflection && <>
      <label className="single">有效反射系数 ρ · {rho.toFixed(2)}
        <input type="range" min="0" max="1" step="0.01" value={rho} onChange={e => setRho(Number(e.target.value))}/>
      </label>
      <Choices<number> label="反射系数" value={rho} onChange={setRho} options={[[0.2,'0.2 ALSE 残余'], [1,'1.0 金属地半暗室']]}/>
    </>}
    <h3 className="sim-divider">场强与调制</h3>
    {!fields.enabled && <>
      <Choices label="场强预设 V/m" value={field.raw} onChange={field.set}
        options={ISO_SEVERITY_PRESETS.map(n => [String(n), String(n)] as const)}/>
      <FormulaField label="目标场强" unit="V/m" {...field}/>
    </>}
    {fields.control}
    {mod.control}
    <h3 className="sim-divider">链路损耗与余量</h3>
    <div className="grid">
      <FormulaField label="附加插损" unit="dB" {...loss}/>
      <FormulaField label="功放线性余量" unit="dB" {...margin}/>
    </div>
    <Switch label="计入导入的 VSWR 失配损耗" active={vswr} set={setVswr}/>
    <Switch label="联动同轴电缆模型" active={useCable} set={setUseCable}/>
    {useCable && <>
      <div className="grid">
        <label className="single">同轴电缆型号<select value={cable} onChange={e => setCable(e.target.value)}>
          {CABLES.map(c => <option key={c.name} value={c.name}>{c.name} · ≤{c.maxGHz} GHz</option>)}
        </select></label>
        <FormulaField label="线长" unit="m" {...length}/>
      </div>
      <p>电缆模型替代导入的 Loss 列，附加插损仍计入。{CABLE_WARNING}。</p>
    </>}
    {pa.control}
  </Panel>
  let error = ''
  if (invalidDistance || fields.invalid || pa.invalid) error = '请检查距离与分段设置。'
  else if (!nonNegative(ht.value, hr.value, loss.value, margin.value)) error = '高度、损耗和线性余量须为非负数。'
  else if (!fields.enabled && !positive(field.value)) error = '目标场强须为正数。'
  else if (useCable && !positive(length.value)) error = '线长须为正数。'
  return { config, controls, error, envelope, modulation: mod.label, maxGHz: useCable ? model.maxGHz : undefined }
}

function useReport(result: PowerSimulationResult | null, config: PowerSimulationConfig, modulation: string) {
  const fmt = useDisplay()
  if (!result) return null
  const { summary: s, conditions: c, series } = result
  const worst = s.worst
  const samples = series[0].points
  const near = series.find(row => row.points[0].isNearField && row.distanceM === 1)
  const missingPa = samples.filter(p => p.paRatedW === null).length
  const missingAntenna = samples.filter(p => p.antennaMaxPowerW === null).length
  const count = (key: 'paExceeded' | 'antennaPowerExceeded') =>
    samples.reduce((n, _, i) => n + Number(series.some(r => r.points[i][key])), 0)
  const pointText = (p: WorstPoint) => p.freqMHz + ' MHz · ' + p.distanceM + ' m · ' + p.polarization
  const compare = (p: WorstPoint | null) => p ? fmt(p.recommendedPaW) + ' W · ' + p.freqMHz + ' MHz · ' + p.distanceM + ' m' : '未选择'
  function status(name: string, key: 'paExceeded' | 'antennaPowerExceeded', rows: number, missing: number) {
    const text = rows ? name + '超限 ' + count(key) + ' 个频点（' + rows + ' 行）' :
      missing === samples.length ? name + '未校核' : name + (missing ? '已校核部分满足' : '满足')
    return text + (missing && missing < samples.length ? ' · ' + missing + ' 个频点未校核' : '')
  }
  const pa = config.paEnvelope?.length ? status('功放', 'paExceeded', s.paExceededCount, missingPa) : '功放包络未开启'
  const deficit = s.paExceededCount ? '最大缺口 ' + fmt(s.maxPaDeficitDb) + ' dB / ' + fmt(s.maxPaDeficitW) + ' W' : ''
  const limitNote = result.warnings.find(w => w.startsWith(ANTENNA_REFERENCE_NOTE) && w.includes('切勿'))
    ?.replace(ANTENNA_REFERENCE_NOTE, '')
  const ant = limitNote && !s.antennaPowerExceededCount
    ? '天线仅按仿真假设校核，实物限制待核'
    : status('天线耐受', 'antennaPowerExceeded', s.antennaPowerExceededCount, missingAntenna)
  const risk = s.antennaPowerExceededCount ? '天线端 CW 或 PEP 超出参考限制，存在烧毁巴伦风险，请勿按此功率上电。' : ''
  const warnings = result.warnings.filter(w => !w.startsWith(ANTENNA_REFERENCE_NOTE))
    .map(w => near && w.startsWith('近场') ? '1 m 低频段（< ' + near.nearFieldUpperMHz.toFixed(1) + ' MHz）处于近场区，' + w.slice(3) : w)
  const field = config.targetFieldSegments?.length
    ? config.targetFieldSegments.map(b => b.minMHz + '–' + b.maxMHz + ' MHz ' + b.targetFieldVPerM + ' V/m').join('，')
    : samples[0].targetFieldVPerM + ' V/m'
  const conditions = field + ' · ' + c.distancesM.join(' / ') + ' m · ' + config.polarizations?.join('/') + ' · ' + modulation
  const summary = [
    conditions, '天线 ' + [...new Set(samples.map(p => p.antennaModel))].join(' / '),
    '天线高度 ' + c.antennaHeightM + ' m · DUT 高度 ' + c.dutHeightM + ' m · ρ=' + c.rho,
    '附加插损 ' + c.extraLossDb + ' dB · 线性余量 ' + c.marginDb + ' dB · ' + (c.includeVswr ? '计入' : '忽略') + '导入失配',
    config.cable && config.cable.name + ' · ' + config.cable.lengthM + ' m',
    '最大推荐功放 ' + fmt(worst.recommendedPaW) + ' W / ' + fmt(worst.recommendedPaDbm) + ' dBm',
    pointText(worst) + ' · ' + worst.antennaModel,
    '水平 H ' + compare(s.worstH), '垂直 V ' + compare(s.worstV), pa, deficit, ant, risk,
    ...result.warnings,
  ].filter(Boolean).join('\n')
  const cards = <div className="sim-kpis" data-record={summary}>
    <section className="panel sim-peak">
      <h3>最大推荐功放 · P1dB</h3>
      <strong>{fmt(worst.recommendedPaW)} W</strong>
      <span>{fmt(worst.recommendedPaDbm)} dBm</span>
      <p>{pointText(worst)}<br/>{worst.antennaModel}</p>
    </section>
    <section className="panel">
      <h3>极化最差频点</h3>
      <div><b>水平 H</b><p>{compare(s.worstH)}</p></div>
      <div><b>垂直 V</b><p>{compare(s.worstV)}</p></div>
    </section>
    <section className="panel sim-safety">
      <h3>功放与天线校核</h3>
      <div className={s.paExceededCount ? 'error' : missingPa ? 'sim-unknown' : 'sim-ok'}>{pa}
        {deficit && <div>{deficit}</div>}</div>
      <div className={s.antennaPowerExceededCount ? 'error' : limitNote ? 'warning' : missingAntenna ? 'sim-unknown' : 'sim-ok'}>{ant}
        {limitNote && <div>{limitNote}</div>}
        {risk && <div>{risk}</div>}</div>
    </section>
  </div>
  return { summary, cards, warnings, conditions }
}

function DetailPanel({ result, copy }: { result: PowerSimulationResult; copy: () => void }) {
  const [filter, setFilter] = useState<'all' | 'alerts' | 'key'>('all')
  const [page, setPage] = useState(0)
  const [failed, setFailed] = useState(false)
  const pageSize = 60
  const rows = useMemo(() => {
    const list: DetailRow[] = []
    const { series, spliceFreqsMHz, summary } = result
    const samples = series[0].points
    const keys = new Set([samples[0].freqMHz, samples.at(-1)!.freqMHz, ...spliceFreqsMHz,
      summary.worstH?.freqMHz, summary.worstV?.freqMHz])
    samples.forEach((p, i) => {
      if (i && (samples[i - 1].modulation !== p.modulation || samples[i - 1].paRatedW !== p.paRatedW ||
          samples[i - 1].targetFieldVPerM !== p.targetFieldVPerM)) keys.add(p.freqMHz)
      if (filter === 'key' && !keys.has(p.freqMHz)) return
      for (const s of series) {
        const point = s.points[i]
        if (filter === 'alerts' && !point.paExceeded && !point.antennaPowerExceeded) continue
        list.push({ series: s, point })
      }
    })
    return list
  }, [result, filter])
  const pages = Math.ceil(rows.length / pageSize)
  const current = Math.max(0, Math.min(page, pages - 1))
  function download() {
    const csv = exportSimulationCsv(result)
    if (!csv) return setFailed(true)
    try {
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'ISO11452-2-功放仿真.csv'
      document.body.appendChild(link)
      try { link.click(); setFailed(false) }
      finally { link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000) }
    } catch { setFailed(true) }
  }
  return <Panel title="仿真明细" aside={<small>{rows.length} 行</small>}>
    <Choices<typeof filter> label="明细筛选" value={filter} onChange={v => { setFilter(v); setPage(0) }}
      options={[[ 'all','全部频点'], ['alerts','仅超限告警'], ['key','关键频点']]}/>
    {filter === 'key' && <p>首末频点、换天线点、极化最差点及调制、场强或额定功率变化点。</p>}
    {rows.length ? <PowerDetails rows={rows.slice(current * pageSize, (current + 1) * pageSize)}/> :
      <p>没有超限记录。未校核的频点请查看全部明细。</p>}
    {pages > 1 && <div className="sim-row">
      <button className="link" disabled={!current} onClick={() => setPage(current - 1)}>上一页</button>
      <small>{current + 1} / {pages}</small>
      <button className="link" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>下一页</button>
    </div>}
    <div className="sim-buttons">
      <button className="sim-primary" onClick={download}><Download size={17}/>导出 CSV</button>
      <button onClick={copy}><Copy size={17}/>复制摘要</button>
    </div>
    <p>导出包含全部距离与极化，筛选只影响表格。复制摘要时会写入计算历史。</p>
    {failed && <p className="hint error" role="alert">无法导出明细，请检查浏览器下载权限。</p>}
  </Panel>
}

export function PowerSimulation({ record, initial }: { record: RecordResult; initial?: SimulationStart }) {
  const [seed] = useState(initial)
  const source = useSource()
  const conditions = useConditions(seed)
  const { config, envelope } = conditions
  const settings = useRef<HTMLDivElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const top = useRef<HTMLDivElement>(null)
  let error = source.error || conditions.error
  if (!error && conditions.maxGHz && source.segments.some(segment =>
    Math.min(segment.maxMHz, segment.antenna.points.reduce((max, p) => Math.max(max, p.freqMHz), 0)) > conditions.maxGHz! * 1000)) {
    error = '仿真频率超出当前电缆的 ' + conditions.maxGHz + ' GHz 上限。请更换电缆型号或关闭联动。'
  }
  const result = error ? null : runPowerSimulation({ ...config, segments: source.segments, interpolation: source.interpolation })
  const report = useReport(result, config, conditions.modulation)
  const invalid = error || (config.targetFieldSegments?.length ? '请检查分段场强是否覆盖全部频点，并核对调制与天线数据。'
    : '无法仿真。请检查天线覆盖、损耗与调制参数。AM 为 0–100%，脉宽不得超过周期，峰均比须非负。')
  return <div className="simulation stack" ref={top}>
    <div className="sim-row sim-nav">
      <small>{report?.conditions ?? 'ISO 11452-2 · ALSE'}</small>
      <button className="link" onClick={() => settings.current?.scrollIntoView()}>调整工况</button>
      <button className="link" disabled={!result} onClick={() => results.current?.scrollIntoView()}>查看曲线</button>
    </div>
    {report ? <>
      {report.cards}
      {report.warnings.map(w => <Warning key={w} text={w}/>)}
    </> : <ErrorHint>{invalid}</ErrorHint>}
    <div className="sim-layout">
      <div className="stack" ref={settings}>
        {source.controls}
        {conditions.controls}
        <div className="sim-row">
          <button className="link" onClick={() => top.current?.scrollIntoView()}>返回汇总 ↑</button>
          <button className="link" disabled={!result} onClick={() => results.current?.scrollIntoView()}>查看曲线与明细 →</button>
        </div>
      </div>
      <div className="stack" ref={results}>
        {result && report ? <>
          <PowerSimChart result={result} envelope={envelope}/>
          <DetailPanel result={result} copy={() => record(tools['power-simulation'].title,
            tools['power-simulation'].title + '\n' + report.summary, true)}/>
        </> : <ErrorHint>{invalid}</ErrorHint>}
      </div>
    </div>
  </div>
}
