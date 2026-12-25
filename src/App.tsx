import { useEffect, useRef, useState, type ComponentType } from 'react'
import { ArrowLeftRight, BookOpen, LayoutGrid, Moon, Sun, UserRound, X } from 'lucide-react'
import { CalculatorShell, type RecordResult } from './components/CalculatorShell'
import { Preferences } from './components/FormulaField'
import { isTool, tools, type ToolId } from './data/toolCatalog'
import { copyText, loadData, saveData, type Settings } from './utils/storage'
import { HomePage } from './pages/HomePage'
import { QuickConvertPage } from './pages/QuickConvertPage'
import { StandardsPage } from './pages/StandardsPage'
import { ProfilePage } from './pages/ProfilePage'
import { BasicUnits } from './pages/calculators/BasicUnits'
import { ImmunityModulation } from './pages/calculators/ImmunityModulation'
import { Antenna } from './pages/calculators/Antenna'
import { Vswr } from './pages/calculators/Vswr'
import { Wavelength } from './pages/calculators/Wavelength'
import { RfSelection } from './pages/calculators/RfSelection'
import { EmField } from './pages/calculators/EmField'
import { BciProbe } from './pages/calculators/BciProbe'
import { CurrentProbe } from './pages/calculators/CurrentProbe'
import { TemGtem } from './pages/calculators/TemGtem'
import { LongWire } from './pages/calculators/LongWire'
import { DistanceLimit } from './pages/calculators/DistanceLimit'
import { PowerSimulation, type SimulationStart } from './pages/calculators/PowerSimulation'

interface CalculatorProps {
  record: RecordResult
  initial?: SimulationStart
  openSimulation: (start: SimulationStart) => void
}
const calculators: Record<ToolId, ComponentType<CalculatorProps>> = {
  'basic-units': BasicUnits, 'immunity-modulation': ImmunityModulation, antenna: Antenna,
  vswr: Vswr, wavelength: Wavelength, 'rf-selection': RfSelection, 'em-field': EmField,
  'bci-probe': BciProbe, 'current-probe': CurrentProbe, 'tem-gtem': TemGtem,
  'long-wire': LongWire, 'distance-limit': DistanceLimit, 'power-simulation': PowerSimulation,
}
const tabs = [
  ['home', '工具箱', LayoutGrid], ['quick', '常用换算', ArrowLeftRight],
  ['standards', '标准速查', BookOpen], ['profile', '我的', UserRound],
] as const
type Page = typeof tabs[number][0] | ToolId
function currentPage(): Page {
  const hash = location.hash.slice(1)
  return isTool(hash) ? hash : tabs.find(([id]) => id === hash)?.[0] ?? 'home'
}

