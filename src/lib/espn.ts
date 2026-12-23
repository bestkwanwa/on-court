import type { Game, GameState, Player, PlayerStatus, Team } from '../types'

const PLAYER_NAMES: Record<string, string> = {
  'LeBron James': '勒布朗·詹姆斯',
  'Stephen Curry': '斯蒂芬·库里',
  'Kevin Durant': '凯文·杜兰特',
  'Luka Doncic': '卢卡·东契奇',
  'Jayson Tatum': '杰森·塔图姆',
  'Victor Wembanyama': '维克托·文班亚马',
  'Giannis Antetokounmpo': '扬尼斯·阿德托昆博',
  'Nikola Jokic': '尼古拉·约基奇',
  'Shai Gilgeous-Alexander': '谢伊·吉尔杰斯-亚历山大',
  'Anthony Edwards': '安东尼·爱德华兹',
  'Devin Booker': '德文·布克',
  'James Harden': '詹姆斯·哈登',
  'Kawhi Leonard': '科怀·伦纳德',
  'Anthony Davis': '安东尼·戴维斯',
  'Trae Young': '特雷·杨',
  'Ja Morant': '贾·莫兰特',
  'Tyrese Haliburton': '泰瑞斯·哈利伯顿',
  'Jalen Brunson': '杰伦·布伦森',
  'Donovan Mitchell': '多诺万·米切尔',
  'Jimmy Butler': '吉米·巴特勒',
}

const TEAM_NAMES: Record<string, string> = {
  ATL: '亚特兰大老鹰', BOS: '波士顿凯尔特人', BKN: '布鲁克林篮网', CHA: '夏洛特黄蜂',
  CHI: '芝加哥公牛', CLE: '克利夫兰骑士', DAL: '达拉斯独行侠', DEN: '丹佛掘金',
  DET: '底特律活塞', GS: '金州勇士', HOU: '休斯顿火箭', IND: '印第安纳步行者',
  LAC: '洛杉矶快船', LAL: '洛杉矶湖人', MEM: '孟菲斯灰熊', MIA: '迈阿密热火',
  MIL: '密尔沃基雄鹿', MIN: '明尼苏达森林狼', NO: '新奥尔良鹈鹕', NY: '纽约尼克斯',
  OKC: '俄克拉荷马城雷霆', ORL: '奥兰多魔术', PHI: '费城76人', PHX: '菲尼克斯太阳',
  POR: '波特兰开拓者', SAC: '萨克拉门托国王', SA: '圣安东尼奥马刺', TOR: '多伦多猛龙',
  UTAH: '犹他爵士', WSH: '华盛顿奇才',
}

const SEARCH_ALIASES: Record<string, string> = {
  詹姆斯: 'LeBron James', 库里: 'Stephen Curry', 杜兰特: 'Kevin Durant', 东契奇: 'Luka Doncic',
  塔图姆: 'Jayson Tatum', 文班亚马: 'Victor Wembanyama', 文班: 'Victor Wembanyama',
  字母哥: 'Giannis Antetokounmpo', 约基奇: 'Nikola Jokic', 亚历山大: 'Shai Gilgeous-Alexander',
  爱德华兹: 'Anthony Edwards', 布克: 'Devin Booker', 哈登: 'James Harden',
  伦纳德: 'Kawhi Leonard', 戴维斯: 'Anthony Davis', 浓眉: 'Anthony Davis',
  莫兰特: 'Ja Morant', 哈利伯顿: 'Tyrese Haliburton', 布伦森: 'Jalen Brunson',
}

interface RawTeam {
  id: string
  name?: string
  displayName?: string
  abbreviation?: string
  color?: string
  logo?: string
  logos?: { href: string }[]
}

interface RawCompetitor {
  id: string
  homeAway: 'home' | 'away'
  score?: string
  team: RawTeam
}

interface RawStatus {
  period?: number
  displayClock?: string
  type?: { state?: GameState; detail?: string; shortDetail?: string }
}

interface RawEvent {
  id: string
  name: string
  date: string
  status?: RawStatus
  competitions?: {
    status?: RawStatus
    venue?: { fullName?: string }
    competitors?: RawCompetitor[]
    broadcasts?: { names?: string[] }[]
    notes?: { headline?: string }[]
  }[]
}

