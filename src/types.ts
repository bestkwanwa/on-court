export interface Team {
  id: string
  name: string
  displayName: string
  abbreviation: string
  logo: string
  color?: string
}

export interface Player {
  id: string
  name: string
  chineseName: string
  shortName: string
  jersey: string
  position: string
  headshot: string
  team: Team
}

export type GameState = 'pre' | 'in' | 'post'

export interface Game {
  id: string
  name: string
  date: string
  state: GameState
  detail: string
  period: number
  clock: string
  home: Team & { score: string; homeAway: 'home' | 'away' }
  away: Team & { score: string; homeAway: 'home' | 'away' }
  venue: string
  broadcast: string
  note?: string
}

export interface PlayerStatus {
  isOnCourt: boolean
  hasPlayed: boolean
  listed: boolean
  didNotPlay: boolean
  starter: boolean
  reason: string
  stats: {
    minutes: string
    points: string
    rebounds: string
    assists: string
    steals: string
    blocks: string
    fieldGoals: string
  }
}

export interface PlayerTracking {
  game: Game | null
  status: PlayerStatus | null
  error: string
}

export interface Activity {
  id: string
  type: 'sync' | 'alert' | 'monitor' | 'error'
  title: string
  detail: string
  time: Date
}

export interface Settings {
  notifications: boolean
  sound: boolean
  interval: number
}
