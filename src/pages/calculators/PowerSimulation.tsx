import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy, Download, FileUp, RotateCcw, Trash2 } from 'lucide-react'
import { useFileExport, type RecordResult } from '../../components/CalculatorShell'
import { Choices, ErrorHint, FormulaField, Panel, Warning, numberOf, useDisplay, useInput } from '../../components/FormulaField'
import { PowerDetails, PowerSimChart, type DetailRow } from '../../components/PowerSimChart'
import { AntennaReferenceDiagram } from '../../components/AntennaReferenceDiagram'
import { EquipmentImportModal, antennaPreset, bandGroups, equipmentMessage, readDelimitedFile, type EquipmentAssembly } from '../../components/EquipmentImportModal'
import { FIELD_PROBES } from '../../data/fieldProbes'
import { useI18n } from '../../i18n'
import { buildLimsExportPayload, postSimResultToLims, subscribeLimsMessages } from '../../utils/limsBridge'
import { CABLES, CABLE_WARNING } from '../../data/rfReference'
import { ANTENNA_REFERENCE_NOTE, ISO_11452_2_DEFAULT_KIT, ISO_SEVERITY_PRESETS, ISO_11452_2_ANTENNAS, type SchwarzbeckAntennaPreset } from '../../data/schwarzbeckAntennas'
import { tools } from '../../data/toolCatalog'
import { DEFAULT_MARGIN_DB, positive, nonNegative, type Modulation } from '../../engine'
import {
  createCurveSampler, exportSimulationCsv, interpolateCurve, parseAntennaTable, runPowerSimulation,
  type AntennaSegment, type InterpolationMode, type PowerSimulationConfig, type PowerSimulationResult,
  type SimulationModulation, type SimulationProbe, type WorstPoint,
} from '../../engine/powerSimulation'
import { loadCustomAntennas, saveCustomAntennas, type CustomAntenna } from '../../utils/storage'

export interface SimulationStart { field: number; modulation: Modulation }

type Source = 'kit' | 'single' | 'custom'
const kit = ISO_11452_2_DEFAULT_KIT
const builtins = ISO_11452_2_ANTENNAS
const defaultIds = kit.map(s => s.antenna.id)
const emptyDraft: CustomAntenna = { id: '', text: '', model: '', freqUnit: 'auto' }
const last = kit[2].maxMHz
type Translate = ReturnType<typeof useI18n>['t']
type AntennaChoice = AntennaSegment['antenna'] & {
  id: string; minMHz: number; maxMHz: number; preset?: SchwarzbeckAntennaPreset
  imported?: EquipmentAssembly['antennas'][number]['item']
}
const referenceEn = 'Built-in H/V curves share typical gain. Verify the band and power rating against the serial-number calibration and manufacturer limits.'
const notesEn: Record<string, string> = {
  'vhbc-9133': 'Primarily vertical at low frequencies. Check the near field at 1 m.',
  'bba-9106': 'Gain depends on the balun and element combination.',
  'vulp-9118e': 'Compare both polarizations from 200 MHz.',
  'vulb-9168': '300 W is a simulation assumption. The VULB 9168 manufacturer rating is 10 W. Do not energize at the simulated power.',
  'stlp-9129': 'Verify continuous power at each frequency before high-field use.',
  'bbha-9120e': 'Rated to 6 GHz. Gain from 6 to 8 GHz is an estimate. Verify power limits by frequency.',
  'bbha-9120d': 'Includes reference data above 8 GHz.',
  'bbha-9120j': 'Check the phase center and measured field calibration at 1 m.',
  'tdk-efg-02': 'Near-field transmission line. Equivalent gain is illustrative. Calibrate at the DUT using manufacturer data. Never set drive power from far-field estimates.',
  'tdk-hpba-2510': '200 V/m broadband application. Typical VSWR 2.5:1, maximum 5.8:1.',
  'bbae-9179-9134-4': '148 × 57 × 36 cm, optimized for 1 m.',
  'bbae-6130-9134-4': 'Verify the 6130 elements and VHBD 9134-4 balun combination.',
  'stlp-9128-esp': 'Typical gain 5–11 dBi. Quoted at 1000 W, up to 2000 W continuous with 7/16 DIN.',
}

function importedChoice({ item, slot }: EquipmentAssembly['antennas'][number], mode: InterpolationMode, batch: number): AntennaChoice {
  const preset = antennaPreset(item)
  const minMHz = Math.max(item.minMHz ?? 0, item.points[0].freqMHz)
  const maxMHz = Math.min(item.maxMHz ?? Infinity, item.points.at(-1)!.freqMHz)
  // The segment supplies the model. A LIMS record may only have a spec and asset code.
  const curve = item.points.map(p => ({ ...p, antennaModel: p.antennaModel || undefined }))
  const sample = createCurveSampler(curve, mode)
  const first = sample?.(minMHz), last = sample?.(maxMHz)
  const points = first && last ? [first, ...curve.filter(p => p.freqMHz > minMHz && p.freqMHz < maxMHz),
    ...(minMHz === maxMHz ? [] : [last])] : []
  return { id: 'import-' + batch + '-' + slot, preset, imported: item, minMHz, maxMHz, points,
    model: item.model || preset?.model || item.name || item.assetCode || 'AF',
    typicalNote: item.curveSource === 'preset' ? preset?.typicalNote : undefined, maxPowerW: item.maxPowerW ?? undefined }
}

function tableWarning(warning: string, t: Translate) {
  const row = warning.match(/^第\s*(\d+)\s*行(.*)$/)
  const reason = row?.[2] ?? warning
  const messages: Record<string, string> = {
    '频率单位仅支持 MHz 或 GHz，已跳过': 'Unsupported unit. Use MHz or GHz. Row skipped.',
    '频率或列数无效，已跳过': 'Invalid frequency or column count. Row skipped.',
    '天线数据格式无效，已跳过': 'Invalid antenna data. Row skipped.',
    '驻波比或损耗无效，已跳过': 'Invalid VSWR or loss. Row skipped.',
    '频率重复，已使用最后一条有效数据': 'Duplicate frequency. Last valid value used.',
  }
  return messages[reason] ? t(warning, (row ? 'Row ' + row[1] + ' · ' : '') + messages[reason]) : warning
}