interface RawSearchItem {
  id: string
  displayName: string
  shortName?: string
  type?: string
  league?: string
  isActive?: boolean
  jersey?: string
  position?: { abbreviation?: string }
  headshot?: { href?: string }
  teamRelationships?: { core?: RawTeam }[]
}

interface RawAthleteEntry {
  athlete?: { id?: string }
  stats?: string[]
  starter?: boolean
  active?: boolean
  didNotPlay?: boolean
  reason?: string
}

const inFlight = new Map<string, Promise<unknown>>()

async function request<T>(path: string): Promise<T> {
  const existing = inFlight.get(path)
  if (existing) return existing as Promise<T>
  const pending = fetch(path)
    .then((response) => {
      if (!response.ok) throw new Error('数据服务暂时不可用')
      return response.json() as Promise<T>
    })
    .finally(() => {
      inFlight.delete(path)
    })
  inFlight.set(path, pending)
  return pending
}

function mapTeam(raw: RawTeam): Team {
  const abbreviation = raw.abbreviation || ''
  return {
    id: raw.id,
    name: TEAM_NAMES[abbreviation] || raw.displayName || raw.name || abbreviation,
    displayName: raw.displayName || raw.name || abbreviation,
    abbreviation,
    logo: raw.logo || raw.logos?.[0]?.href || `https://a.espncdn.com/i/teamlogos/nba/500/${abbreviation.toLowerCase()}.png`,
    color: raw.color,
  }
}

function createPlayer(raw: RawSearchItem, rawTeam: RawTeam): Player {
  return {
    id: raw.id,
    name: raw.displayName,
    chineseName: PLAYER_NAMES[raw.displayName] || raw.displayName,
    shortName: raw.shortName || raw.displayName,
    jersey: raw.jersey || '—',
    position: raw.position?.abbreviation || '—',
    headshot: raw.headshot?.href || `https://a.espncdn.com/i/headshots/nba/players/full/${raw.id}.png`,
    team: mapTeam(rawTeam),
  }
}

function mapPlayer(raw: RawSearchItem): Player | null {
  const rawTeam = raw.teamRelationships?.[0]?.core
  if (!rawTeam || raw.league !== 'nba' || raw.type !== 'player') return null
  return createPlayer(raw, rawTeam)
}

function mapGame(raw: RawEvent): Game | null {
  const competition = raw.competitions?.[0]
  const competitors = competition?.competitors || []
  const home = competitors.find((team) => team.homeAway === 'home')
  const away = competitors.find((team) => team.homeAway === 'away')
  if (!home || !away) return null
  const status = raw.status || competition?.status
  return {
    id: raw.id,
    name: raw.name,
    date: raw.date,
    state: status?.type?.state || 'pre',
    detail: status?.type?.shortDetail || status?.type?.detail || '',
    period: status?.period || 0,
    clock: status?.displayClock || '',
    home: { ...mapTeam(home.team), score: home.score || '0', homeAway: 'home' },
    away: { ...mapTeam(away.team), score: away.score || '0', homeAway: 'away' },
    venue: competition?.venue?.fullName || '',
    broadcast: competition?.broadcasts?.[0]?.names?.join(' / ') || '',
    note: competition?.notes?.[0]?.headline,
  }
}

export async function searchPlayers(query: string): Promise<Player[]> {
  const normalized = query.trim()
  if (!normalized) return []
  const alias = Object.entries(SEARCH_ALIASES).find(([key]) => normalized.includes(key))?.[1]
  const data = await request<{ items?: RawSearchItem[] }>(
    `/api/search?query=${encodeURIComponent(alias || normalized)}&limit=12&type=player`,
  )
  return (data.items || []).map(mapPlayer).filter((player): player is Player => Boolean(player))
}

export async function getTeams(): Promise<Team[]> {
  const data = await request<{
    sports?: { leagues?: { abbreviation?: string; teams?: { team: RawTeam }[] }[] }[]
  }>('/api/nba/teams')
  const league = data.sports?.[0]?.leagues?.find((item) => item.abbreviation?.toLowerCase() === 'nba')
  return (league?.teams || [])
    .map(({ team }) => mapTeam(team))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
}

