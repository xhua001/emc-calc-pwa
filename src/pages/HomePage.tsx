import { LayoutGrid, Search, Star, X } from 'lucide-react'
import { normalize, toolIds, tools, type ToolId } from '../data/toolCatalog'
import { Favorite, type FavoriteProps } from '../components/CalculatorShell'

interface Props extends FavoriteProps {
  query: string
  setQuery: (text: string) => void
  open: (id: ToolId) => void
}

export function HomePage({ query, setQuery, open, ...favorite }: Props) {
  const keyword = normalize(query)
  const match = (id: ToolId) => {
    const t = tools[id]
    return normalize([t.title, t.subtitle, t.keywords, id].join(' ')).includes(keyword)
  }
  const pinned = favorite.favorites.filter(match)
  const rest = toolIds.filter(id => !pinned.includes(id) && match(id))
  function group(ids: ToolId[], saved: boolean) {
    if (!ids.length) return null
    return <section>
      <div className="group-title">
        {saved ? <Star size={18}/> : <LayoutGrid size={18}/>}
        <h2>{saved ? '收藏置顶' : keyword ? '匹配工具' : pinned.length ? '其他工具' : '全部工具'}</h2>
        <span>{ids.length} 项</span>
      </div>
      <div className="tool-grid">
        {ids.map(id => {
          const tool = tools[id]
          const { title, subtitle, icon: Icon } = tool
          const badge = 'badge' in tool ? tool.badge : null
          return <div className={badge ? 'tool sim-tool' : 'tool'} key={id}>
            <button className="open-tool" onClick={() => open(id)}>
              <span className="tool-icon"><Icon size={25} strokeWidth={1.8}/></span>
              <strong>{title}{badge && <span className="sim-badge">{badge}</span>}</strong><span>{subtitle}</span>
            </button>
            <Favorite id={id} {...favorite}/>
          </div>
        })}
      </div>
    </section>
  }
  return <>
    <div className="search">
      <Search size={20}/>
      <input aria-label="搜索工具" placeholder="搜索工具或关键词，如 AM、3m、107" value={query}
        type="search" onChange={e => setQuery(e.target.value)}/>
      {query && <button className="icon" aria-label="清除搜索" onClick={() => setQuery('')}><X size={18}/></button>}
    </div>
    {group(pinned, true)}
    {group(rest, false)}
    {!pinned.length && !rest.length && <div className="empty">
      <Search size={28}/><h2>未找到相关工具</h2>
      <button className="link" onClick={() => setQuery('')}>清除搜索，查看全部</button>
    </div>}
  </>
}