function useSource() {
  const { t } = useI18n()
  const importId = useRef(0)
  const [imports, setImports] = useState<AntennaChoice[]>([])
  const start = useInput(kit[0].minMHz)
  const override = useInput('')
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
  const [notice, setNotice] = useState<readonly [string, string] | null>(null)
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
  const options: AntennaChoice[] = builtins.map(preset => ({ ...preset, preset,
    model: preset.model.replace('锥形振子', t('锥形振子', 'biconical elements')) }))
  const pool = [...options, ...imports, ...custom]
  const find = (id: string): AntennaChoice => pool.find(a => a.id === id)!
  const selected = find(single)
  const active = source === 'kit' ? models.map(find) : source === 'single' ? [selected] : []
  const first = start.value
  const edges = [first, cut1.value, cut2.value, last]
  function fitFirst(a: AntennaChoice) {
    start.set(String(a.minMHz))
    const end = a.minMHz >= kit[0].maxMHz ? a.maxMHz : Math.min(a.maxMHz, kit[0].maxMHz)
    cut1.set(String(end))
  }
  function apply({ antennas, single: one }: EquipmentAssembly) {
    if (!antennas.length) return
    const batch = ++importId.current
    const next = antennas.map(a => importedChoice(a, mode, batch))
    // A new single-antenna import must not change a kit that uses the same slot.
    const retained = one ? models : [single, ...models.filter((_, i) => !antennas.some(a => a.slot === i))]
    setImports([...imports.filter(a => retained.includes(a.id)), ...next])
    if (one) {
      override.set('')
      setSingle(next[0].id)
      setSource('single')
    } else {
      const ids = [...models]
      antennas.forEach(({ slot }, i) => {
        ids[slot] = next[i].id
        if (!slot) fitFirst(next[i])
      })
      setModels(ids)
      setSource('kit')
    }
  }
  let segments: AntennaSegment[] = []
  let error = ''
  const invalidLimit = limit.optionalValue !== undefined && !positive(limit.value)
  if (source === 'kit') {
    if (!positive(...edges) || !(first < cut1.value && cut1.value < cut2.value && cut2.value < last)) {
      error = t('起点及切换点须为递增正数，且小于 8000 MHz。', 'Start and crossover frequencies must increase from above zero to below 8000 MHz.')
    } else if (first < active[0].minMHz || cut1.value > active[0].maxMHz) {
      error = t('第一段起止频率须在所选天线频段内。', 'Keep both band 1 endpoints inside the selected antenna range.')
    } else {
      active.forEach((antenna, i) => {
        if (antenna.minMHz > edges[i + 1] || antenna.maxMHz < edges[i]) {
          error ||= t('请核对天线覆盖范围，段 ', 'Check antenna coverage for band ') + (i + 1)
        } else segments.push({ antenna, minMHz: edges[i], maxMHz: edges[i + 1] })
      })
    }
  } else if (source === 'single') {
    if (override.optionalValue !== undefined && !positive(override.value))
      error = t('天线耐受功率须为正数或留空。', 'Enter a positive power limit or leave it blank.')
    segments = [{ antenna: { ...selected, maxPowerW: override.optionalValue ?? selected.maxPowerW },
      minMHz: selected.minMHz, maxMHz: selected.maxMHz }]
  } else if (busy || parsed.error || invalidLimit) {
    error = busy ? t('正在读取本地文件…', 'Reading local file…') : invalidLimit
      ? t('天线耐受功率应为正数或留空。', 'Enter a positive power limit or leave it blank.')
      : text.trim() ? t(parsed.error!, 'No valid antenna data found.') : t('请选择文件或粘贴天线数据。', 'Select a file or paste antenna data.')
  } else {
    let points = parsed.points
    if (sample.optionalValue !== undefined) {
      const extra = interpolateCurve(points, sample.value, mode)
      if (!extra) error = t('插值频点必须在有效导入范围内，禁止外推。', 'The sample must be within the curve. Extrapolation is disabled.')
      else if (!points.some(p => p.freqMHz === sample.value)) points = [...points, extra]
    }
    segments = [{
      minMHz: parsed.points[0].freqMHz, maxMHz: parsed.points.at(-1)!.freqMHz,
      antenna: { model: draft.model.trim() || t('自定义天线', 'Custom antenna'), points, maxPowerW: limit.optionalValue },
    }]
  }
  function restoreKit() {
    setModels(defaultIds)
    start.set(String(kit[0].minMHz))
    cut1.set(String(kit[0].maxMHz))
    cut2.set(String(kit[1].maxMHz))
    setMode('log')
  }
  function edit(changes: Partial<CustomAntenna>) {
    setDraft(prev => ({ ...prev, ...changes }))
    setNotice(null)
  }
  function load(a: CustomAntenna) {
    request.current++
    setBusy(false)
    setDraft(a)
    limit.set(String(a.maxPowerW ?? ''))
    sample.set('')
    setDeleting('')
    setNotice(a.id ? ['已加载 ' + a.model, 'Loaded ' + a.model] : null)
  }
  async function read(file: File) {
    const current = ++request.current
    setBusy(true)
    setNotice(null)
    try {
      const body = await readDelimitedFile(file)
      if (current !== request.current) return
      // Keep explicit choices made before the first upload, never inherit a prior table's units.
      setDraft(prev => ({ ...(prev.text.trim() ? emptyDraft : prev),
        id: '', model: file.name.replace(/\.[^.]+$/, ''), text: body }))
      setNotice(['已读取 ' + file.name + '，请核对导入列与频率单位。', 'Read ' + file.name + '. Verify columns and units.'])
      limit.set('')
      sample.set('')
    } catch {
      if (current === request.current) setNotice(['文件读取失败，已保留原表格。请改用粘贴。', 'File read failed. Previous table retained. Try pasting.'])
    } finally {
      if (current === request.current) setBusy(false)
    }
  }
  function persist(next: CustomAntenna[]) {
    if (!saveCustomAntennas(next)) {
      setNotice(['本机存储不可用或空间不足，天线库未更改。', 'Local storage unavailable or full. Library unchanged.'])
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
      setNotice(['已有同名天线，请更名或加载原记录后更新。', 'Name in use. Rename or load the original to update.'])
      return
    }
    const item = { ...draft, id, model, maxPowerW: limit.optionalValue }
    if (persist([item, ...library.filter(a => a.id !== id)])) {
      setDraft(item)
      setNotice(['已保存到我的天线库。', 'Saved to your antenna library.'])
    }
  }
  function remove(id: string) {
    if (!persist(library.filter(a => a.id !== id))) return
    if (draft.id === id) setDraft({ ...draft, id: '' })
    if (models[0] === id) fitFirst(find(defaultIds[0]))
    setModels(models.map((m, i) => m === id ? defaultIds[i] : m))
    setNotice(['已删除。套装中引用该天线的频段已恢复默认型号。', 'Removed. Affected bands now use the default antennas.'])
  }
  const canSave = !busy && !parsed.error && !invalidLimit && !!draft.model.trim()
  const bandLabel = (i: number) => t('段 ', 'Band ') + (i + 1)
  const display = (a: AntennaChoice) => [a.imported?.assetCode, a.imported?.brand || a.preset?.brand, a.model,
    a.minMHz + '–' + a.maxMHz + ' MHz', a.maxPowerW ? a.maxPowerW + ' W' : t('耐受未知', 'Unrated')].filter(Boolean).join(' · ')
  const option = (a: AntennaChoice) => <option key={a.id} value={a.id}>{display(a)}</option>
  const menu = (slot?: number) => <>
    {bandGroups.map((group, i) => (slot === undefined || i === slot) &&
      <optgroup key={group} label={bandLabel(i)}>{options.filter(a => a.preset?.bandGroup === group).map(option)}</optgroup>)}
    {!!imports.length && <optgroup label={t('设备清单', 'Imported')}>{imports.map(option)}</optgroup>}
    {slot !== undefined && !!custom.length && <optgroup label={t('我的天线库', 'My library')}>{custom.map(option)}</optgroup>}
  </>
  const notes = active.flatMap(a => a.preset && a.typicalNote ? [
    { text: a.model + ' · ' + t(a.typicalNote.replace(ANTENNA_REFERENCE_NOTE, ''), notesEn[a.preset.id] ?? referenceEn),
      caution: a.preset.id === 'vulb-9168' || a.preset.geometryType === 'efg' },
  ] : [])
  const reference = t(ANTENNA_REFERENCE_NOTE, referenceEn)
  const controls = <Panel title={t('天线来源', 'Antenna source')}>
    <Choices<Source> label={t('天线来源', 'Antenna source')} value={source} onChange={setSource} options={[
      ['kit', t('ISO 三段套装', 'ISO three-band kit')], ['single', t('单副天线', 'Single antenna')],
      ['custom', t('导入自定义曲线 / 我的天线库', 'Custom curve / My library')],
    ]}/>
    {source === 'kit' && <>
      <div className="sim-row"><h3>{Number.isFinite(first) ? first : '—'} MHz – 8 GHz</h3>
        <button className="link" onClick={restoreKit}><RotateCcw size={15}/>{t('恢复默认三段', 'Reset kit')}</button></div>
      {models.map((id, i) => <label className="single" key={i}>{bandLabel(i)} · {Number.isFinite(edges[i]) ? edges[i] : '—'} – {Number.isFinite(edges[i + 1]) ? edges[i + 1] : '—'} MHz
        <select value={id} title={display(active[i])} onChange={e => {
          const next = e.target.value
          setModels(models.map((m, j) => i === j ? next : m))
          if (!i) fitFirst(find(next))
        }}>{menu(i)}</select>
      </label>)}
      <div className="grid thirds">
        <FormulaField label={t('起始', 'Start')} unit="MHz" {...start}/>
        <FormulaField label={t('切换点 1', 'Cut 1')} unit="MHz" {...cut1}/>
        <FormulaField label={t('切换点 2', 'Cut 2')} unit="MHz" {...cut2}/>
      </div>
      <p>{t('共用端点归下一段。曲线覆盖不足时截断，缺段不外推。保存的自定义天线也可用于拼接。',
        'Shared endpoints use the next band. Coverage is clipped without extrapolation. Saved curves can also be used.')}</p>
    </>}
    {source === 'single' && <>
      <label className="single">{t('品牌与型号', 'Brand and model')}
        <select value={single} onChange={e => { setSingle(e.target.value); override.set('') }}>{menu()}</select>
      </label>
      <div className="sim-note">{display(selected)}</div>
      <FormulaField label={t('覆盖耐受功率', 'Power limit override')} unit="W" optional {...override}/>
    </>}
    {!!notes.length && <Warning text={reference}/>}
    {notes.map(({ text, caution }, i) => <p key={i} className={caution ? 'hint error' : ''}>{text}</p>)}
    {source === 'custom' && <>
      <div className="sim-upload"><FileUp size={21}/><strong>{t('选择 CSV / TXT / TSV', 'Select CSV / TXT / TSV')}</strong>
        <input aria-label={t('上传天线表格', 'Upload antenna data')} type="file" accept=".csv,.txt,.tsv" onChange={e => {
          const file = e.target.files?.[0]
          if (file) void read(file)
          e.target.value = ''
        }}/></div>
      <div className="grid">
        <label className="single">{t('导入列', 'Value column')}
          <select value={valueKind ?? 'auto'} onChange={e => edit({ valueKind: e.target.value === 'auto' ? undefined : e.target.value as CustomAntenna['valueKind'] })}>
            <option value="auto">{t('跟随表头（默认 AF）', 'Auto (defaults to AF)')}</option><option value="af">AF (dB/m)</option><option value="gainDbi">{t('增益 (dBi)', 'Gain (dBi)')}</option>
          </select>
        </label>
        <label className="single">{t('频率单位', 'Frequency unit')}
          <select value={freqUnit ?? 'auto'} onChange={e => edit({ freqUnit: e.target.value as CustomAntenna['freqUnit'] })}>
            <option value="auto">{t('自动', 'Auto')}</option><option>MHz</option><option>GHz</option>
          </select>
        </label>
      </div>
      <label className="single">{t('粘贴 Excel / PDF 表格', 'Paste Excel / PDF table')}
        <textarea rows={5} spellCheck={false} disabled={busy} value={text} placeholder={t('频率', 'Frequency') + '(MHz),AF_H,AF_V,VSWR,Loss(dB)\n20,18,19,1.5,0.3\n100,15,16,1.2,0.5'}
          onChange={e => edit({ text: e.target.value })}/>
      </label>
      <p>{t('按频率、H、V、VSWR、Loss 排列，后 3 列可选。省略 V 时共用 H，无单位默认 MHz。换文件时恢复自动识别，粘贴新表前可点「新建」。仅在本机解析。', 'Columns in order are frequency, H, V, VSWR, Loss. The last three are optional. V defaults to H, frequency to MHz. A new file resets detection. Use New before pasting another table. Parsed locally.')}</p>
      <div role="status" className="sim-note">
        {busy ? t('正在读取…', 'Reading…') : <>{t('已解析频点', 'Parsed points')} · {parsed.points.length}
          {!!parsed.points.length && ' · ' + parsed.points[0].freqMHz + '–' + parsed.points.at(-1)!.freqMHz + ' MHz'}
          {!!parsed.warnings.length && <details open><summary>{parsed.warnings.length} {t('条导入警告', 'warnings')}</summary>
            <div className="sim-warnings">{parsed.warnings.map(w => <p key={w}>{tableWarning(w, t)}</p>)}</div></details>}</>}
      </div>
      <div className="grid">
        <label className="single">{t('天线名称', 'Antenna name')}<input placeholder={t('型号或序列号', 'Model or serial number')} value={draft.model} onChange={e => edit({ model: e.target.value })}/></label>
        <FormulaField label={t('耐受功率', 'Power limit')} unit="W" optional {...limit}/>
      </div>
      <div className="sim-buttons">
        <button disabled={!canSave} className="sim-primary" onClick={() => save(!draft.id)}>{draft.id ? t('更新所选天线', 'Update antenna') : t('保存到我的天线库', 'Save to my library')}</button>
        {draft.id && <button disabled={!canSave} onClick={() => save(true)}>{t('另存为', 'Save as')}</button>}
        <button onClick={() => load(emptyDraft)}>{t('新建', 'New')}</button>
      </div>
      {notice && <p role="status">{t(...notice)}</p>}
      <h3>{t('我的天线库', 'My library')} · {library.length}</h3>
      {library.map(a => <div key={a.id} className="sim-library">
        <button className="link" onClick={() => load(a)}>{a.model} · {t('加载编辑', 'Edit')}</button>
        {deleting === a.id ? <>
          <button className="danger" onClick={() => remove(a.id)}>{t('确认删除', 'Delete now')}</button>
          <button onClick={() => setDeleting('')}>{t('取消', 'Cancel')}</button>
        </> : <button className="icon danger" aria-label={t('删除 ', 'Delete ') + a.model} onClick={() => setDeleting(a.id)}><Trash2 size={17}/></button>}
      </div>)}
      <FormulaField label={t('追加插值频点（仅本次仿真）', 'Extra sample (this run)')} unit="MHz" optional {...sample}/>
    </>}
    {source !== 'single' && <Choices<InterpolationMode> label={t('曲线插值', 'Interpolation')} value={mode} onChange={setMode}
      options={[[ 'log', t('对数频率插值', 'Log frequency')], ['linear', t('线性插值', 'Linear')]]}/>}
    {error && <ErrorHint>{error}</ErrorHint>}
  </Panel>
  return { controls, segments, interpolation: mode, error, active, apply,
    notes: notes.length ? [reference, ...notes.map(n => n.text)] : [], caution: notes.find(n => n.caution)?.text }
}