export async function getTeamRoster(team: Team): Promise<Player[]> {
  const data = await request<{ athletes?: RawSearchItem[] }>(`/api/nba/teams/${team.id}/roster`)
  return (data.athletes || []).map((athlete) => createPlayer(athlete, team))
}

export async function getScoreboard(): Promise<Game[]> {
  const data = await request<{ events?: RawEvent[] }>('/api/nba/scoreboard')
  return (data.events || []).map(mapGame).filter((game): game is Game => Boolean(game))
}

async function getSchedule(teamId: string): Promise<Game[]> {
  const data = await request<{ events?: RawEvent[] }>(`/api/nba/teams/${teamId}/schedule`)
  return (data.events || []).map(mapGame).filter((game): game is Game => Boolean(game))
}

export async function getRelevantGame(player: Player, scoreboard?: Game[]): Promise<Game | null> {
  const today = scoreboard || await getScoreboard()
  const todayTeamGames = today.filter(
    (game) => game.home.id === player.team.id || game.away.id === player.team.id,
  )
  const activeToday = todayTeamGames.find((game) => game.state === 'in')
    || todayTeamGames.filter((game) => game.state === 'pre').sort((a, b) => +new Date(a.date) - +new Date(b.date))[0]
  if (activeToday) return activeToday

  const schedule = await getSchedule(player.team.id)
  const uniqueGames = new Map([...schedule, ...today].map((game) => [game.id, game]))
  const games = [...uniqueGames.values()].filter(
    (game) => game.home.id === player.team.id || game.away.id === player.team.id,
  )
  return games.find((game) => game.state === 'in')
    || games.filter((game) => game.state === 'pre').sort((a, b) => +new Date(a.date) - +new Date(b.date))[0]
    || games.filter((game) => game.state === 'post').sort((a, b) => +new Date(b.date) - +new Date(a.date))[0]
    || null
}

export async function getPlayerStatus(game: Game, playerId: string): Promise<PlayerStatus> {
  const empty: PlayerStatus = {
    isOnCourt: false,
    hasPlayed: false,
    listed: false,
    didNotPlay: false,
    starter: false,
    reason: '',
    stats: { minutes: '0', points: '0', rebounds: '0', assists: '0', steals: '0', blocks: '0', fieldGoals: '0-0' },
  }
  if (game.state === 'pre') return empty

  const data = await request<{
    boxscore?: {
      players?: {
        statistics?: { keys?: string[]; athletes?: RawAthleteEntry[] }[]
      }[]
    }
  }>(`/api/nba/summary?event=${game.id}`)

  for (const team of data.boxscore?.players || []) {
    for (const group of team.statistics || []) {
      const athlete = group.athletes?.find((entry) => entry.athlete?.id === playerId)
      if (!athlete) continue
      const keys = group.keys || []
      const stat = (key: string) => athlete.stats?.[keys.indexOf(key)] || '0'
      const minutes = stat('minutes')
      const hasPlayed = !athlete.didNotPlay && Number.parseFloat(minutes.replace(':', '.')) > 0
      return {
        isOnCourt: game.state === 'in' && athlete.active === true,
        hasPlayed,
        listed: true,
        didNotPlay: Boolean(athlete.didNotPlay),
        starter: Boolean(athlete.starter),
        reason: athlete.reason || '',
        stats: {
          minutes,
          points: stat('points'),
          rebounds: stat('rebounds'),
          assists: stat('assists'),
          steals: stat('steals'),
          blocks: stat('blocks'),
          fieldGoals: stat('fieldGoalsMade-fieldGoalsAttempted'),
        },
      }
    }
  }
  return { ...empty, listed: true }
}

export const POPULAR_QUERIES = ['Stephen Curry', 'Kevin Durant', 'Luka Doncic', 'Jayson Tatum', 'Victor Wembanyama', 'Nikola Jokic']

export const DEFAULT_PLAYER: Player = {
  id: '1966',
  name: 'LeBron James',
  chineseName: PLAYER_NAMES['LeBron James'],
  shortName: 'L. James',
  jersey: '23',
  position: 'F',
  headshot: 'https://a.espncdn.com/i/headshots/nba/players/full/1966.png',
  team: {
    id: '13', name: TEAM_NAMES.LAL, displayName: 'Los Angeles Lakers', abbreviation: 'LAL', color: '552583',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/lal.png',
  },
}
