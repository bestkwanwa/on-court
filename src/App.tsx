import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity as ActivityIcon,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BellRing,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronRight,
  CircleAlert,
  Clock3,
  ExternalLink,
  LayoutDashboard,
  LoaderCircle,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  UsersRound,
  Volume2,
  X,
  Zap,
} from 'lucide-react'
import {
  DEFAULT_PLAYER,
  POPULAR_QUERIES,
  getPlayerStatus,
  getRelevantGame,
  getScoreboard,
  getTeamRoster,
  getTeams,
  searchPlayers,
} from './lib/espn'
import { showLocalNotification } from './lib/notifications'
import type { Activity, Game, Player, PlayerTracking, Settings, Team } from './types'
import Watchlist from './Watchlist'

type View = 'dashboard' | 'games' | 'settings'

const MAX_SUBSCRIPTIONS = 5
const DEFAULT_SETTINGS: Settings = { notifications: false, sound: true, interval: 30 }
const PRE_GAME_WAKE_LEAD_MS = 5 * 60 * 1000
const PLAYER_ZH: Record<string, string> = {
  'Stephen Curry': '斯蒂芬·库里', 'Kevin Durant': '凯文·杜兰特', 'Luka Doncic': '卢卡·东契奇',
  'Jayson Tatum': '杰森·塔图姆', 'Victor Wembanyama': '维克托·文班亚马', 'Nikola Jokic': '尼古拉·约基奇',
}
const POPULAR_IDS: Record<string, string> = {
  'Stephen Curry': '3975', 'Kevin Durant': '3202', 'Luka Doncic': '3945274',
  'Jayson Tatum': '4065648', 'Victor Wembanyama': '5104157', 'Nikola Jokic': '3112335',
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) as T : fallback
  } catch {
    return fallback
  }
}

function formatTime(date: Date) {
  return new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(date)
}

function formatGameDate(date: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'long', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(date))
}

function countdown(date: string, now: Date) {
  const difference = +new Date(date) - +now
  if (difference <= 0) return '等待最新比赛数据'
  const hours = Math.floor(difference / 3600000)
  const minutes = Math.floor((difference % 3600000) / 60000)
  const seconds = Math.floor((difference % 60000) / 1000)
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function gameStateLabel(game: Game) {
  if (game.state === 'pre') return '未开始'
  if (game.state === 'post') return '已结束'
  return game.period > 4 ? `加时 ${game.clock}` : `第 ${game.period} 节 ${game.clock}`
}

function getPreGameWakeAt(game: Game | null): number | null {
  if (!game || game.state !== 'pre') return null
  const startAt = Date.parse(game.date)
  if (!Number.isFinite(startAt)) return null
  return startAt - PRE_GAME_WAKE_LEAD_MS
}

function isPreGameWaiting(game: Game | null, nowMs = Date.now()): boolean {
  const wakeAt = getPreGameWakeAt(game)
  return wakeAt !== null && nowMs < wakeAt
}

let sharedAudioContext: AudioContext | null = null

function getAudioContext() {
  if (!sharedAudioContext) sharedAudioContext = new window.AudioContext()
  return sharedAudioContext
}

function unlockAudio() {
  try {
    const context = getAudioContext()
    if (context.state === 'suspended') void context.resume().catch(() => undefined)
  } catch {
    return
  }
}

function playTone() {
  try {
    const context = getAudioContext()
    const startTone = () => {
      if (context.state !== 'running') return
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(660, context.currentTime)
      oscillator.frequency.setValueAtTime(880, context.currentTime + 0.16)
      gain.gain.setValueAtTime(0.0001, context.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.18, context.currentTime + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.5)
      oscillator.start()
      oscillator.stop(context.currentTime + 0.52)
      oscillator.addEventListener('ended', () => { oscillator.disconnect(); gain.disconnect() }, { once: true })
    }
    if (context.state === 'running') startTone()
    else void context.resume().then(startTone).catch(() => undefined)
  } catch {
    return
  }
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button className={`toggle ${checked ? 'is-on' : ''}`} role="switch" aria-checked={checked} aria-label={label} onClick={onChange}>
      <span />
    </button>
  )
}

function TeamLogo({ team, size = 'normal' }: { team: Game['home']; size?: 'normal' | 'small' }) {
  return <img className={`team-logo ${size === 'small' ? 'small' : ''}`} src={team.logo} alt={team.name} />
}

function GameListCard({ game, onClick }: { game: Game; onClick: () => void }) {
  return (
    <button className="game-list-card" onClick={onClick}>
      <div className="game-list-top">
        <span className={`game-state ${game.state}`}>{game.state === 'in' && <i />}{gameStateLabel(game)}</span>
        <span>{formatGameDate(game.date)}</span>
      </div>
      <div className="game-list-teams">
        <div><TeamLogo team={game.away} size="small" /><strong>{game.away.abbreviation}</strong></div>
        <div className="game-mini-score">
          {game.state === 'pre' ? <span>VS</span> : <strong>{game.away.score} : {game.home.score}</strong>}
        </div>
        <div><TeamLogo team={game.home} size="small" /><strong>{game.home.abbreviation}</strong></div>
      </div>
      <div className="game-list-bottom"><span>{game.away.name} vs {game.home.name}</span><ChevronRight size={16} /></div>
    </button>
  )
}

interface SearchModalProps {
  onClose: () => void
  onSelect: (player: Player) => void
  onReplace: (targetId: string, player: Player) => void
  selectedId: string
  subscribedPlayers: Player[]
  replaceTarget: Player | null
}