type BandInputs = [string, string, string]
const defaultPa: BandInputs[] = [['20', '200', '500'], ['200', '1000', '250'], ['1000', '8000', '100']]
const defaultField: BandInputs[] = [['20', '1000', '100'], ['1000', '8000', '100']]
function useBands(title: string, defaults: BandInputs[], unit: string, max?: number) {
  const { t } = useI18n()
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
        {row.map((raw, j) => <FormulaField key={j} label={[t('起始', 'Start'), t('截止', 'End'), unit === 'W' ? t('额定', 'Rating') : t('场强', 'Field')][j]}
          unit={j < 2 ? 'MHz' : unit} raw={raw} set={text => {
            const updated: BandInputs = [...row]
            updated[j] = text
            setRows(rows.map((r, k) => i === k ? updated : r))
          }}/>)}
        <button className="danger" aria-label={t('移除段 ', 'Remove band ') + (i + 1)} disabled={rows.length === 1}
          onClick={() => setRows(rows.filter((_, k) => k !== i))}><Trash2 size={16}/></button>
      </div>)}
      <div className="sim-row">
        <button className="link" disabled={!!max && rows.length >= max}
          onClick={() => setRows([...rows, [rows.at(-1)![1], '', rows.at(-1)![2]]])}>{t('＋ 添加频段', '+ Add band')}</button>
        <button className="link" onClick={() => setRows(defaults)}>{t('恢复预设', 'Reset bands')}</button>
      </div>
      <p>{t('共用端点由后一段接管。', 'Shared endpoints use the next band. ')}{unit === 'W' ? t('可配置 1–3 段，缺段不校核。', 'Use 1–3 bands. Gaps are unchecked.') : t('须覆盖每个仿真频点。', 'Cover every sample.')}</p>
      {invalid && <ErrorHint>{t('请输入正数，频段需按频率递增排列且不可重叠。', 'Use positive values and ascending, non-overlapping bands.')}</ErrorHint>}
    </>}
  </>
  return { enabled, bands, invalid, control, setEnabled, setRows }
}

