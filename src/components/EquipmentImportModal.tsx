import { useEffect, useRef, useState } from 'react'
import { FileUp, X } from 'lucide-react'
import {
  parseEquipmentCsv, parseEquipmentWorkbook, parseLimsEquipmentJson,
  type EquipmentImportResult, type ImportedAntennaItem, type ImportedPaItem, type ImportedProbeItem,
} from '../engine/equipmentImport'
import type { PaSegment } from '../engine/powerSimulation'
import { ISO_11452_2_ANTENNAS, RADAR_PULSE_ANTENNAS } from '../data/schwarzbeckAntennas'
import { useI18n } from '../i18n'
import { Choices, ErrorHint, FormulaField, numberOf } from './FormulaField'

export const bandGroups = ['20-200MHz', '80-1000MHz', '1-8GHz'] as const
export function antennaPreset(item: ImportedAntennaItem) {
  return ISO_11452_2_ANTENNAS.find(a => a.id === item.presetId)
    ?? RADAR_PULSE_ANTENNAS.find(a => a.id === item.presetId)
}

export interface EquipmentAssembly {
  antennas: { item: ImportedAntennaItem; slot: number }[]
  single: boolean
  pa: (PaSegment & { item: ImportedPaItem })[]
  probe?: ImportedProbeItem
  accessories: EquipmentImportResult['accessories']
  extraLossDb: number
  warnings: string[]
}

type Group = 'pas' | 'antennas' | 'probes' | 'accessories'
type Item = EquipmentImportResult[Group][number]
type Translate = ReturnType<typeof useI18n>['t']

function slotFor(item: ImportedAntennaItem) {
  const preset = antennaPreset(item)
  if (preset) return bandGroups.indexOf(preset.bandGroup)
  const start = item.minMHz ?? 0
  return start >= 800 ? 2 : start >= 70 ? 1 : 0
}

// Split only at real band edges. Use the strongest available PA, never add ratings.
// The simulator assigns a shared endpoint to the following segment.
function envelope(items: ImportedPaItem[]) {
  const bands: EquipmentAssembly['pa'] = []
  const edges = [...new Set(items.flatMap(p => [p.minMHz!, p.maxMHz!]))].sort((a, b) => a - b)
  const sorted = [...items].sort((a, b) => b.ratedPowerW! - a.ratedPowerW!)
  for (let i = 1; i < edges.length; i++) {
    const minMHz = edges[i - 1], maxMHz = edges[i]
    const item = sorted.find(p => p.minMHz! <= minMHz && p.maxMHz! >= maxMHz)
    if (!item) continue
    const prev = bands.at(-1)
    if (prev && prev.item === item && prev.maxMHz === minMHz) prev.maxMHz = maxMHz
    else bands.push({ minMHz, maxMHz, ratedPowerW: item.ratedPowerW!, item })
  }
  return bands
}

export async function readDelimitedFile(file: File) {
  const bytes = await file.arrayBuffer()
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('gb18030').decode(bytes)
  }
}

export function equipmentMessage(text: string, t: Translate) {
  const split = text.lastIndexOf(' / ')
  if (split < 0) return text
  const zh = text.slice(0, split)
  const prefix = zh.split(' / ')[0].match(/^(.+ )(?=[\u4e00-\u9fff])/)?.[1] ?? ''
  return t(zh, prefix + text.slice(split + 3))
}

function badges(item: Item, warnings: string[], t: Translate) {
  const label = (item.assetCode || item.model || item.name) + ' '
  return warnings.filter(w => w.startsWith(label) && /校准过期|即将到期|维修中|设备停用|设备校准中/.test(w))
    .map(w => <span className={w.includes('即将') ? 'warning' : 'error'} key={w}>{equipmentMessage(w.slice(label.length), t)}</span>)
}