export default function App({ offline }: { offline: string }) {
  const [page, setPage] = useState(currentPage)
  const [start, setStart] = useState<SimulationStart>()
  const [data, setData] = useState(loadData)
  const initialData = useRef(data)
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [manual, setManual] = useState('')
  const [temporary, setTemporary] = useState(false)
  const timer = useRef<number>()
  const scrollPosition = useRef(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const { settings, favorites } = data
  const id = isTool(page) ? page : null
  const Calculator = id && calculators[id]
  const tab = id ? 'home' : page
  const tabName = tabs.find(([key]) => key === tab)?.[1]

  useEffect(() => {
    const navigate = () => {
      const next = currentPage()
      setPage(next)
      window.requestAnimationFrame(() => window.scrollTo(0, next === 'home' ? scrollPosition.current : 0))
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  useEffect(() => {
    // Only seed the first mount from module 2. Shell reset restores the ISO defaults.
    if (page === 'power-simulation') setStart(undefined)
    document.title = (id ? tools[id].title : tabName) + ' · EMC 便捷电磁计算工具箱'
  }, [id, tabName])
  useEffect(() => {
    document.documentElement.dataset.theme = settings.dark ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', settings.dark ? '#0E1512' : '#008143')
  }, [settings.dark])
  useEffect(() => {
    if (data !== initialData.current) setTemporary(!saveData(data))
  }, [data])
  useEffect(() => {
    const el = dialog.current
    if (!manual || !el || el.open) return
    if (typeof el.showModal === 'function') el.showModal()
    else el.setAttribute('open', '')
  }, [manual])

  function open(tool: ToolId) {
    if (page === 'home') scrollPosition.current = window.scrollY
    history.pushState({ fromToolbox: true }, '', '#' + tool)
    setPage(tool)
    window.scrollTo(0, 0)
  }
  function back() {
    if (history.state?.fromToolbox) history.back()
    else location.hash = 'home'
  }
  function update(value: Partial<Settings>) {
    setData(prev => ({ ...prev, settings: { ...prev.settings, ...value } }))
  }
  function toggleFavorite(tool: ToolId) {
    setData(prev => ({ ...prev, favorites: prev.favorites.includes(tool)
      ? prev.favorites.filter(x => x !== tool) : [tool, ...prev.favorites] }))
  }
  function notify(text: string) {
    window.clearTimeout(timer.current)
    setNotice(text)
    timer.current = window.setTimeout(() => setNotice(''), 2200)
  }
  async function copy(text: string) {
    if (await copyText(text)) notify('已复制到剪贴板')
    else setManual(text)
  }
  const record: RecordResult = (title, text, shouldCopy) => {
    const entry = { title, text, time: Date.now() }
    setData(prev => ({ ...prev, history: [entry, ...prev.history].slice(0, 30) }))
    if (shouldCopy) void copy(text)
    else notify('已加入计算历史')
  }
  return <Preferences.Provider value={settings}>
    <div className="app">
      <header className={page === 'home' ? 'brand home' : 'brand'}>
        <svg className="trace" viewBox="0 0 260 100" aria-hidden="true">
          <path d="M0 55H28L32 45L38 67L45 52H70L78 32L85 78L91 52H121L129 11L135 91L143 52H175L181 35L187 70L194 52H224L229 44L234 60L239 52H260"/>
        </svg>
        <div className="line">
          <div>
            {page === 'home' && <div className="brand-label">EMC TOOLBOX</div>}
            {page === 'home' ? <h1 className="brand-title">EMC 便捷电磁计算工具箱</h1>
              : <div className="brand-title">EMC 便捷电磁计算工具箱</div>}
          </div>
          <button className="icon theme" aria-label={settings.dark ? '切换浅色模式' : '开启暗室深色模式'}
            aria-pressed={settings.dark} onClick={() => update({ dark: !settings.dark })}>
            {settings.dark ? <Sun size={21}/> : <Moon size={21}/>}
          </button>
        </div>
      </header>
      <main>
        {temporary && <p className="hint error">本机存储不可用，当前改动仅在本次打开期间保留。</p>}
        {!id && page !== 'home' && <h1>{tabName}</h1>}
        {page === 'home' && <HomePage {...{ query, setQuery, open, favorites, toggleFavorite }}/>}
        {page === 'quick' && <QuickConvertPage record={record}/>}
        {page === 'standards' && <StandardsPage/>}
        {page === 'profile' && <ProfilePage {...{ data, update, open, copy, offline }}
          clear={() => setData(prev => ({ ...prev, history: [] }))}/>}
        {id && Calculator && <CalculatorShell key={id} {...{ id, back, record, favorites, toggleFavorite }}>
          <Calculator record={record} initial={start} openSimulation={seed => {
            setStart(seed)
            open('power-simulation')
          }}/>
        </CalculatorShell>}
      </main>
      <nav aria-label="主导航">
        {tabs.map(([key, label, Icon]) => <a key={key} href={'#' + key} aria-current={tab === key ? 'page' : undefined}
          onClick={() => { scrollPosition.current = 0; window.scrollTo(0, 0) }}>
          <Icon size={22}/>{label}
        </a>)}
      </nav>
      {notice && <div className="toast" role="status">{notice}</div>}
      {manual && <dialog ref={dialog} onClose={() => setManual('')}>
        <div className="line"><h2>请长按或选中后复制</h2><button className="icon" aria-label="关闭" onClick={() => setManual('')}><X/></button></div>
        <textarea readOnly value={manual} onFocus={e => e.currentTarget.select()}/>
      </dialog>}
    </div>
  </Preferences.Provider>
}