function SearchModal({ onClose, onSelect, onReplace, selectedId, subscribedPlayers, replaceTarget }: SearchModalProps) {
  const followedIds = subscribedPlayers.map((item) => item.id)
  const limitReached = subscribedPlayers.length >= MAX_SUBSCRIPTIONS
  const [pendingReplacement, setPendingReplacement] = useState<Player | null>(null)
  const [mode, setMode] = useState<'search' | 'teams'>('search')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Player[]>([])
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState('')
  const [teams, setTeams] = useState<Team[]>([])
  const [teamsLoading, setTeamsLoading] = useState(false)
  const [selectedTeam, setSelectedTeam] = useState<Team | null>(null)
  const [roster, setRoster] = useState<Player[]>([])
  const [rosterLoading, setRosterLoading] = useState(false)
  const [teamError, setTeamError] = useState('')
  const requestRef = useRef(0)
  const rosterRequestRef = useRef(0)

  useEffect(() => {
    if (mode !== 'search' || !query.trim()) {
      setResults([])
      setSearching(false)
      setError('')
      return
    }
    const requestId = ++requestRef.current
    setSearching(true)
    setError('')
    const timer = window.setTimeout(async () => {
      try {
        const players = await searchPlayers(query)
        if (requestId !== requestRef.current) return
        setResults(players)
        if (!players.length) setError('没有找到相关 NBA 球员，试试完整英文名。')
      } catch {
        if (requestId === requestRef.current) setError('搜索暂时不可用，请检查网络后重试。')
      } finally {
        if (requestId === requestRef.current) setSearching(false)
      }
    }, 350)
    return () => window.clearTimeout(timer)
  }, [mode, query])

  const loadTeams = useCallback(async () => {
    setTeamsLoading(true)
    setTeamError('')
    try {
      setTeams(await getTeams())
    } catch {
      setTeamError('球队列表加载失败，请稍后重试。')
    } finally {
      setTeamsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (mode === 'teams' && !teams.length && !teamsLoading && !teamError) void loadTeams()
  }, [loadTeams, mode, teamError, teams.length, teamsLoading])

  const openTeam = async (team: Team) => {
    const requestId = ++rosterRequestRef.current
    setSelectedTeam(team)
    setRoster([])
    setRosterLoading(true)
    setTeamError('')
    try {
      const players = await getTeamRoster(team)
      if (requestId === rosterRequestRef.current) setRoster(players)
    } catch {
      if (requestId === rosterRequestRef.current) setTeamError('阵容加载失败，请检查网络后重试。')
    } finally {
      if (requestId === rosterRequestRef.current) setRosterLoading(false)
    }
  }

  const choosePlayer = (chosenPlayer: Player) => {
    const isFollowed = followedIds.includes(chosenPlayer.id)
    if (replaceTarget) {
      if (!isFollowed) onReplace(replaceTarget.id, chosenPlayer)
      return
    }
    if (limitReached && !isFollowed) {
      setPendingReplacement(chosenPlayer)
      return
    }
    onSelect(chosenPlayer)
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="search-modal" role="dialog" aria-modal="true" aria-label="选择 NBA 球员">
        <div className="modal-heading">
          <div><span className="eyebrow">PLAYER SELECTOR</span><h2>{pendingReplacement ? '选择替换对象' : replaceTarget ? `替换 ${replaceTarget.chineseName}` : '你想关注谁？'}</h2></div>
          <button className="icon-button" onClick={onClose} aria-label="关闭球员选择"><X size={20} /></button>
        </div>
        <div className="selector-tabs" role="tablist" aria-label="球员选择方式">
          <button role="tab" aria-selected={mode === 'search'} className={mode === 'search' ? 'active' : ''} onClick={() => setMode('search')}><Search size={16} />搜索球员</button>
          <button role="tab" aria-selected={mode === 'teams'} className={mode === 'teams' ? 'active' : ''} onClick={() => setMode('teams')}><UsersRound size={17} />按球队选择</button>
        </div>
        {replaceTarget && <div className="subscription-limit replacement"><ArrowRight size={15} /><span>选择一位尚未订阅的球员，替换 {replaceTarget.chineseName}。已订阅球员不可重复选择。</span></div>}
        {!replaceTarget && limitReached && <div className="subscription-limit"><CircleAlert size={15} /><span>已关注 5 位球员。选择新球员后，可指定替换其中一位；点击已关注球员仍只是切换查看。</span></div>}

        {mode === 'search' ? (
          <div className="selector-panel">
            <label className="search-field">
              {searching ? <LoaderCircle className="spin" size={21} /> : <Search size={21} />}
              <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索球员，如：库里 / Stephen Curry" />
              {query && <button onClick={() => setQuery('')} aria-label="清空搜索"><X size={16} /></button>}
            </label>
            {!query && (
              <div className="popular-searches">
                <span>热门球员</span>
                <div className="popular-grid">
                  {POPULAR_QUERIES.map((name) => (
                    <button key={name} onClick={() => setQuery(name)}>
                      <img src={`https://a.espncdn.com/i/headshots/nba/players/full/${POPULAR_IDS[name]}.png`} alt="" />
                      <span><strong>{PLAYER_ZH[name]}</strong><small>{name}</small></span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {error && <div className="search-empty"><CircleAlert size={24} /><p>{error}</p></div>}
            {!!results.length && (
              <div className="search-results">
                <span className="result-count">找到 {results.length} 位球员</span>
                {results.map((result) => {
                  const isFollowed = followedIds.includes(result.id)
                  const isDisabled = Boolean(replaceTarget && isFollowed)
                  return (
                    <button key={result.id} className="player-result" onClick={() => choosePlayer(result)} disabled={isDisabled}>
                      <div className="result-avatar"><img src={result.headshot} alt="" /></div>
                      <div><strong>{result.chineseName}</strong><span>{result.name}</span></div>
                      <div className="result-team"><img src={result.team.logo} alt="" /><span>{isFollowed ? '已关注 · ' : ''}{result.team.name} · {result.position}</span></div>
                      {isDisabled ? <span className="limit-label">已订阅</span> : !isFollowed && (limitReached || replaceTarget) ? <span className="limit-label">替换</span> : <ChevronRight size={18} />}
                    </button>
                  )
                })}
              </div>
            )}
            <p className="search-hint">支持中文球星名、常用昵称及英文姓名</p>
          </div>
        ) : (
          <div className="selector-panel team-selector">
            {!selectedTeam ? (
              <>
                <div className="team-browser-heading"><span>选择球队</span><small>{teams.length ? `${teams.length} 支球队` : '正在获取球队'} · 点击查看阵容</small></div>
                {teamsLoading && <div className="roster-loading"><LoaderCircle className="spin" size={25} /><span>正在加载 NBA 球队…</span></div>}
                {teamError && <div className="search-empty"><CircleAlert size={24} /><p>{teamError}</p><button className="retry-button" onClick={() => void loadTeams()}>重新加载</button></div>}
                <div className="team-picker-grid">
                  {teams.map((team) => (
                    <button key={team.id} className="team-picker" onClick={() => void openTeam(team)}>
                      <img src={team.logo} alt="" loading="lazy" />
                      <span><strong>{team.name}</strong><small>{team.displayName}</small></span>
                      <ChevronRight size={15} />
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="roster-header">
                  <button className="back-to-teams" onClick={() => { rosterRequestRef.current += 1; setSelectedTeam(null); setTeamError('') }}><ArrowLeft size={16} />全部球队</button>
                  <div className="roster-team"><img src={selectedTeam.logo} alt="" /><div><strong>{selectedTeam.name}</strong><span>{selectedTeam.displayName}</span></div></div>
                  <span className="roster-count">{roster.length ? `${roster.length} 人` : '球队阵容'}</span>
                </div>
                {rosterLoading && <div className="roster-loading"><LoaderCircle className="spin" size={25} /><span>正在加载球队阵容…</span></div>}
                {teamError && <div className="search-empty"><CircleAlert size={24} /><p>{teamError}</p><button className="retry-button" onClick={() => void openTeam(selectedTeam)}>重新加载</button></div>}
                {!rosterLoading && !teamError && (
                  <div className="roster-grid">
                    {roster.map((rosterPlayer) => {
                      const isSelected = rosterPlayer.id === selectedId
                      const isFollowed = followedIds.includes(rosterPlayer.id)
                      const isDisabled = Boolean(replaceTarget && isFollowed)
                      const actionLabel = isDisabled ? '已订阅' : replaceTarget || (limitReached && !isFollowed) ? '替换' : isSelected ? '正在关注' : isFollowed ? '已关注' : '关注'
                      return (
                        <button key={rosterPlayer.id} className={`roster-player ${isFollowed ? 'selected' : ''}`} onClick={() => choosePlayer(rosterPlayer)} disabled={isDisabled}>
                          <div className="roster-avatar"><img src={rosterPlayer.headshot} alt="" loading="lazy" /></div>
                          <div className="roster-player-info"><strong>{rosterPlayer.chineseName}</strong><span>{rosterPlayer.name}</span><small>#{rosterPlayer.jersey} · {rosterPlayer.position}</small></div>
                          <span className="follow-action">{isFollowed ? <Check size={14} /> : <Bell size={14} />}{actionLabel}</span>
                        </button>
                      )
                    })}
                  </div>
                )}
                <p className="search-hint">点击球员即可开始监测 · 阵容数据来自 ESPN</p>
              </>
            )}
          </div>
        )}
        {pendingReplacement && (
          <div className="replacement-panel">
            <button className="back-to-teams" onClick={() => setPendingReplacement(null)}><ArrowLeft size={16} />返回选择球员</button>
            <div className="replacement-player-preview">
              <img src={pendingReplacement.headshot} alt="" />
              <div><span>新关注球员</span><strong>{pendingReplacement.chineseName}</strong><small>{pendingReplacement.name} · {pendingReplacement.team.name}</small></div>
            </div>
            <h3>要替换哪一位已关注球员？</h3>
            <p>替换后，原球员将停止监测；其他关注球员和提醒设置保持不变。</p>
            <div className="replacement-options">
              {subscribedPlayers.map((subscribedPlayer) => (
                <button key={subscribedPlayer.id} onClick={() => onReplace(subscribedPlayer.id, pendingReplacement)}>
                  <img src={subscribedPlayer.headshot} alt="" />
                  <span><strong>{subscribedPlayer.chineseName}</strong><small>{subscribedPlayer.team.name} · #{subscribedPlayer.jersey}</small></span>
                  <ArrowRight size={16} />
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

interface SettingsCardProps {
  settings: Settings
  monitoring: boolean
  onNotifications: () => void
  onSound: () => void
  onInterval: (interval: number) => void
  onTest: () => void
}

function SettingsCard({ settings, monitoring, onNotifications, onSound, onInterval, onTest }: SettingsCardProps) {
  return (
    <section className="card settings-card">
      <div className="card-heading"><div><span className="eyebrow">PREFERENCES</span><h3>提醒设置</h3></div><Settings2 size={19} /></div>
      <div className="setting-row">
        <div className="setting-icon"><Bell size={18} /></div>
        <div><strong>浏览器通知</strong><span>{settings.notifications ? '已允许桌面通知' : '上场时推送桌面通知'}</span></div>
        <Toggle checked={settings.notifications} onChange={onNotifications} label="浏览器通知" />
      </div>
      <div className="setting-row">
        <div className="setting-icon"><Volume2 size={18} /></div>
        <div><strong>提示音</strong><span>收到上场提醒时播放</span></div>
        <Toggle checked={settings.sound} onChange={onSound} label="提示音" />
      </div>
      <div className="setting-row refresh-setting">
        <div className="setting-icon"><RefreshCw size={18} /></div>
        <div><strong>刷新频率</strong><span>{monitoring ? '自动获取最新比赛数据' : '开启监测后自动刷新'}</span></div>
        <select value={settings.interval} onChange={(event) => onInterval(Number(event.target.value))} aria-label="刷新频率">
          <option value={15}>15 秒</option><option value={30}>30 秒</option><option value={60}>60 秒</option>
        </select>
      </div>
      <button className="test-alert" onClick={onTest}><Zap size={16} />发送测试提醒<ArrowUpRight size={15} /></button>
      <p className="settings-note"><ShieldCheck size={14} />提醒记录保存在本机。提示音需至少点击页面一次；可添加到主屏幕。请保持应用运行，锁屏、系统清理或长时间后台可能暂停提醒。</p>
    </section>
  )
}

export default function App() {
  const [subscriptions, setSubscriptions] = useState<Player[]>(() => {
    const saved = readStorage<Player[]>('oncourt:subscriptions', [])
    const initial = Array.isArray(saved) && saved.length ? saved : [readStorage('oncourt:player', DEFAULT_PLAYER)]
    return initial.slice(0, MAX_SUBSCRIPTIONS)
  })
  const [activePlayerId, setActivePlayerId] = useState(() => localStorage.getItem('oncourt:active-player') || subscriptions[0].id)
  const [settings, setSettings] = useState<Settings>(() => ({ ...DEFAULT_SETTINGS, ...readStorage('oncourt:settings', DEFAULT_SETTINGS) }))
  const [view, setView] = useState<View>('dashboard')
  const [tracking, setTracking] = useState<Record<string, PlayerTracking>>({})
  const [games, setGames] = useState<Game[]>([])
  const [activities, setActivities] = useState<Activity[]>(() => {
    const saved = readStorage<(Omit<Activity, 'time'> & { time: string })[]>('oncourt:activities', [])
    if (Array.isArray(saved) && saved.length) return saved.map((item) => ({ ...item, time: new Date(item.time) }))
    return [{ id: 'start', type: 'monitor', title: '监测已开启', detail: `正在同步关注 ${subscriptions.length} 位球员`, time: new Date() }]
  })
  const [monitoring, setMonitoring] = useState(true)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [lastSync, setLastSync] = useState<Date | null>(null)
  const [now, setNow] = useState(new Date())
  const [searchOpen, setSearchOpen] = useState(false)
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null)
  const [previewGame, setPreviewGame] = useState<Game | null>(null)
  const [toast, setToast] = useState('')
  const requestRef = useRef(0)
  const trackingRef = useRef<Record<string, PlayerTracking>>({})
  const prevStandbyRef = useRef(false)
  const lastRefreshStartedRef = useRef(0)
  const onCourtStateRef = useRef<Record<string, boolean>>(readStorage('oncourt:on-court-states', {}))
  const player = subscriptions.find((item) => item.id === activePlayerId) || subscriptions[0]
  const replaceTarget = subscriptions.find((item) => item.id === replaceTargetId) || null
  const currentTracking = tracking[player.id]
  const game = currentTracking?.game || null
  const status = currentTracking?.status || null
  const dataError = error || currentTracking?.error || ''
  const subscriptionIds = subscriptions.map((item) => item.id).join(',')

  const addActivity = useCallback((type: Activity['type'], title: string, detail: string) => {
    setActivities((current) => [{ id: `${Date.now()}-${Math.random()}`, type, title, detail, time: new Date() }, ...current].slice(0, 8))
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!settings.sound) return
    const unlock = () => unlockAudio()
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [settings.sound])

  useEffect(() => {
    localStorage.setItem('oncourt:activities', JSON.stringify(activities))
  }, [activities])

  useEffect(() => {
    localStorage.setItem('oncourt:subscriptions', JSON.stringify(subscriptions))
    localStorage.setItem('oncourt:player', JSON.stringify(player))
    localStorage.setItem('oncourt:active-player', player.id)
  }, [player, subscriptions])

  useEffect(() => {
    let active = true
    subscriptions.forEach((subscription) => {
      searchPlayers(subscription.name).then((results) => {
        const latest = results.find((result) => result.id === subscription.id)
        if (!active || !latest) return
        setSubscriptions((current) => {
          const existing = current.find((item) => item.id === latest.id)
          if (!existing || (existing.team.id === latest.team.id && existing.jersey === latest.jersey)) return current
          return current.map((item) => item.id === latest.id ? latest : item)
        })
      }).catch(() => undefined)
    })
    return () => { active = false }
  }, [subscriptionIds])

  useEffect(() => {
    localStorage.setItem('oncourt:settings', JSON.stringify(settings))
  }, [settings])

  const refresh = useCallback(async (options?: { showLoader?: boolean; force?: boolean }) => {
    const showLoader = options?.showLoader ?? false
    const force = options?.force ?? false
    const requestId = ++requestRef.current
    lastRefreshStartedRef.current = Date.now()
    if (showLoader) setLoading(true)
    else setRefreshing(true)
    setError('')
    try {
      const nowMs = Date.now()
      const scoreboard = await getScoreboard()
      const results: { id: string; data?: PlayerTracking; error?: string }[] = await Promise.all(subscriptions.map(async (subscription) => {
        try {
          const cached = trackingRef.current[subscription.id]
          const matchesTeam = Boolean(
            cached?.game && (cached.game.home.id === subscription.team.id || cached.game.away.id === subscription.team.id),
          )
          if (!force && cached && !cached.error && matchesTeam && isPreGameWaiting(cached.game, nowMs)) {
            const teamOnBoard = scoreboard.find(
              (item) => item.home.id === subscription.team.id || item.away.id === subscription.team.id,
            )
            const canReuseCached = !teamOnBoard
              || (teamOnBoard.id === cached.game!.id && isPreGameWaiting(teamOnBoard, nowMs))
            if (canReuseCached) {
              return {
                id: subscription.id,
                data: {
                  game: teamOnBoard || cached.game,
                  status: cached.status,
                  error: '',
                },
              }
            }
          }
          const relevantGame = await getRelevantGame(subscription, scoreboard)
          const playerStatus = relevantGame ? await getPlayerStatus(relevantGame, subscription.id) : null
          return { id: subscription.id, data: { game: relevantGame, status: playerStatus, error: '' } }
        } catch (cause) {
          return { id: subscription.id, error: cause instanceof Error ? cause.message : '数据同步失败' }
        }
      }))
      if (requestId !== requestRef.current) return
      setGames(scoreboard)
      const nextTracking: Record<string, PlayerTracking> = {}
      results.forEach((result) => {
        const previous = trackingRef.current[result.id]
        nextTracking[result.id] = result.data || {
          game: previous?.game || null,
          status: previous?.status || null,
          error: result.error || '数据同步失败',
        }
      })
      trackingRef.current = nextTracking
      setTracking(nextTracking)
      setLastSync(new Date())
    } catch (cause) {
      if (requestId !== requestRef.current) return
      setError(cause instanceof Error ? cause.message : '数据同步失败，请稍后重试')
    } finally {
      if (requestId === requestRef.current) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }, [subscriptions])

  const hasSynced = lastSync !== null
  const preGameWakeAt = (() => {
    if (error || !hasSynced || !subscriptions.length) return null
    let earliestWakeAt: number | null = null
    for (const subscription of subscriptions) {
      const entry = tracking[subscription.id]
      if (!entry || entry.error) return null
      const wakeAt = getPreGameWakeAt(entry.game)
      if (wakeAt === null) return null
      if (earliestWakeAt === null || wakeAt < earliestWakeAt) earliestWakeAt = wakeAt
    }
    return earliestWakeAt
  })()
  const isPreGameStandby = preGameWakeAt !== null && +now < preGameWakeAt

  useEffect(() => {
    void refresh({ showLoader: true })
  }, [refresh])

  useEffect(() => {
    const wasStandby = prevStandbyRef.current
    prevStandbyRef.current = isPreGameStandby

    if (!monitoring || (!hasSynced && !error) || isPreGameStandby) return

    if (wasStandby && preGameWakeAt !== null) void refresh()
    const timer = window.setInterval(() => void refresh(), settings.interval * 1000)
    return () => window.clearInterval(timer)
  }, [error, hasSynced, isPreGameStandby, monitoring, preGameWakeAt, refresh, settings.interval])

  useEffect(() => {
    const maybeRefreshOnReturn = () => {
      if (!monitoring) return
      const nowMs = Date.now()
      if (preGameWakeAt !== null && nowMs < preGameWakeAt) return
      if (isPreGameStandby) {
        setNow(new Date(nowMs))
        return
      }
      if (nowMs - lastRefreshStartedRef.current < 2000) return
      void refresh()
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') maybeRefreshOnReturn()
    }
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) maybeRefreshOnReturn()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pageshow', onPageShow)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pageshow', onPageShow)
    }
  }, [isPreGameStandby, monitoring, preGameWakeAt, refresh])

  const sendNotification = useCallback(async (title: string, body: string, options: { playerId: string; gameId?: string }) => {
    let delivered = false
    if (settings.notifications && 'Notification' in window && Notification.permission === 'granted') {
      delivered = await showLocalNotification(title, {
        body,
        tag: `oncourt-${options.playerId}-${options.gameId}-${Date.now()}`,
      })
      if (!delivered) setToast('系统通知不可用，已改为页面内提醒')
    }
    if (settings.sound) playTone()
    return delivered
  }, [settings])

  useEffect(() => {
    const previousStates = onCourtStateRef.current
    const nextStates = { ...previousStates }
    subscriptions.forEach((subscription) => {
      const tracked = tracking[subscription.id]
      const trackedGame = tracked?.game
      if (!trackedGame || !tracked?.status) return
      const stateKey = `${subscription.id}:${trackedGame.id}`
      const isCurrentlyOnCourt = tracked.status.isOnCourt
      if (monitoring && isCurrentlyOnCourt && !previousStates[stateKey]) {
        void sendNotification('正在场上！', `${subscription.chineseName} 正在 ${trackedGame.away.abbreviation} vs ${trackedGame.home.abbreviation} 的比赛中出场。`, { playerId: subscription.id, gameId: trackedGame.id })
        setToast(`${subscription.chineseName} 现在正在场上`)
        addActivity('alert', '上场提醒已发送', `${subscription.chineseName} · ${trackedGame.away.abbreviation} vs ${trackedGame.home.abbreviation}`)
      }
      nextStates[stateKey] = isCurrentlyOnCourt
    })
    onCourtStateRef.current = nextStates
    localStorage.setItem('oncourt:on-court-states', JSON.stringify(nextStates))
  }, [addActivity, monitoring, sendNotification, subscriptions, tracking])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 4000)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setReplaceTargetId(null)
        setSearchOpen(true)
      }
      if (event.key === 'Escape') {
        setSearchOpen(false)
        setReplaceTargetId(null)
        setPreviewGame(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const closePlayerSelector = () => {
    setSearchOpen(false)
    setReplaceTargetId(null)
  }

  const selectPlayer = (nextPlayer: Player) => {
    const alreadyFollowing = subscriptions.some((item) => item.id === nextPlayer.id)
    if (!alreadyFollowing && subscriptions.length >= MAX_SUBSCRIPTIONS) {
      setToast('请选择一位现有关注球员进行替换')
      return
    }
    if (!alreadyFollowing) setSubscriptions((current) => [...current, nextPlayer])
    setActivePlayerId(nextPlayer.id)
    closePlayerSelector()
    setView('dashboard')
    setMonitoring(true)
    setToast(alreadyFollowing ? `已切换至 ${nextPlayer.chineseName}` : `已添加关注 ${nextPlayer.chineseName}`)
    addActivity('monitor', alreadyFollowing ? '切换关注球员' : '添加关注球员', nextPlayer.chineseName)
  }

  const replacePlayer = (targetId: string, nextPlayer: Player) => {
    const target = subscriptions.find((item) => item.id === targetId)
    if (!target) return
    if (subscriptions.some((item) => item.id === nextPlayer.id)) {
      setToast('该球员已在关注列表中，请选择其他球员')
      return
    }
    setSubscriptions((current) => current.map((item) => item.id === targetId ? nextPlayer : item))
    setActivePlayerId(nextPlayer.id)
    closePlayerSelector()
    setView('dashboard')
    setMonitoring(true)
    setToast(`已将 ${target.chineseName} 替换为 ${nextPlayer.chineseName}`)
    addActivity('monitor', '替换关注球员', `${target.chineseName} → ${nextPlayer.chineseName}`)
  }

  const removePlayer = (playerToRemove: Player) => {
    if (subscriptions.length === 1) {
      setToast('至少保留一位关注球员')
      return
    }
    const remaining = subscriptions.filter((item) => item.id !== playerToRemove.id)
    setSubscriptions(remaining)
    if (activePlayerId === playerToRemove.id) setActivePlayerId(remaining[0].id)
    setToast(`已取消关注 ${playerToRemove.chineseName}`)
    addActivity('monitor', '取消关注球员', playerToRemove.chineseName)
  }

  const toggleNotifications = async () => {
    if (settings.notifications) {
      setSettings((current) => ({ ...current, notifications: false }))
      return
    }
    if (!('Notification' in window)) {
      setToast('当前浏览器不支持桌面通知')
      return
    }
    const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
    if (permission === 'granted') {
      setSettings((current) => ({ ...current, notifications: true }))
      setToast('浏览器通知已开启')
    } else {
      setToast('通知权限未开启，可在浏览器网站设置中修改')
    }
  }

  const testNotification = () => {
    if (!('Notification' in window) || Notification.permission !== 'granted') {
      setToast('请先开启浏览器通知')
      return
    }
    void showLocalNotification('On Court 测试提醒', {
      body: `设置成功！你关注的 ${subscriptions.length} 位球员上场时会这样提醒你。`,
      tag: 'oncourt-test',
    }).then((delivered) => {
      if (!delivered) {
        setToast('系统通知不可用，请检查浏览器通知权限')
        return
      }
      if (settings.sound) playTone()
      setToast('测试提醒已发送')
      addActivity('alert', '测试提醒已发送', '系统通知已触发')
    })
  }

  const isCurrentGameWaiting = !dataError && isPreGameWaiting(game, +now)
  const nextRefresh = lastSync && monitoring && !isPreGameStandby
    ? Math.max(0, settings.interval - Math.floor((+now - +lastSync) / 1000))
    : null
  const liveGames = games.filter((item) => item.state === 'in')
  const dashboardGames = liveGames.filter((item) => item.id !== game?.id)
  const isOnCourt = Boolean(status?.isOnCourt)
  const isPlayed = Boolean(status?.hasPlayed)
  const statusKind = loading ? 'loading' : isOnCourt ? 'played' : game?.state === 'in' ? 'waiting' : 'idle'
  const statusTitle = loading ? '正在同步数据'
    : !game ? '近期暂无比赛'
      : game.state === 'pre' ? '等待开赛'
        : isOnCourt ? '正在场上'
          : game.state === 'in' && isPlayed ? '目前不在场上'
            : isPlayed ? '本场已出战'
              : status?.didNotPlay ? '本场未上场'
                : game.state === 'in' ? '尚未登场' : '未检测到出场记录'
  const statusDescription = loading ? '正在获取最新比赛与球员数据…'
    : !game ? '没有找到该球员的近期赛程，请稍后再来看看。'
      : game.state === 'pre'
        ? isCurrentGameWaiting
          ? `${formatGameDate(game.date)} 开赛，开赛前 5 分钟自动开始刷新。`
          : `${formatGameDate(game.date)} 开赛，监测已就绪。`
        : isOnCourt ? `${player.chineseName} 当前正在场上比赛，实时数据持续更新中。`
          : game.state === 'in' && isPlayed ? `${player.chineseName} 本场已经登场，目前不在场上；回到场上后状态会自动更新。`
            : isPlayed ? `${player.chineseName} 已在本场比赛中登场。`
              : status?.didNotPlay ? `本场状态为 DNP${status.reason ? ` · ${status.reason}` : ''}`
                : game.state === 'in' ? '比赛已经开始，球员进入当前场上阵容时会立即提醒你。' : '本场比赛未找到有效的出场时间记录。'

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => setView('dashboard')} aria-label="On Court 首页">
          <span className="brand-mark"><svg viewBox="0 0 40 40" aria-hidden="true"><rect x="7" y="8" width="26" height="24" rx="3" /><path d="M20 8v24M7 14c6 0 6 12 0 12M33 14c-6 0-6 12 0 12" /><circle cx="20" cy="20" r="4.5" /></svg></span>
          <span>ON COURT<small>NBA LIVE ALERTS</small></span>
        </button>
        <nav className="main-nav" aria-label="主导航">
          <span className="nav-label">工作台</span>
          <button className={view === 'dashboard' ? 'active' : ''} onClick={() => setView('dashboard')}><LayoutDashboard size={19} /><span>监测面板</span><i /></button>
          <button className={view === 'games' ? 'active' : ''} onClick={() => setView('games')}><CalendarDays size={19} /><span>今日比赛</span><em>{games.length || '—'}</em><i /></button>
          <button className={view === 'settings' ? 'active' : ''} onClick={() => setView('settings')}><Settings2 size={19} /><span>提醒设置</span><i /></button>
        </nav>
        <div className="sidebar-tip">
          <div><Zap size={17} /><span>不错过每次登场</span></div>
          <p>选择你的球星，上场瞬间第一时间知道。</p>
          <button onClick={() => setSearchOpen(true)}>添加关注<ArrowRight size={15} /></button>
        </div>
        <div className="source-status"><span className={error ? 'offline' : ''} /><div><strong>{error ? '数据连接受阻' : '数据服务正常'}</strong><small>ESPN · 实时比赛数据</small></div></div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="page-title">
            <span className="mobile-brand">ON COURT</span>
            <h1>{view === 'dashboard' ? '球员上场监测' : view === 'games' ? '今日比赛' : '提醒设置'}</h1>
            <p>{view === 'dashboard' ? '每一次登场，都不会错过。' : view === 'games' ? '掌握今日 NBA 赛场动态' : '用你喜欢的方式接收提醒'}</p>
          </div>
          <div className="topbar-actions">
            <button className="global-search" onClick={() => setSearchOpen(true)}><Search size={18} /><span>搜索 NBA 球员…</span><kbd>⌘ K</kbd></button>
            <button className="icon-button notification-button" onClick={() => setView('settings')} aria-label="提醒设置"><Bell size={20} />{settings.notifications && <i />}</button>
          </div>
        </header>

        {view === 'dashboard' && (
          <div className="dashboard-view">
            <section className="hero-grid">
              <div className="player-hero">
                <div className="court-lines" />
                <div className="player-info">
                  <div className="hero-topline"><span className={`monitor-badge ${monitoring ? '' : 'paused'}`}><i />{monitoring ? (isPreGameStandby ? '开赛自动监测' : '实时监测中') : '监测已暂停'}</span><span>#{player.jersey} · {player.position}</span></div>
                  <div className="player-name"><span>{player.team.abbreviation} · {player.position}</span><h2>{player.chineseName}</h2><p>{player.name}</p></div>
                  <div className="player-meta"><img src={player.team.logo} alt="" /><span>{player.team.name}</span><i /><span>{player.team.displayName}</span></div>
                  <button className="switch-player" onClick={() => setSearchOpen(true)}><Search size={15} />切换球员<ChevronRight size={15} /></button>
                </div>
                <div className="player-portrait"><span className="jersey-watermark">{player.jersey}</span><img src={player.headshot} alt={player.name} /></div>
              </div>

              <section className="card matchup-card">
                <div className="card-heading"><div><span className="eyebrow">MATCHUP</span><h3>{game?.state === 'post' ? '最近一场' : '本场比赛'}</h3></div><div className="matchup-heading-meta">{game && <span className={`game-state ${game.state}`}>{game.state === 'in' && <i />}{gameStateLabel(game)}</span>}<span className={`score-sync-status ${refreshing ? 'syncing' : ''}`} title={!monitoring ? '自动更新已暂停' : isCurrentGameWaiting ? '比赛未开始，开赛前 5 分钟自动恢复更新' : nextRefresh !== null ? `${nextRefresh} 秒后自动更新` : '等待更新'}><RefreshCw size={10} className={refreshing ? 'spin' : ''} />{refreshing ? '更新中' : lastSync ? `更新于 ${formatTime(lastSync)}` : '等待更新'}</span></div></div>
                {loading && !game ? <div className="matchup-loading"><LoaderCircle className="spin" size={26} /><span>正在匹配赛程</span></div> : game ? (
                  <>
                    <div className="matchup-teams">
                      <div><TeamLogo team={game.away} /><strong>{game.away.abbreviation}</strong><span>{game.away.name}</span></div>
                      <div className="matchup-score">{game.state === 'pre' ? <><strong>VS</strong><span>常规赛</span></> : <><strong>{game.away.score}<i>:</i>{game.home.score}</strong><span>{game.state === 'post' ? '最终比分' : '实时比分'}</span></>}</div>
                      <div><TeamLogo team={game.home} /><strong>{game.home.abbreviation}</strong><span>{game.home.name}</span></div>
                    </div>
                    <div className="matchup-time"><Clock3 size={15} /><span>{formatGameDate(game.date)}</span></div>
                    <button className="matchup-link" onClick={() => setPreviewGame(game)}>查看比赛详情<ArrowUpRight size={15} /></button>
                  </>
                ) : <div className="matchup-loading"><CalendarDays size={26} /><span>暂无近期赛程</span></div>}
              </section>
            </section>

            <Watchlist
              players={subscriptions}
              activeId={player.id}
              tracking={tracking}
              onSelect={(id) => setActivePlayerId(id)}
              onRemove={removePlayer}
              onReplace={(target) => { setReplaceTargetId(target.id); setSearchOpen(true) }}
              onAdd={() => { setReplaceTargetId(null); setSearchOpen(true) }}
            />

            <div className="content-grid">
              <div className="primary-column">
                <section className={`card live-status-card ${statusKind}`}>
                  <div className="card-heading">
                    <div><span className="eyebrow">LIVE STATUS</span><h3>实时上场状态</h3></div>
                    <div className="sync-controls">
                      {!refreshing && monitoring && (
                        isCurrentGameWaiting
                          ? <span>开赛前自动刷新</span>
                          : nextRefresh !== null && <span>{nextRefresh}s 后刷新</span>
                      )}
                      <button className="icon-button" onClick={() => void refresh({ force: true })} disabled={refreshing || loading} aria-label="立即刷新"><RefreshCw size={17} className={refreshing ? 'spin' : ''} /></button>
                    </div>
                  </div>
                  {dataError && <div className="error-banner"><CircleAlert size={16} />{dataError}<button onClick={() => void refresh({ force: true })}>重试</button></div>}
                  <div className="status-display">
                    <div className={`status-orb ${statusKind}`}>
                      {loading ? <LoaderCircle className="spin" size={30} /> : isOnCourt ? <CheckCheck size={34} /> : game?.state === 'in' ? <Radio size={32} /> : isPlayed ? <CheckCheck size={31} /> : <Clock3 size={31} />}
                      {monitoring && !loading && <i />}
                    </div>
                    <span className="status-kicker">{game ? `${game.away.abbreviation} @ ${game.home.abbreviation}` : 'ON COURT TRACKER'}</span>
                    <h2>{statusTitle}</h2>
                    <p>{statusDescription}</p>
                    {game?.state === 'pre' && <div className="game-countdown"><span>距离开赛</span><strong>{countdown(game.date, now)}</strong></div>}
                  </div>
                  <div className="stats-grid">
                    {[['MIN', status?.stats.minutes, '出场时间'], ['PTS', status?.stats.points, '得分'], ['REB', status?.stats.rebounds, '篮板'], ['AST', status?.stats.assists, '助攻']].map(([label, value, name]) => (
                      <div key={label}><span>{label}</span><strong>{status?.hasPlayed ? value : '—'}</strong><small>{name}</small></div>
                    ))}
                  </div>
                  <div className="monitor-footer">
                    <div className="monitor-steps">
                      <span className={game ? 'done' : ''}><i>{game ? <Check size={11} /> : '1'}</i>比赛已匹配</span><b />
                      <span className={isOnCourt ? 'done' : ''}><i>{isOnCourt ? <Check size={11} /> : '2'}</i>当前在场上</span><b />
                      <span className={isOnCourt && monitoring ? 'done' : ''}><i>{isOnCourt && monitoring ? <Check size={11} /> : '3'}</i>发送提醒</span>
                    </div>
                    <button className={`monitor-toggle ${monitoring ? 'active' : ''}`} onClick={() => setMonitoring((current) => !current)}>{monitoring ? <Pause size={15} /> : <Play size={15} />}{monitoring ? '暂停监测' : '开启监测'}</button>
                  </div>
                </section>

                <section className="today-section">
                  <div className="section-heading"><div><span className="eyebrow">OTHER LIVE GAMES{dashboardGames.length ? ` · ${dashboardGames.length} LIVE` : ''}</span><h3>今日比赛</h3></div><button onClick={() => setView('games')}>查看全部<ArrowRight size={15} /></button></div>
                  {dashboardGames.length ? <div className="games-strip">{dashboardGames.map((item) => <GameListCard key={item.id} game={item} onClick={() => setPreviewGame(item)} />)}</div> : <div className="empty-games">{loading ? <LoaderCircle className="spin" size={22} /> : <CalendarDays size={22} />}当前暂无其他进行中的比赛，可查看全部赛程</div>}
                </section>
              </div>

              <div className="secondary-column">
                <SettingsCard settings={settings} monitoring={monitoring} onNotifications={() => void toggleNotifications()} onSound={() => setSettings((current) => ({ ...current, sound: !current.sound }))} onInterval={(interval) => setSettings((current) => ({ ...current, interval }))} onTest={testNotification} />
                <section className="card activity-card">
                  <div className="card-heading"><div><span className="eyebrow">ACTIVITY</span><h3>监测动态</h3></div><ActivityIcon size={19} /></div>
                  <div className="activity-list">
                    {activities.map((item) => (
                      <div className={`activity-item ${item.type}`} key={item.id}>
                        <div className="activity-dot">{item.type === 'alert' ? <BellRing size={14} /> : item.type === 'monitor' ? <Radio size={14} /> : <Check size={14} />}</div>
                        <div><strong>{item.title}</strong><span>{item.detail}</span><small>{formatTime(item.time)}</small></div>
                      </div>
                    ))}
                  </div>
                  <div className="last-sync"><span className={error ? 'offline' : ''} />{lastSync ? `最近同步 ${formatTime(lastSync)}` : '等待首次同步'}</div>
                </section>
              </div>
            </div>
          </div>
        )}

        {view === 'games' && (
          <section className="games-view">
            <div className="view-banner"><div><span className="eyebrow">NBA SCHEDULE</span><h2>今天的赛场，精彩纷呈。</h2><p>点击任意比赛查看详情。所有时间均为你的本地时间。</p></div><div className="date-tile"><CalendarDays size={22} /><strong>{new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' }).format(now)}</strong><span>{new Intl.DateTimeFormat('zh-CN', { weekday: 'long' }).format(now)}</span></div></div>
            {error && <div className="error-banner"><CircleAlert size={16} />{error}<button onClick={() => void refresh({ force: true })}>重试</button></div>}
            {loading ? <div className="page-loading"><LoaderCircle className="spin" size={28} />正在获取今日赛程…</div> : games.length ? <div className="all-games-grid">{games.map((item) => <GameListCard key={item.id} game={item} onClick={() => setPreviewGame(item)} />)}</div> : <div className="page-loading"><CalendarDays size={28} />今日暂无 NBA 比赛</div>}
          </section>
        )}

        {view === 'settings' && (
          <div className="settings-view">
            <div className="settings-main">
              <SettingsCard settings={settings} monitoring={monitoring} onNotifications={() => void toggleNotifications()} onSound={() => setSettings((current) => ({ ...current, sound: !current.sound }))} onInterval={(interval) => setSettings((current) => ({ ...current, interval }))} onTest={testNotification} />
            </div>
            <section className="card how-it-works">
              <span className="eyebrow">HOW IT WORKS</span><h2>简单三步，安心看球。</h2>
              <div className="how-step"><span>01</span><div><strong>选择你的球员</strong><p>最多关注 5 位球员，点击卡片切换查看，也可将指定球员替换为尚未订阅的球员。</p></div></div>
              <div className="how-step"><span>02</span><div><strong>保持监测开启</strong><p>系统会同时获取全部关注球员的比赛数据，通过实时场上阵容区分正在场上与目前场下。</p></div></div>
              <div className="how-step"><span>03</span><div><strong>第一时间收到提醒</strong><p>球员每次从场下回到场上都会提醒；同一段连续在场期间不会重复，历史记录保存在当前浏览器。</p></div></div>
              <div className="privacy-note"><ShieldCheck size={20} /><p>On Court 使用公开比赛数据。由于浏览器限制，关闭页面后无法继续监测；系统通知需要你的授权。</p></div>
            </section>
          </div>
        )}

        <footer className="page-footer"><span>ON COURT · STAY IN THE GAME</span><span>数据来源 ESPN · 仅供参考</span></footer>
      </main>

      {searchOpen && <SearchModal onClose={closePlayerSelector} onSelect={selectPlayer} onReplace={replacePlayer} selectedId={player.id} subscribedPlayers={subscriptions} replaceTarget={replaceTarget} />}
      {previewGame && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setPreviewGame(null)}>
          <section className="game-detail-modal" role="dialog" aria-modal="true" aria-label="比赛详情">
            <button className="icon-button modal-close" onClick={() => setPreviewGame(null)} aria-label="关闭"><X size={20} /></button>
            <span className="eyebrow">NBA MATCHUP</span><h2>比赛详情</h2>
            <span className={`game-state ${previewGame.state}`}>{gameStateLabel(previewGame)}</span>
            <div className="detail-teams"><div><TeamLogo team={previewGame.away} /><strong>{previewGame.away.name}</strong><span>{previewGame.away.displayName}</span></div><div className="detail-score">{previewGame.state === 'pre' ? 'VS' : `${previewGame.away.score} : ${previewGame.home.score}`}<small>{formatGameDate(previewGame.date)}</small></div><div><TeamLogo team={previewGame.home} /><strong>{previewGame.home.name}</strong><span>{previewGame.home.displayName}</span></div></div>
            <div className="detail-info">{previewGame.venue && <p><span>比赛场馆</span><strong>{previewGame.venue}</strong></p>}{previewGame.broadcast && <p><span>转播平台</span><strong>{previewGame.broadcast}</strong></p>}{previewGame.note && <p><span>赛事</span><strong>{previewGame.note}</strong></p>}</div>
            <a href={`https://www.espn.com/nba/game/_/gameId/${previewGame.id}`} target="_blank" rel="noreferrer">在 ESPN 查看完整数据<ExternalLink size={16} /></a>
          </section>
        </div>
      )}
      {toast && <div className="toast" role="status"><span><Check size={16} /></span>{toast}<button onClick={() => setToast('')} aria-label="关闭提示"><X size={15} /></button></div>}
    </div>
  )
}