function parseText(value: string, json = /^[\s\uFEFF]*[\[{]/.test(value)) {
  return json ? parseLimsEquipmentJson(value.trim()) : parseEquipmentCsv(value)
}

interface Props {
  rows?: unknown[]
  onClose: () => void
  onApply: (assembly: EquipmentAssembly) => void
}

export function EquipmentImportModal({ rows, onClose, onApply }: Props) {
  const { t } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const [data, setData] = useState(() => rows && parseLimsEquipmentJson(rows))
  const [chosen, setChosen] = useState<Item[]>([])
  const [losses, setLosses] = useState(() => data?.accessories.map(a => String(a.lossDb)) ?? [])
  const [paste, setPaste] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [asKit, setAsKit] = useState(false)
  useEffect(() => {
    const el = dialog.current!
    if (typeof el.showModal === 'function') el.showModal()
    else el.setAttribute('open', '')
    return () => {
      if (typeof el.close === 'function') el.close()
      else el.removeAttribute('open')
    }
  }, [])

  function preview(next?: EquipmentImportResult) {
    setChosen([])
    setData(next)
    setLosses(next?.accessories.map(a => String(a.lossDb)) ?? [])
    setFailed(false)
    setAsKit(false)
  }
  async function read(file: File) {
    setBusy(true)
    setPaste('')
    preview()
    try {
      if (/\.xlsx?$/i.test(file.name)) preview(parseEquipmentWorkbook(await file.arrayBuffer()))
      else if (/\.(csv|tsv)$/i.test(file.name)) preview(parseText(await readDelimitedFile(file), false))
      else if (/\.json$/i.test(file.name)) preview(parseText(await file.text(), true))
      else setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const groups: [Group, string][] = [
    ['pas', t('功率放大器（PA）', 'Power amplifiers (PA)')],
    ['antennas', t('发射天线', 'Transmit antennas')],
    ['probes', t('场强探头', 'Field probes')],
    ['accessories', t('链路附件', 'RF accessories')],
  ]
  const kinds = { switch: t('开关', 'Switch'), coupler: t('耦合器', 'Coupler'),
    cable: t('线缆', 'Cable'), 'power-probe': t('功率探头', 'Power probe') }
  const selected = (item: Item) => chosen.includes(item)
  const pas = data?.pas.filter(selected) ?? []
  const pa = envelope(pas)
  const antennas = data?.antennas.filter(selected).map(item => ({ item, slot: slotFor(item) })) ?? []
  const single = antennas.length === 1 && !asKit
  const probe = data?.probes.find(selected)
  const accessories = data?.accessories.flatMap((item, i) => selected(item) ? [{ ...item, lossDb: numberOf(losses[i]) }] : []) ?? []
  const extraLossDb = Number(accessories.reduce((sum, item) => sum + item.lossDb, 0).toPrecision(12))
  const monitorOnly = accessories.every(a => a.kind === 'power-probe' && a.lossDb === 0)
  const error = pa.length > 3 ? t('包络超过 3 段，请减少功放。', 'Select fewer PAs to fit the three-band limit.')
    : !Number.isFinite(extraLossDb) || accessories.some(a => a.lossDb < 0)
      ? t('插损须为非负数。', 'Enter a non-negative loss for each accessory.') : ''

  function toggle(item: Item) {
    if (selected(item)) return setChosen(chosen.filter(x => x !== item))
    // One probe and one antenna per kit position.
    setChosen([...chosen.filter(x => {
      if ('minVPerM' in item && 'minVPerM' in x) return false
      if ('points' in item && 'points' in x) return slotFor(item) !== slotFor(x)
      return true
    }), item])
  }

  function renderItem(item: Item, i: number) {
    const band = (item.minMHz ?? '—') + '–' + (item.maxMHz ?? '—') + ' MHz'
    const name = [item.brand, item.model || item.name].filter(Boolean).join(' ')
    let detail: string
    let disabled = false
    if ('ratedPowerW' in item) {
      disabled = !item.minMHz || !item.maxMHz || item.maxMHz <= item.minMHz || !item.ratedPowerW
      detail = band + ' · ' + (item.ratedPowerW ?? '—') + ' W'
    } else if ('points' in item) {
      const preset = antennaPreset(item)
      disabled = !item.points.length || (item.minMHz ?? 0) > item.points.at(-1)!.freqMHz ||
        (item.maxMHz ?? 0) < item.points[0].freqMHz
      detail = [band, t('段 ', 'Band ') + (slotFor(item) + 1),
        preset ? t('已匹配 ', 'Matched ') + preset.model.replace('锥形振子', t('锥形振子', 'biconical elements')) : t('无内置匹配', 'No preset'),
        item.curveSource === 'measured' ? t('实测曲线', 'Measured curve') :
          item.curveSource === 'preset' ? t('内置曲线', 'Preset curve') : t('缺少曲线', 'Curve required'),
        item.maxPowerW && item.maxPowerW + ' W', item.vswr && 'VSWR ' + item.vswr].filter(Boolean).join(' · ')
    } else if ('minVPerM' in item) {
      detail = band + ' · ' + (item.minVPerM ?? '—') + '–' + (item.maxVPerM ?? '—') + ' V/m'
      if (!item.minMHz || !item.maxMHz || item.minVPerM == null || !item.maxVPerM)
        detail += t(' · 装配后补全参数', ' · Complete the limits after applying')
    } else {
      detail = kinds[item.kind] + (item.lossCurve.length && item.kind !== 'power-probe'
        ? t(' · 取实测最大值', ' · Measured maximum') : t(' · 参考值', ' · Estimate'))
    }
    return <div key={i} className="equipment-item">
      <label>
        <input type="checkbox" checked={selected(item)} disabled={disabled} onChange={() => toggle(item)}/>
        <span><strong>{name || item.spec}</strong><small>{detail}</small>
          {disabled && <small className="danger">{t('有效规格或曲线不足，无法装配', 'Insufficient specifications or curve coverage')}</small>}
          <span className="equipment-tags">
            {item.assetCode && <span>asset_code · {item.assetCode}</span>}
            {item.serialNo && <span>S/N · {item.serialNo}</span>}
            {item.calState?.toUpperCase() === 'INACTIVE' && <span className="warning">
              {t('缺少校准日期 (INACTIVE)', 'Missing calibration date (INACTIVE)')}
            </span>}
            {data && badges(item, data.warnings, t)}
          </span>
        </span>
      </label>
      {'kind' in item && <FormulaField label={t('插损', 'Loss')} unit="dB" raw={losses[i]}
        set={value => setLosses(losses.map((v, j) => i === j ? value : v))}/>}
    </div>
  }

  return <dialog className="equipment-modal" ref={dialog} aria-labelledby="equipment-title" onCancel={onClose}
    onClick={e => {
      if (e.target !== e.currentTarget) return
      const rect = e.currentTarget.getBoundingClientRect()
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) onClose()
    }}>
    <header className="line">
      <h2 id="equipment-title">{t('导入实验室设备清单', 'Import lab equipment')}</h2>
      <button className="icon" aria-label={t('关闭', 'Close')} onClick={onClose}><X size={20}/></button>
    </header>
    <div className="equipment-body stack">
      <label className="sim-upload"><FileUp size={19}/>
        <strong>{t('选择文件', 'Select file')} · Excel / CSV / TSV / LIMS JSON</strong>
        <input type="file" accept=".xlsx,.xls,.csv,.tsv,.json" disabled={busy} onChange={e => {
          const file = e.target.files?.[0]
          if (file) void read(file)
          e.target.value = ''
        }}/>
      </label>
      <label className="single">{t('粘贴 CSV、TSV 或 LIMS 设备数组', 'Paste CSV, TSV or a LIMS equipment array')}
        <textarea value={paste} spellCheck={false} disabled={busy} placeholder={'Name,Model,Spec\nPA,CBA 1G-1200D,1200 W'}
          onChange={e => { setPaste(e.target.value); preview() }}/>
      </label>
      <div className="sim-row">
        <small role="status">{busy ? t('读取中…', 'Reading…') : t('仅在本机解析', 'Parsed locally')}</small>
        <button className="link" disabled={!paste.trim() || busy} onClick={() => preview(parseText(paste))}>
          {t('解析粘贴内容', 'Parse text')}</button>
      </div>
      {failed && <ErrorHint>{t('无法读取，请核对文件格式。', 'Unable to read file. Check its format.')}</ErrorHint>}
      {data?.error && <ErrorHint>{equipmentMessage(data.error, t)}</ErrorHint>}
      {data && !data.error && <>
        {data.warnings.length > 0 && <details className="sim-warnings">
          <summary>{t('导入提示', 'Import warnings')} · {data.warnings.length}</summary>
          {data.warnings.map((w, i) => <p key={i}>{equipmentMessage(w, t)}</p>)}
        </details>}
        {groups.map(([key, title]) => <section key={key}>
          <h3>{title} · {data[key].filter(selected).length} / {data[key].length}</h3>
          {key === 'antennas' && <p>{t('每段限选一副，未选段保留当前套装配置。', 'One per band. Other bands retain the current kit settings.')}</p>}
          {key === 'probes' && <p>{t('限选一款，装配后自动开启校核。', 'Choose one to enable the probe check.')}</p>}
          {data[key].map(renderItem)}
          {key === 'pas' && pa.length > 0 && <div className="sim-note">
            {t('重叠区取较高额定功率，共用端点归下一段。', 'Higher rating wins overlaps. Shared endpoints use the next band.')}
            {pa.map(b => <div key={b.minMHz}>{b.minMHz}–{b.maxMHz} MHz · {b.ratedPowerW} W · {b.item.model || b.item.name}</div>)}
            {pas.some(p => !pa.some(b => b.item === p)) && <strong>{t('完全被覆盖的功放不参与装配。', 'Fully covered PAs will be omitted.')}</strong>}
          </div>}
          {key === 'antennas' && antennas.length === 1 && <Choices label={title} value={single ? 'single' : 'kit'}
            options={[['single', t('单副天线', 'Single antenna')], ['kit', t('填入三段套装', 'Update kit')]]}
            onChange={v => setAsKit(v === 'kit')}/>}
          {key === 'accessories' && !!accessories.length && !error && <div className="sim-note">
            {monitorOnly ? t('零插损功率探头保留现有链路插损。', 'Zero-loss power probes retain the current link loss.') :
              t('以所选附件替换原附件及附加插损', 'Replace current accessories and extra loss with selection') + ' · ' + extraLossDb + ' dB'}
          </div>}
        </section>)}
      </>}
    </div>
    <footer>
      {error && <ErrorHint>{error}</ErrorHint>}
      <div className="sim-buttons">
        <button onClick={onClose}>{t('取消', 'Cancel')}</button>
        <button className="sim-primary" disabled={busy || !!error || !chosen.length}
          onClick={() => onApply({ pa, antennas, single, probe, accessories, extraLossDb, warnings: data?.warnings ?? [] })}>
          {t('一键装配到仿真', 'Apply to Simulation')} · {chosen.length}</button>
      </div>
    </footer>
  </dialog>
}
