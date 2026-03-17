
export enum GameStatus {
  START = 'START',
  PLAYING = 'PLAYING',
  PAUSED = 'PAUSED',
  LEVEL_TRANSITION = 'LEVEL_TRANSITION',
  BOSS_FIGHT = 'BOSS_FIGHT',
  GAMEOVER = 'GAMEOVER',
  WIN = 'WIN'
}

export enum BulletType {
  NORMAL = 'NORMAL',
  WIDE = 'WIDE',
  POWER = 'POWER',
  ENEMY_ORB = 'ENEMY_ORB',
  BOSS_BEAM = 'BOSS_BEAM'
}

export enum PowerUpType {
  SPEED = 'SPEED',
  WIDE_SHOT = 'WIDE_SHOT',
  POWER_SHOT = 'POWER_SHOT',
  AMMO = 'AMMO',
  SHIELD = 'SHIELD',
  LIFE = 'LIFE'
}

export enum EnemyClass {
  SCOUT = 'SCOUT',
  FIGHTER = 'FIGHTER',
  HEAVY = 'HEAVY',
  BOSS = 'BOSS'
}

export interface Vector2D {
  x: number;
  y: number;
}

export interface Entity {
  pos: Vector2D;
  size: Vector2D;
  color: string;
}

export interface Particle {
  pos: Vector2D;
  vel: Vector2D;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export interface Invader extends Entity {
  class: EnemyClass;
  type: number;
  alive: boolean;
  points: number;
  hp: number;
  maxHp: number;
  hitFlash: number; 
  shootTimer: number;
}

export interface Bullet extends Entity {
  velocity: Vector2D;
  owner: 'player' | 'enemy';
  type: BulletType;
}

export interface PowerUp extends Entity {
  type: PowerUpType;
  collected: boolean;
}

export interface LeaderboardEntry {
  username: string;
  score: number;
  date: number;
}

export interface GameState {
  score: number;
  lives: number;
  level: number;
  status: GameStatus;
  playerPos: Vector2D;
  playerRotation: number;
  invaders: Invader[];
  bullets: Bullet[];
  powerUps: PowerUp[];
  particles: Particle[];
  invaderDirection: 1 | -1;
  lastFired: number;
  lastEnemyFired: number;
  playerSpeed: number;
  specialAmmo: number;
  activeBulletType: BulletType;
  screenShake: number;
  levelTransitionTimer: number;
  bossActive: boolean;
  invulnerabilityTimer: number; // Added for collision logic
}
