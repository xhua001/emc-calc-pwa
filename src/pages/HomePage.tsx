import { LayoutGrid, Search, Star, X } from 'lucide-react'
import { useI18n } from '../i18n'
import { normalize, toolIds, tools, type ToolId } from '../data/toolCatalog'
import { Favorite, type FavoriteProps } from '../components/CalculatorShell'

interface Props extends FavoriteProps {
  query: string
  setQuery: (text: string) => void
  open: (id: ToolId) => void
}

export function HomePage({ query, setQuery, open, ...favorite }: Props) {
  const { t } = useI18n()
  const keywords = query.trim().split(/\s+/).map(normalize)
  const match = (id: ToolId) => {
    const tool = tools[id]
    const index = normalize([tool.title, tool.titleEn, tool.subtitle, tool.subtitleEn, tool.keywords, id].join(' '))
    return keywords.every(term => index.includes(term))
  }
  const pinned = favorite.favorites.filter(match)
  const rest = toolIds.filter(id => !pinned.includes(id) && match(id))
  function group(ids: ToolId[], saved: boolean) {
    if (!ids.length) return null
    return <section>
      <div className="group-title">
        {saved ? <Star size={18}/> : <LayoutGrid size={18}/>}
        <h2>{saved ? t('收藏置顶', 'Favorites') : query.trim() ? t('匹配工具', 'Search results')
          : pinned.length ? t('其他工具', 'More tools') : t('全部工具', 'All tools')}</h2>
        <span>{ids.length} {t('项', ids.length === 1 ? 'tool' : 'tools')}</span>
      </div>
      <div className="tool-grid">
        {ids.map(id => {
          const tool = tools[id]
          const { icon: Icon } = tool
          const title = t(tool.title, tool.titleEn)
          const subtitle = t(tool.subtitle, tool.subtitleEn)
          const badge = 'badge' in tool ? t(tool.badge, tool.badgeEn) : null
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
      <input aria-label={t('搜索工具', 'Search tools')} placeholder={t('搜索工具或关键词，如 AM、3m、107', 'Search tools, e.g. AM, horn, 3m')} value={query}
        type="search" onChange={e => setQuery(e.target.value)}/>
      {query && <button className="icon" aria-label={t('清除搜索', 'Clear search')} onClick={() => setQuery('')}><X size={18}/></button>}
    </div>
    {group(pinned, true)}
    {group(rest, false)}
    {!pinned.length && !rest.length && <div className="empty">
      <Search size={28}/><h2>{t('未找到相关工具', 'No matching tools')}</h2>
      <button className="link" onClick={() => setQuery('')}>{t('清除搜索，查看全部', 'Clear search and show all')}</button>
    </div>}
  </>
}
