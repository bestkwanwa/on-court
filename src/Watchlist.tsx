import { useEffect, useRef } from 'react'
import { ArrowLeftRight, Plus, UsersRound, X } from 'lucide-react'
import type { Player, PlayerTracking } from './types'

interface WatchlistProps {
  players: Player[]
  activeId: string
  tracking: Record<string, PlayerTracking>
  onSelect: (id: string) => void
  onRemove: (player: Player) => void
  onReplace: (player: Player) => void
  onAdd: () => void
}

function playerState(data?: PlayerTracking) {
  if (data?.error) return { label: '同步异常', className: 'error' }
  if (data?.status?.isOnCourt) return { label: '正在场上', className: 'played' }
  if (data?.game?.state === 'in' && data.status?.hasPlayed) return { label: '目前场下', className: 'benched' }
  if (data?.game?.state === 'in') return { label: '等待登场', className: 'live' }
  if (data?.status?.hasPlayed) return { label: '已出战', className: 'played' }
  if (data?.game?.state === 'pre') {
    return {
      label: new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(data.game.date)) + ' 开赛',
      className: 'scheduled',
    }
  }
  if (data?.game) return { label: '本场已结束', className: 'scheduled' }
  return { label: '等待同步', className: 'scheduled' }
}

export default function Watchlist({ players, activeId, tracking, onSelect, onRemove, onReplace, onAdd }: WatchlistProps) {
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const list = listRef.current
    const active = list?.querySelector('.watched-player.active')
    if (!list || !active) return
    const listBounds = list.getBoundingClientRect()
    const activeBounds = active.getBoundingClientRect()
    if (activeBounds.left < listBounds.left || activeBounds.right > listBounds.right) {
      list.scrollTo({ left: list.scrollLeft + activeBounds.left - listBounds.left - 4, behavior: 'smooth' })
    }
  }, [activeId, players.length])

  return (
    <section className="watchlist-bar" aria-label="我的关注球员">
      <div className="watchlist-label"><UsersRound size={18} /><div><strong>我的关注</strong><span>{players.length} / 5</span></div></div>
      <div className="watchlist-players" ref={listRef}>
        {players.map((player) => {
          const state = playerState(tracking[player.id])
          return (
            <div key={player.id} className={`watched-player ${player.id === activeId ? 'active' : ''}`}>
              <button className="watch-player-main" onClick={() => onSelect(player.id)} aria-pressed={player.id === activeId}>
                <span className="watch-avatar"><img src={player.headshot} alt="" /><i className={state.className} /></span>
                <span className="watch-player-text"><strong>{player.chineseName}</strong><small className={state.className}>{state.label}</small></span>
              </button>
              <button className="replace-watch" onClick={() => onReplace(player)} aria-label={`替换 ${player.chineseName}`} title="替换为其他球员"><ArrowLeftRight size={12} /></button>
              <button className="remove-watch" onClick={() => onRemove(player)} aria-label={`取消关注 ${player.chineseName}`} title="取消关注"><X size={13} /></button>
            </div>
          )
        })}
        {players.length < 5 && <button className="add-watch" onClick={onAdd}><Plus size={16} /><span>添加球员</span></button>}
      </div>
      <span className="watchlist-note">全部同步监测</span>
    </section>
  )
}