function Switch({ label, active, set }: { label: string; active: boolean; set: (v: boolean) => void }) {
  return <button className="toggle" role="switch" aria-checked={active} onClick={() => set(!active)}>
    {label}<span/>
  </button>
}

type ModChoice = Exclude<SimulationModulation, 'CUSTOM'> | 'PM' | 'PAPR' | 'AM' | 'FM' | 'FSK' | 'PSK'
function useModulation(initial?: Modulation) {
  const { t } = useI18n()
  const modulationLabels: Record<ModChoice, string> = {
    ISO_AUTO: t('ISO 自动分段', 'ISO automatic'), CW: 'CW', AM80: '80% AM', ISO_PM: 'GSM PM (577/4600 μs)',
    PM: t('自定义雷达脉冲 PM', 'Custom radar pulse PM'), PAPR: t('自定义 PAPR', 'Custom PAPR'), AM: t('自定义 AM', 'Custom AM'), FM: 'FM', FSK: 'FSK', PSK: 'PSK',
  }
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
    <label className="single" data-record={t('调制 · ', 'Modulation · ') + modulationLabels[mode]}>{t('调制方式', 'Modulation')}
      <select value={mode} onChange={e => setMode(e.target.value as ModChoice)}>
        {Object.entries(modulationLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </label>
    {mode === 'ISO_AUTO' && <p>{t('≤ 800 MHz 采用 1 kHz、80% AM，> 800 MHz 采用 GSM PM（577/4600 μs，峰值保持）。', '1 kHz 80% AM through 800 MHz. Above 800 MHz use peak-held GSM PM (577/4600 μs).')}</p>}
    {mode === 'AM' && <FormulaField label={t('调制度', 'AM depth')} unit="%" {...depth}/>}
    {mode === 'PAPR' && <FormulaField label={t('峰均比', 'PAPR')} unit="dB" {...papr}/>}
    {mode === 'PM' && <>
      <Choices<typeof basis> label={t('校准基准', 'Calibration')} value={basis} onChange={setBasis} options={[[ 'peak',t('峰值保持', 'Hold peak')], ['average',t('平均保持', 'Hold average')]]}/>
      <Choices<typeof timing> label={t('脉冲输入', 'Pulse input')} value={timing} onChange={setTiming}
        options={[[ 'period',t('脉宽 + 周期', 'Width + period')], ['prf',t('脉宽 + PRF', 'Width + PRF')], ['duty',t('占空比', 'Duty cycle')]]}/>
      {timing === 'duty' ? <FormulaField label={t('占空比', 'Duty cycle')} unit="%" {...duty}/> : <div className="grid">
        <FormulaField label={t('脉宽', 'Width')} unit="s" {...width}/>
        {timing === 'prf' ? <FormulaField label="PRF" unit="Hz" {...prf}/> : <FormulaField label={t('周期', 'Period')} unit="s" {...period}/>}
      </div>}
    </>}
  </>
  return { control, config: config(), label: modulationLabels[mode] }
}

function useProbe() {
  const { t } = useI18n()
  const [enabled, setEnabled] = useState(true)
  const [id, setId] = useState(FIELD_PROBES[0].id)
  const [model, setModel] = useState('')
  const [asset, setAsset] = useState<EquipmentAssembly['probe']>()
  const minMHz = useInput(20), maxMHz = useInput(10000)
  const minVPerM = useInput(0.5), maxVPerM = useInput(750)
  const preset = FIELD_PROBES.find(p => p.id === id)
  const fieldProbe: SimulationProbe | undefined = !enabled ? undefined : preset ?? {
    model: model.trim() || t('自定义探头', 'Custom probe'), minMHz: minMHz.value, maxMHz: maxMHz.value,
    minVPerM: minVPerM.value, maxVPerM: maxVPerM.value,
  }
  const invalid = fieldProbe && (!positive(fieldProbe.minMHz, fieldProbe.maxMHz, fieldProbe.maxVPerM) ||
    !nonNegative(fieldProbe.minVPerM) || fieldProbe.minMHz >= fieldProbe.maxMHz || fieldProbe.minVPerM >= fieldProbe.maxVPerM)
  const error = invalid ? t('请按升序输入有效频段和量程，频率须为正，场强不可为负。',
    'Enter increasing limits. Frequency must be positive and field non-negative.') : ''
  function apply(item: EquipmentAssembly['probe']) {
    if (!item) return
    const match = FIELD_PROBES.find(p => p.id === item.presetId && p.minMHz === item.minMHz &&
      p.maxMHz === item.maxMHz && p.minVPerM === item.minVPerM && p.maxVPerM === item.maxVPerM)
    setEnabled(true)
    setId(match?.id ?? 'custom')
    setAsset(item)
    setModel(item.model || item.name)
    minMHz.set(String(item.minMHz ?? ''))
    maxMHz.set(String(item.maxMHz ?? ''))
    minVPerM.set(String(item.minVPerM ?? ''))
    maxVPerM.set(String(item.maxVPerM ?? ''))
  }
  const controls = <Panel title={t('场强探头校核（可选）', 'Field probe check (optional)')}>
    <Switch label={t('启用探头校核', 'Check field probe')} active={enabled} set={setEnabled}/>
    {fieldProbe && <>
      <label className="single">{t('探头型号', 'Probe model')}
        <select value={id} onChange={e => { setId(e.target.value); setAsset(undefined) }}>
          {FIELD_PROBES.map(p => <option key={p.id} value={p.id}>{p.brand} {p.model}</option>)}
          <option value="custom">{t('自定义探头', 'Custom probe')}</option>
        </select>
      </label>
      {preset ? <p>{t(preset.accuracyNoteZh, preset.accuracyNoteEn)}</p> : <>
        <label className="single">{t('名称', 'Name')}<input value={model} onChange={e => {
          setModel(e.target.value); setAsset(undefined)
        }}/></label>
        <div className="grid">
          <FormulaField label={t('频率下限', 'Min frequency')} unit="MHz" {...minMHz}/>
          <FormulaField label={t('频率上限', 'Max frequency')} unit="MHz" {...maxMHz}/>
          <FormulaField label={t('量程下限', 'Min field')} unit="V/m" {...minVPerM}/>
          <FormulaField label={t('量程上限', 'Max field')} unit="V/m" {...maxVPerM}/>
        </div>
      </>}
      {error ? <ErrorHint>{error}</ErrorHint> : <div className="sim-note">
        {fieldProbe.minMHz}–{fieldProbe.maxMHz} MHz · {fieldProbe.minVPerM}–{fieldProbe.maxVPerM} V/m
      </div>}
    </>}
  </Panel>
  return { apply, fieldProbe, controls, error, asset: enabled ? asset : undefined }
}

function ReferencePanel({ source, config }: { source: ReturnType<typeof useSource>; config: PowerSimulationConfig }) {
  const { t } = useI18n()
  const [tab, setTab] = useState(0)
  const [distance, setDistance] = useState<number>()
  const distances = [...new Set(config.distancesM?.filter(v => positive(v)))]
  const d = distance && distances.includes(distance) ? distance : distances.at(-1)
  const index = source.active.length > 1 ? tab : 0
  const antenna = source.active[index]
  const preset = antenna?.preset
  const pol = config.polarizations
  if (!source.active.length) return null
  return <Panel title={t('天线参考点与布置', 'Antenna reference and setup')}>
    {source.active.length > 1 && <Choices label={t('示意图频段', 'Diagram band')} value={index} onChange={setTab}
      options={source.active.map((_, i) => [i, t('段 ', 'Band ') + (i + 1)] as const)}/>}
    {distances.length > 1 && <Choices label={t('示意图距离', 'Diagram distance')} value={d!} onChange={setDistance}
      options={distances.map(v => [v, v + ' m'] as const)}/>}
    {preset ? <AntennaReferenceDiagram model={antenna.model} brand={preset.brand} geometryType={preset.geometryType}
      referencePointZh={preset.referencePointZh} referencePointEn={preset.referencePointEn}
      distanceM={d ?? NaN} antennaHeightM={config.antennaHeightM} dutHeightM={config.dutHeightM}
      polarization={pol?.length === 2 ? 'HV' : pol?.[0]}
      freqHintMHz={source.active.length > 1 ? source.segments[index]?.minMHz : undefined}/>
      : <p>{t('自定义曲线未指定天线构型，请查阅设备手册。', 'No geometry for this custom curve. Refer to the antenna manual.')}</p>}
  </Panel>
}

const presets = [1, 3, 10]
function useConditions(initial?: SimulationStart) {
  const { t } = useI18n()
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
  const fields = useBands(t('使用分频段场强表', 'Set field by band'), defaultField, 'V/m')
  const mod = useModulation(initial?.modulation)
  const loss = useInput(1.5)
  const margin = useInput(DEFAULT_MARGIN_DB)
  const [useCable, setUseCable] = useState(false)
  const [cable, setCable] = useState('Sucoflex')
  const model = CABLES.find(a => a.name === cable)!
  const length = useInput(3)
  const [vswr, setVswr] = useState(true)
  const pa = useBands(t('现有功放能力包络', 'PA rating envelope'), defaultPa, 'W', 3)
  const envelope = pa.bands.map(({ minMHz, maxMHz, value }) => ({ minMHz, maxMHz, ratedPowerW: value }))
  const probe = useProbe()
  const [importedPa, setImportedPa] = useState<EquipmentAssembly['pa']>([])
  const [attachments, setAttachments] = useState<EquipmentAssembly['accessories']>([])
  function apply(assembly: EquipmentAssembly) {
    if (assembly.pa.length) {
      setImportedPa(assembly.pa)
      pa.setRows(assembly.pa.map(b => [String(b.minMHz), String(b.maxMHz), String(b.ratedPowerW)]))
      pa.setEnabled(true)
    }
    if (assembly.accessories.length) {
      if (assembly.accessories.every(a => a.kind === 'power-probe' && a.lossDb === 0)) {
        setAttachments([...attachments.filter(a => a.kind !== 'power-probe' || a.lossDb !== 0), ...assembly.accessories])
      } else {
        setAttachments(assembly.accessories)
        loss.set(String(assembly.extraLossDb))
        if (assembly.accessories.some(a => a.kind === 'cable')) setUseCable(false)
      }
    }
    probe.apply(assembly.probe)
  }
  const equipment = [
    ...attachments, ...(probe.asset ? [probe.asset] : []),
    ...importedPa.filter(a => envelope.some(b => a.minMHz === b.minMHz && a.maxMHz === b.maxMHz &&
      a.ratedPowerW === b.ratedPowerW)).map(a => a.item),
  ]
  const config: PowerSimulationConfig = {
    fieldProbe: probe.fieldProbe,
    distancesM, antennaHeightM: ht.value, dutHeightM: hr.value, rho: reflection ? rho : 0,
    polarizations: pol === 'both' ? ['H', 'V'] : [pol],
    targetFieldVPerM: fields.enabled ? undefined : field.value,
    targetFieldSegments: fields.bands.map(({ minMHz, maxMHz, value }) => ({ minMHz, maxMHz, targetFieldVPerM: value })),
    ...mod.config, extraLossDb: loss.value, marginDb: margin.value, includeVswr: vswr,
    cable: useCable ? { name: model.name, lengthM: length.value } : undefined, paEnvelope: envelope,
  }
  const invalidDistance = !distancesM.length || !positive(...distancesM) || new Set(distancesM).size !== distancesM.length
  const controls = <Panel title={t('ISO 11452-2 工况', 'ISO 11452-2 conditions')}>
    {initial && <p className="sim-note">{t('已从模块 2 带入场强和调制参数。几何布置与链路使用本页设置。', 'Field and modulation loaded from module 2. Geometry and link settings are local to this page.')}</p>}
    <h3>{t('测试距离 · 可多选', 'Distances · select one or more')}</h3>
    <div className="choices" role="group" aria-label={t('测试距离', 'Test distances')}>
      {presets.map(d => <button key={d} aria-pressed={distances.includes(d)} onClick={() =>
        setDistances(presets.filter(v => v === d ? !distances.includes(v) : distances.includes(v)))}>{d} m</button>)}
      <button aria-pressed={custom} onClick={() => setCustom(!custom)}>{t('自定义', 'Custom')}</button>
    </div>
    {custom && <FormulaField label={t('自定义距离', 'Custom distance')} unit="m" {...distance}/>}
    {invalidDistance && <ErrorHint>{t('请至少选择一个距离，距离须为正数且不可重复。', 'Select at least one positive distance. Remove duplicates.')}</ErrorHint>}
    <div className="grid">
      <FormulaField label={t('天线高度 hₜ', 'Antenna hₜ')} unit="m" {...ht}/>
      <FormulaField label={t('DUT 高度 hᵣ', 'DUT hᵣ')} unit="m" {...hr}/>
    </div>
    <Choices<typeof pol> label={t('极化', 'Polarization')} value={pol} onChange={setPol}
      options={[[ 'both',t('H/V 对比', 'Compare H/V')], ['H',t('仅水平 (H)', 'Horizontal')], ['V',t('仅垂直 (V)', 'Vertical')]]}/>
    <p>{t('V 通常覆盖全频段，H 通常从 200 MHz 起测，更低频段按 OEM 规范选择。', 'V typically covers the full band. H typically starts at 200 MHz. Follow OEM requirements below this.')}</p>
    <Choices label={t('场地模型', 'Site model')} value={reflection ? 'ground' : 'free'} onChange={v => setReflection(v === 'ground')}
      options={[[ 'free',t('ALSE 自由空间基准 (ρ=0)', 'ALSE free space (ρ=0)')], ['ground',t('地面反射双径修正', 'Two-ray reflection')]]}/>
    {reflection && <>
      <label className="single">{t('有效反射系数', 'Effective reflection coefficient')} ρ · {rho.toFixed(2)}
        <input type="range" min="0" max="1" step="0.01" value={rho} onChange={e => setRho(Number(e.target.value))}/>
      </label>
      <Choices<number> label={t('反射系数', 'Reflection coefficient')} value={rho} onChange={setRho} options={[[0.2,t('0.2 ALSE 残余', '0.2 residual ALSE')], [1,t('1.0 金属地半暗室', '1.0 metal ground')]]}/>
    </>}
    <h3 className="sim-divider">{t('场强与调制', 'Field and modulation')}</h3>
    {!fields.enabled && <>
      <Choices label={t('场强预设 V/m', 'Field presets V/m')} value={field.raw} onChange={field.set}
        options={ISO_SEVERITY_PRESETS.map(n => [String(n), String(n)] as const)}/>
      <FormulaField label={t('目标场强', 'Target field')} unit="V/m" {...field}/>
    </>}
    {fields.control}
    {mod.control}
    <h3 className="sim-divider">{t('链路损耗与余量', 'Link loss and headroom')}</h3>
    <div className="grid">
      <FormulaField label={t('附加插损', 'Extra loss')} unit="dB" {...loss} set={v => { loss.set(v); setAttachments([]) }}/>
      <FormulaField label={t('功放线性余量', 'PA headroom')} unit="dB" {...margin}/>
    </div>
    <Switch label={t('计入导入的 VSWR 失配损耗', 'Include VSWR mismatch loss')} active={vswr} set={setVswr}/>
    <Switch label={t('联动同轴电缆模型', 'Use coaxial cable model')} active={useCable} set={setUseCable}/>
    {useCable && <>
      <div className="grid">
        <label className="single">{t('同轴电缆型号', 'Cable model')}<select value={cable} onChange={e => setCable(e.target.value)}>
          {CABLES.map(c => <option key={c.name} value={c.name}>{c.name} · ≤{c.maxGHz} GHz</option>)}
        </select></label>
        <FormulaField label={t('线长', 'Length')} unit="m" {...length}/>
      </div>
      <p>{t('电缆模型替代导入的 Loss 列，附加插损仍计入。' + CABLE_WARNING + '。', 'The cable model replaces imported Loss. Extra loss still applies. Calibrate with measured S21.')}</p>
    </>}
    {useCable && attachments.some(a => a.kind === 'cable') && <Warning text={t('附件插损已包含线缆，请避免重复计入。', 'Extra loss includes a cable. Avoid counting it twice.')}/>}
    {pa.control}
  </Panel>
  let error = ''
  if (invalidDistance || fields.invalid || pa.invalid) error = t('请检查距离与分段设置。', 'Check distances and band settings.')
  else if (!nonNegative(ht.value, hr.value, loss.value, margin.value)) error = t('高度、损耗和线性余量须为非负数。', 'Heights, loss and headroom must be non-negative.')
  else if (!fields.enabled && !positive(field.value)) error = t('目标场强须为正数。', 'Target field must be positive.')
  else if (useCable && !positive(length.value)) error = t('线长须为正数。', 'Cable length must be positive.')
  return { config, controls, probeControls: probe.controls, error: error || probe.error, envelope, equipment, apply, modulation: mod.label, maxGHz: useCable ? model.maxGHz : undefined }
}

function localWarnings(result: PowerSimulationResult, t: Translate) {
  const near = result.series.find(row => row.points[0].isNearField && row.distanceM === 1)
  return result.warnings.flatMap(w => {
    if (w.startsWith(ANTENNA_REFERENCE_NOTE) || w.includes(' / Outside probe')) return []
    if (w.startsWith('近场')) return [(near ? '1 m · < ' + near.nearFieldUpperMHz.toFixed(1) + ' MHz · ' : '') +
      t(w, 'Near-field estimates are for PA selection only. Use measured net power from ISO 11452-2 substitution calibration.')]
    const clipped = w.match(/^(.*?)\s*已截断至\s*(.+)$/)
    if (clipped) {
      const model = clipped[1].replace('锥形振子', 'biconical elements')
      return [t(w, (model || 'Antenna') + ' frequency range clipped to ' + clipped[2])]
    }
    if (w.startsWith('部分频点未配置')) return [t(w, 'No PA check at frequencies without ratings.')]
    if (w.startsWith('部分频点缺少')) return [t(w, 'No antenna check at frequencies without power limits.')]
    if (w.startsWith('存在双径')) return [t(w, 'Deep two-ray null detected. Field factor limited to a minimum of 0.1.')]
    if (w.startsWith('滤波可能引起包络起伏')) return [t(w, 'Filtering may change the envelope. Allow extra peak headroom.')]
    return [w]
  })
}

function useReport(result: PowerSimulationResult | null, config: PowerSimulationConfig, modulation: string,
  source: ReturnType<typeof useSource>, assetAlerts: string[]) {
  const { t } = useI18n()
  const fmt = useDisplay()
  if (!result) return null
  const { summary: s, conditions: c, series } = result
  const worst = s.worst
  const samples = series[0].points
  const missingPa = samples.filter(p => p.paRatedW === null).length
  const missingAntenna = samples.filter(p => p.antennaMaxPowerW === null).length
  const pointText = (p: WorstPoint) => p.freqMHz + ' MHz · ' + p.distanceM + ' m · ' + p.polarization
  const compare = (p: WorstPoint | null) => p ? fmt(p.recommendedPaW) + ' W · ' + p.freqMHz + ' MHz · ' + p.distanceM + ' m' : t('未选择', 'Off')
  function status(name: string, key: 'paExceeded' | 'antennaPowerExceeded', rows: number, missing: number) {
    const count = samples.filter((_, i) => series.some(r => r.points[i][key])).length
    const verdict = rows ? t('超限 ' + count + ' 个频点（' + rows + ' 行）', count + ' frequencies over limit (' + rows + ' rows)')
      : missing === samples.length ? t('未校核', 'Unchecked') : t('已校核频点满足', 'Checked points pass')
    return name + ' · ' + verdict + (missing && missing < samples.length ? ' · ' + missing + t(' 个频点未校核', ' unchecked frequencies') : '')
  }
  const pa = config.paEnvelope?.length ? status(t('功放', 'PA'), 'paExceeded', s.paExceededCount, missingPa) : t('功放包络未开启', 'PA envelope off')
  const deficit = s.paExceededCount ? t('最大缺口 ', 'Max deficit ') + fmt(s.maxPaDeficitDb) + ' dB / ' + fmt(s.maxPaDeficitW) + ' W' : ''
  const ant = status(t('天线耐受', 'Antenna'), 'antennaPowerExceeded', s.antennaPowerExceededCount, missingAntenna)
  const risk = s.antennaPowerExceededCount ? t('天线端 CW 或 PEP 超出参考限制，存在烧毁巴伦风险，请勿按此功率上电。',
    'Antenna CW or PEP exceeds the reference rating. Risk of balun damage. Do not apply this power.') : ''
  const probe = c.fieldProbe
  const failed = !!(s.probeFreqExceededCount || s.probeFieldExceededCount)
  const probeStatus = t('场强探头', 'Field probe') + ' · ' + (!probe ? t('未启用', 'Off') : failed ? t('超限', 'Out of range') : t('合规', 'Pass'))
  const probeInfo = probe && [probe.model, probe.minMHz + '–' + probe.maxMHz + ' MHz',
    probe.minVPerM + '–' + probe.maxVPerM + ' V/m', t('最大峰值 ', 'Peak ') + fmt(s.probeMaxPeakFieldVPerM) + ' V/m'].join(' · ')
  const issues: string[] = []
  if (probe && s.probeFreqExceededCount) {
    const low = samples[0].freqMHz, high = samples.at(-1)!.freqMHz
    if (low < probe.minMHz) issues.push(t('低于频段下限 ', 'Below band ') + low + ' < ' + probe.minMHz + ' MHz')
    if (high > probe.maxMHz) issues.push(t('超过频段上限 ', 'Above band ') + high + ' > ' + probe.maxMHz + ' MHz')
  }
  if (probe && s.probeFieldExceededCount) {
    if (samples.some(p => p.targetFieldVPerM < probe.minVPerM)) issues.push(t('目标场强低于量程下限 ', 'Target below minimum ') + probe.minVPerM + ' V/m')
    if (s.probeMaxPeakFieldVPerM! > probe.maxVPerM) issues.push(t('调制峰值超量程，探头有过载风险 ', 'Peak exceeds range. Probe overload risk ') +
      fmt(s.probeMaxPeakFieldVPerM) + ' > ' + probe.maxVPerM + ' V/m')
  }
  const warnings = localWarnings(result, t)
  const exportWarnings = [...source.notes, ...warnings, ...issues, ...assetAlerts]
  const field = config.targetFieldSegments?.length
    ? config.targetFieldSegments.map(b => b.minMHz + '–' + b.maxMHz + ' MHz ' + b.targetFieldVPerM + ' V/m').join(', ')
    : samples[0].targetFieldVPerM + ' V/m'
  const conditions = field + ' · ' + c.distancesM.join(' / ') + ' m · ' + config.polarizations?.join('/') + ' · ' + modulation
  const summary = [
    conditions, t('天线 ', 'Antennas ') + [...new Set(samples.map(p => p.antennaModel))].join(' / '),
    'hₜ ' + c.antennaHeightM + ' m · hᵣ ' + c.dutHeightM + ' m · ρ=' + c.rho,
    t('附加插损 ', 'Extra loss ') + c.extraLossDb + ' dB · ' + t('线性余量 ', 'Headroom ') + c.marginDb + ' dB · ' +
      (c.includeVswr ? t('计入失配', 'Mismatch included') : t('忽略失配', 'Mismatch excluded')),
    config.cable && config.cable.name + ' · ' + config.cable.lengthM + ' m',
    t('最大推荐功放 ', 'Max recommended PA ') + fmt(worst.recommendedPaW) + ' W / ' + fmt(worst.recommendedPaDbm) + ' dBm',
    pointText(worst) + ' · ' + worst.antennaModel,
    'H · ' + compare(s.worstH), 'V · ' + compare(s.worstV), pa, deficit, ant, risk, probeStatus, probeInfo, ...exportWarnings,
  ].filter(Boolean).join('\n')
  const cards = <div className="sim-kpis" data-summary={summary}>
    <section className="panel sim-peak">
      <h3>{t('最大推荐功放', 'Max recommended PA')} · P1dB</h3>
      <strong>{fmt(worst.recommendedPaW)} W</strong>
      <span>{fmt(worst.recommendedPaDbm)} dBm</span>
      <p>{pointText(worst)}<br/>{worst.antennaModel}</p>
    </section>
    <section className="panel">
      <h3>{t('极化最差频点', 'Worst by polarization')}</h3>
      <div><b>{t('水平 H', 'Horizontal H')}</b><p>{compare(s.worstH)}</p></div>
      <div><b>{t('垂直 V', 'Vertical V')}</b><p>{compare(s.worstV)}</p></div>
    </section>
    <section className="panel sim-safety">
      <h3>{t('功放、天线与探头校核', 'PA, antenna and probe checks')}</h3>
      <div className={s.paExceededCount ? 'error' : missingPa ? 'sim-unknown' : 'sim-ok'}>{pa}
        {deficit && <div>{deficit}</div>}</div>
      <div className={s.antennaPowerExceededCount ? 'error' : source.caution ? 'warning' : missingAntenna ? 'sim-unknown' : 'sim-ok'}>{ant}
        {source.caution && <div>{source.caution}</div>}
        {risk && <div>{risk}</div>}</div>
      <div className={!probe ? 'sim-unknown' : failed ? 'error' : 'sim-ok'}>{probeStatus}
        {probeInfo && <div>{probeInfo}</div>}
        {issues.map(issue => <div key={issue}>{issue}</div>)}
      </div>
    </section>
  </div>
  return { summary, cards, warnings, conditions, exportWarnings }
}

function DetailPanel({ result, copy, assetCodes }: { result: PowerSimulationResult; copy: () => void; assetCodes: string[] }) {
  const { lang, t } = useI18n()
  const [post, setPost] = useState<boolean>()
  const [filter, setFilter] = useState<'all' | 'alerts' | 'key'>('all')
  const [page, setPage] = useState(0)
  const { exportFile, feedback } = useFileExport()
  const pageSize = 60
  const rows = useMemo(() => {
    const list: DetailRow[] = []
    const { series, spliceFreqsMHz, summary } = result
    const samples = series[0].points
    const keys = new Set([samples[0].freqMHz, samples.at(-1)!.freqMHz, ...spliceFreqsMHz,
      summary.worstH?.freqMHz, summary.worstV?.freqMHz])
    samples.forEach((p, i) => {
      if (i && (samples[i - 1].modulation !== p.modulation || samples[i - 1].paRatedW !== p.paRatedW ||
          samples[i - 1].probeExceeded !== p.probeExceeded || samples[i - 1].targetFieldVPerM !== p.targetFieldVPerM)) keys.add(p.freqMHz)
      if (filter === 'key' && !keys.has(p.freqMHz)) return
      for (const s of series) {
        const point = s.points[i]
        if (filter === 'alerts' && !point.paExceeded && !point.antennaPowerExceeded && !point.probeExceeded) continue
        list.push({ series: s, point })
      }
    })
    return list
  }, [result, filter])
  const pages = Math.ceil(rows.length / pageSize)
  const current = Math.max(0, Math.min(page, pages - 1))
  function download(lims: boolean) {
    setPost(undefined)
    if (lims) {
      const payload = buildLimsExportPayload(result, { assetCodes })
      if (payload) setPost(postSimResultToLims(payload))
      void exportFile(payload && JSON.stringify(payload, null, 2), 'ISO11452-2-LIMS.json')
    } else {
      void exportFile(exportSimulationCsv(result, lang), t('ISO11452-2-功放仿真.csv', 'ISO11452-2-Power.csv'))
    }
  }
  return <Panel title={t('仿真明细', 'Simulation details')} aside={<small>{rows.length} {t('行', 'rows')}</small>}>
    <Choices<typeof filter> label={t('明细筛选', 'Filter rows')} value={filter} onChange={v => { setFilter(v); setPage(0) }}
      options={[[ 'all',t('全部频点', 'All points')], ['alerts',t('仅超限告警', 'Alerts only')], ['key',t('关键频点', 'Key points')]]}/>
    {filter === 'key' && <p>{t('首末频点、换天线点、极化最差点及调制、场强、探头校核或额定功率变化点。', 'Endpoints, crossovers, worst points and changes in modulation, field, probe verdict or PA rating.')}</p>}
    {rows.length ? <PowerDetails probeEnabled={!!result.conditions.fieldProbe} rows={rows.slice(current * pageSize, (current + 1) * pageSize)}/> :
      <p>{t('没有超限记录。未校核的频点请查看全部明细。', 'No violations. Check all points for unchecked rows.')}</p>}
    {pages > 1 && <div className="sim-row">
      <button className="link" disabled={!current} onClick={() => setPage(current - 1)}>{t('上一页', 'Previous')}</button>
      <small>{current + 1} / {pages}</small>
      <button className="link" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>{t('下一页', 'Next')}</button>
    </div>}
    <div className="sim-buttons">
      <button className="sim-primary" onClick={() => download(false)}><Download size={17}/>{t('导出 CSV', 'Export CSV')}</button>
      <button onClick={() => download(true)}><Download size={17}/>{t('导出 LIMS JSON', 'Export LIMS JSON')}</button>
      <button onClick={copy}><Copy size={17}/>{t('复制摘要', 'Copy summary')}</button>
    </div>
    <p>{t('导出包含全部距离与极化，筛选只影响表格。复制摘要时会写入计算历史。', 'Exports include all distances and polarizations. Filters only affect this table. Copying also saves to history.')}</p>
    {post !== undefined && <p role="status">{post ? t('已向父窗口发送结果，尚未确认接收。', 'Posted to parent. Receipt is unconfirmed.')
      : t('未向 LIMS 发送，请检查父窗口及允许的来源。', 'No LIMS post. Check the parent window and allowed origins.')}</p>}
    {feedback}
  </Panel>
}

export function PowerSimulation({ record, initial }: { record: RecordResult; initial?: SimulationStart }) {
  const { t } = useI18n()
  const [seed] = useState(initial)
  const source = useSource()
  const conditions = useConditions(seed)
  const { config, envelope } = conditions
  const [modal, setModal] = useState<{ rows?: unknown[]; key: number }>()
  const revision = useRef(0)
  useEffect(() => subscribeLimsMessages(rows => setModal({ rows, key: ++revision.current })), [])
  const settings = useRef<HTMLDivElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const top = useRef<HTMLDivElement>(null)
  const [assetWarnings, setAssetWarnings] = useState<string[]>([])
  const assets = [...conditions.equipment, ...source.active.map(a => a.imported)]
  const assetCodes = [...new Set(assets.flatMap(item => item?.assetCode ? [item.assetCode] : []))]
  const alerts = assetCodes.flatMap(code => {
    const warnings = assetWarnings.filter(w => w.startsWith(code + ' '))
    // A repair or disabled status can take precedence over the missing-date warning on import.
    const inactive = assets.some(item => item?.assetCode === code && item.calState?.toUpperCase() === 'INACTIVE')
    if (inactive && !warnings.some(w => w.includes('(INACTIVE)'))) {
      warnings.push(code + ' 缺少校准日期 (INACTIVE) / Missing calibration date (INACTIVE)')
    }
    return warnings.map(w => equipmentMessage(w, t))
  })
  function apply(assembly: EquipmentAssembly) {
    const updated = [...assembly.antennas.map(a => a.item), ...assembly.pa.map(b => b.item),
      assembly.probe, ...assembly.accessories].flatMap(a => a?.assetCode ? [a.assetCode] : [])
    const concernsUpdated = (w: string) => updated.some(code => w.startsWith(code + ' '))
    setAssetWarnings([...new Set([...assetWarnings.filter(w => !concernsUpdated(w)),
      ...assembly.warnings.filter(concernsUpdated)])])
    source.apply(assembly)
    conditions.apply(assembly)
    setModal(undefined)
    settings.current?.scrollTo(0, 0)
    top.current?.scrollIntoView()
  }
  let error = source.error || conditions.error
  if (!error && conditions.maxGHz && source.segments.some(segment =>
    Math.min(segment.maxMHz, segment.antenna.points.reduce((max, p) => Math.max(max, p.freqMHz), 0)) > conditions.maxGHz! * 1000)) {
    error = t('超出当前电缆频率上限，请更换型号或关闭联动。', 'Change or disable the cable model. Frequency exceeds its limit of ') + conditions.maxGHz + ' GHz'
  }
  const result = error ? null : runPowerSimulation({ ...config, segments: source.segments, interpolation: source.interpolation })
  const report = useReport(result, config, conditions.modulation, source, alerts)
  const invalid = error || (config.targetFieldSegments?.length
    ? t('请检查分段场强是否覆盖全部频点，并核对调制与天线数据。', 'Check field coverage, modulation and antenna data.')
    : t('无法仿真。请检查天线覆盖、损耗与调制参数。AM 为 0–100%，脉宽不得超过周期，峰均比须非负。',
      'Check antenna coverage, loss and modulation. AM must be 0–100%, pulse width ≤ period and PAPR non-negative.'))
  const title = t(tools['power-simulation'].title, tools['power-simulation'].titleEn)
  return <div className="simulation stack" ref={top}>
    <div className="sim-row sim-nav">
      <button className="sim-import" onClick={() => setModal({ key: ++revision.current })}>
        <FileUp size={18}/>{t('导入设备清单', 'Import equipment')} (Excel/CSV/LIMS)
      </button>
      <small>{report?.conditions ?? 'ISO 11452-2 · ALSE'}</small>
      <button className="link" onClick={() => settings.current?.scrollIntoView()}>{t('调整工况', 'Settings')}</button>
      <button className="link" disabled={!result} onClick={() => results.current?.scrollIntoView()}>{t('查看曲线', 'View chart')}</button>
    </div>
    {/* LIMS can push equipment while the calculator is hidden behind an embedded tab. */}
    {modal && createPortal(
      <EquipmentImportModal key={modal.key} rows={modal.rows} onClose={() => setModal(undefined)} onApply={apply}/>,
      document.body,
    )}
    <div className="sim-workbench iso-workbench">
      <div className="stack sim-config" ref={settings}>
        {!!assetCodes.length && <div className="sim-note">{t('参与资产', 'Active assets')} · {assetCodes.join(' / ')}</div>}
        {alerts.map(w => <Warning key={w} text={w}/>)}
        {source.controls}
        <ReferencePanel source={source} config={config}/>
        {conditions.probeControls}
        {conditions.controls}
        <div className="sim-row">
          <button className="link" onClick={() => top.current?.scrollIntoView()}>{t('返回汇总 ↑', 'Back to summary ↑')}</button>
          <button className="link" disabled={!result} onClick={() => results.current?.scrollIntoView()}>{t('查看曲线与明细 →', 'Chart and details →')}</button>
        </div>
      </div>
      <div className="stack iso-summary">
        {report ? <>
          {report.cards}
          {report.warnings.map(w => <Warning key={w} text={w}/>)}
        </> : <ErrorHint>{invalid}</ErrorHint>}
      </div>
      <div className="stack iso-results" ref={results}>
        {result && report && <>
          <PowerSimChart result={result} envelope={envelope}/>
          <DetailPanel result={{ ...result, warnings: report.exportWarnings }} assetCodes={assetCodes}
            copy={() => record(title, title + '\n' + report.summary, true)}/>
        </>}
      </div>
    </div>
  </div>
}
