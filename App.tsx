
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { GameStatus, GameState, BulletType, PowerUpType, EnemyClass, Invader, Particle, Vector2D, PowerUp, Bullet, LeaderboardEntry } from './types';
import { 
  CANVAS_WIDTH, CANVAS_HEIGHT, 
  INVADER_ROWS, INVADER_COLS,
  INVADER_WIDTH, INVADER_HEIGHT,
  INVADER_SPACING,
  COLORS,
  BULLET_WIDTH,
  BULLET_HEIGHT,
  PLAYER_BASE_SPEED,
  PLAYER_BOOST_SPEED,
  BULLET_SPEED,
  ENEMY_BULLET_SPEED,
  INVADER_BASE_SPEED,
  INVADER_DROP_DISTANCE,
  POWERUP_SIZE,
  POWERUP_FALL_SPEED,
  AUTO_FIRE_INTERVAL,
  INVULNERABILITY_DURATION,
  PLAYER_HITBOX_SIZE
} from './constants';
import { getTacticalAdvice } from './services/geminiService';

// Procedural Audio Engine
let audioCtx: AudioContext | null = null;
const playSound = (type: 'laser' | 'explosion' | 'powerup' | 'hit' | 'boss' | 'ui' | 'warning' | 'collect') => {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    const now = audioCtx.currentTime;

    switch (type) {
      case 'laser':
        osc.type = 'square';
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.1);
        gain.gain.setValueAtTime(0.04, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        osc.start(now);
        osc.stop(now + 0.1);
        break;
      case 'explosion':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(120, now);
        osc.frequency.exponentialRampToValueAtTime(20, now + 0.4);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.linearRampToValueAtTime(0, now + 0.4);
        osc.start(now);
        osc.stop(now + 0.4);
        break;
      case 'powerup':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523, now); 
        osc.frequency.exponentialRampToValueAtTime(1046, now + 0.2); 
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.2);
        break;
      case 'collect':
        osc.type = 'square';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(660, now + 0.05);
        osc.frequency.setValueAtTime(880, now + 0.1);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.linearRampToValueAtTime(0, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.2);
        break;
      case 'hit':
        osc.type = 'square';
        osc.frequency.setValueAtTime(220, now);
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.linearRampToValueAtTime(0, now + 0.15);
        osc.start(now);
        osc.stop(now + 0.15);
        break;
      case 'warning':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(110, now);
        osc.frequency.linearRampToValueAtTime(220, now + 0.2);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.linearRampToValueAtTime(0, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.2);
        break;
      case 'ui':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.05);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.linearRampToValueAtTime(0, now + 0.05);
        osc.start(now);
        osc.stop(now + 0.05);
        break;
      case 'boss':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(60, now);
        osc.frequency.linearRampToValueAtTime(30, now + 1);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.linearRampToValueAtTime(0, now + 1);
        osc.start(now);
        osc.stop(now + 1);
        break;
    }
  } catch (e) { console.warn("Audio initialization failed", e); }
};

const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const starsRef = useRef<{x: number, y: number, size: number, speed: number, layer: number}[]>([]);
  const frameCountRef = useRef(0);
  const targetPos = useRef<Vector2D | null>(null);
  const statusRef = useRef<GameStatus>(GameStatus.START);
  const prevStatusRef = useRef<GameStatus>(GameStatus.PLAYING);
  
  const [username, setUsername] = useState<string>(localStorage.getItem('galactic_ace_username') || '');
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [powerUpMessage, setPowerUpMessage] = useState<{ text: string, time: number } | null>(null);
  
  const [gameState, setGameState] = useState<GameState>({
    score: 0,
    lives: 3,
    level: 1,
    status: GameStatus.START,
    playerPos: { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT - 100 },
    playerRotation: -Math.PI / 2, 
    invaders: [],
    bullets: [],
    powerUps: [],
    particles: [],
    invaderDirection: 1,
    lastFired: 0,
    lastEnemyFired: 0,
    playerSpeed: PLAYER_BASE_SPEED,
    specialAmmo: 0,
    activeBulletType: BulletType.NORMAL,
    screenShake: 0,
    levelTransitionTimer: 0,
    bossActive: false,
    invulnerabilityTimer: 0
  });

  const [tacticalAdvice, setTacticalAdvice] = useState<string>("PILOT UPLINK STANDBY.");
  const requestRef = useRef<number | null>(null);

  useEffect(() => {
    starsRef.current = Array.from({ length: 300 }, () => ({
      x: Math.random() * CANVAS_WIDTH,
      y: Math.random() * CANVAS_HEIGHT,
      size: Math.random() * 2 + 0.5,
      speed: 0.1 + Math.random() * 2.5,
      layer: Math.floor(Math.random() * 3)
    }));
    loadLeaderboard();
  }, []);

  const loadLeaderboard = () => {
    const saved = localStorage.getItem('galactic_ace_leaderboard');
    if (saved) {
      const parsed = JSON.parse(saved);
      const pilotMap = new Map<string, LeaderboardEntry>();
      parsed.forEach((entry: LeaderboardEntry) => {
        const existing = pilotMap.get(entry.username);
        if (!existing || entry.score > existing.score) {
          pilotMap.set(entry.username, entry);
        }
      });
      const sorted = Array.from(pilotMap.values())
        .sort((a, b) => b.score - a.score)
        .slice(0, 15);
      setLeaderboard(sorted);
    }
  };

  const spawnParticles = (x: number, y: number, color: string, count: number = 10) => {
    const newParticles: Particle[] = [];
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1 + Math.random() * 6;
      newParticles.push({
        pos: { x, y },
        vel: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed },
        life: 0,
        maxLife: 30 + Math.random() * 40,
        color: color,
        size: 1 + Math.random() * 3
      });
    }
    return newParticles;
  };

  const spawnBoss = useCallback((level: number): Invader => {
    playSound('boss');
    const hp = 120 + (level * 60);
    return {
      pos: { x: CANVAS_WIDTH / 2 - 100, y: -200 }, 
      size: { x: 200, y: 140 },
      class: EnemyClass.BOSS,
      type: level,
      alive: true,
      points: 2500 * level,
      hp: hp,
      maxHp: hp,
      hitFlash: 0,
      color: COLORS.BOSS,
      shootTimer: 0
    };
  }, []);

  const initLevel = useCallback((level: number, score: number, lives: number) => {
    statusRef.current = GameStatus.LEVEL_TRANSITION;
    const invaders: Invader[] = [];
    const startX = (CANVAS_WIDTH - (INVADER_COLS * (INVADER_WIDTH + INVADER_SPACING))) / 2;
    
    for (let row = 0; row < INVADER_ROWS; row++) {
      for (let col = 0; col < INVADER_COLS; col++) {
        const eClass = row === 0 ? EnemyClass.HEAVY : (row < 3 ? EnemyClass.FIGHTER : EnemyClass.SCOUT);
        const hp = row === 0 ? 3 + Math.floor(level/2) : 1;
        invaders.push({
          pos: {
            x: col * (INVADER_WIDTH + INVADER_SPACING) + startX,
            y: row * (INVADER_HEIGHT + INVADER_SPACING) + 120
          },
          size: { x: INVADER_WIDTH, y: INVADER_HEIGHT },
          class: eClass,
          type: (level + row) % 4, 
          alive: true,
          points: (INVADER_ROWS - row) * 20 * level,
          hp: hp,
          maxHp: hp,
          hitFlash: 0,
          color: row === 0 ? COLORS.HEAVY : (row < 3 ? COLORS.FIGHTER : COLORS.SCOUT),
          shootTimer: 0
        });
      }
    }

    return {
      score,
      lives,
      level,
      status: GameStatus.PLAYING,
      playerPos: { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT - 100 },
      playerRotation: -Math.PI / 2,
      invaders,
      bullets: [],
      powerUps: [],
      particles: [],
      invaderDirection: 1 as 1 | -1,
      lastFired: 0,
      lastEnemyFired: 0,
      playerSpeed: PLAYER_BASE_SPEED,
      specialAmmo: 10 + (level * 2),
      activeBulletType: BulletType.NORMAL,
      screenShake: 0,
      levelTransitionTimer: 180, 
      bossActive: false,
      invulnerabilityTimer: 0
    };
  }, []);

  const saveScore = (finalScore: number) => {
    const pilotName = username.trim() || 'RECRUIT_PILOT';
    const saved = localStorage.getItem('galactic_ace_leaderboard');
    let current: LeaderboardEntry[] = saved ? JSON.parse(saved) : [];
    
    const existingIndex = current.findIndex(e => e.username === pilotName);
    if (existingIndex !== -1) {
      if (finalScore > current[existingIndex].score) {
        current[existingIndex].score = finalScore;
        current[existingIndex].date = Date.now();
      }
    } else {
      current.push({ username: pilotName, score: finalScore, date: Date.now() });
    }
    
    const updated = current.sort((a, b) => b.score - a.score).slice(0, 100);
    localStorage.setItem('galactic_ace_leaderboard', JSON.stringify(updated));
    loadLeaderboard();
  };

  const startGame = () => {
    playSound('ui');
    if (!username.trim()) {
      alert("IDENTITY REQUIRED TO INITIATE SEQUENCE.");
      return;
    }
    localStorage.setItem('galactic_ace_username', username.trim());
    statusRef.current = GameStatus.PLAYING;
    setGameState(initLevel(1, 0, 3));
    updateAdvice(0, 3, 1);
  };

  const goHome = () => {
    playSound('ui');
    if (statusRef.current !== GameStatus.START && statusRef.current !== GameStatus.GAMEOVER) {
      if (!confirm("ABANDON MISSION AND RETURN TO COMMAND?")) return;
    }
    statusRef.current = GameStatus.START;
    setGameState(prev => ({ ...prev, status: GameStatus.START }));
    loadLeaderboard();
  };

  const togglePause = () => {
    playSound('ui');
    setGameState(prev => {
      if (prev.status === GameStatus.PAUSED) {
        statusRef.current = prevStatusRef.current;
        return { ...prev, status: prevStatusRef.current };
      } else {
        prevStatusRef.current = prev.status;
        statusRef.current = GameStatus.PAUSED;
        return { ...prev, status: GameStatus.PAUSED };
      }
    });
  };

  const updateAdvice = async (s: number, l: number, lv: number) => {
    const advice = await getTacticalAdvice(s, l, lv);
    setTacticalAdvice(advice.toUpperCase());
  };

  const fireBullet = useCallback((prev: GameState, now: number) => {
    const newBullets: Bullet[] = [];
    const centerX = prev.playerPos.x;
    const centerY = prev.playerPos.y;
    playSound('laser');

    if (prev.specialAmmo > 0 && prev.activeBulletType !== BulletType.NORMAL) {
      if (prev.activeBulletType === BulletType.WIDE) {
        for (let i = -1; i <= 1; i++) {
          const spreadRot = -Math.PI / 2 + (i * 0.2);
          newBullets.push({
            pos: { x: centerX, y: centerY },
            size: { x: BULLET_WIDTH, y: BULLET_HEIGHT },
            color: COLORS.POWERUP_WIDE,
            velocity: { x: Math.cos(spreadRot) * BULLET_SPEED, y: Math.sin(spreadRot) * BULLET_SPEED },
            owner: 'player',
            type: BulletType.WIDE
          });
        }
      } else if (prev.activeBulletType === BulletType.POWER) {
        newBullets.push({
          pos: { x: centerX, y: centerY },
          size: { x: BULLET_WIDTH + 10, y: BULLET_HEIGHT + 5 },
          color: COLORS.POWERUP_POWER,
          velocity: { x: 0, y: -BULLET_SPEED * 1.3 },
          owner: 'player',
          type: BulletType.POWER
        });
      }
      return { 
        ...prev, 
        bullets: [...prev.bullets, ...newBullets], 
        lastFired: now,
        specialAmmo: prev.specialAmmo - 1,
        activeBulletType: prev.specialAmmo <= 1 ? BulletType.NORMAL : prev.activeBulletType
      };
    } else {
      newBullets.push({
        pos: { x: centerX, y: centerY },
        size: { x: BULLET_WIDTH, y: BULLET_HEIGHT },
        color: COLORS.BULLET_PLAYER,
        velocity: { x: 0, y: -BULLET_SPEED },
        owner: 'player',
        type: BulletType.NORMAL
      });
      return { ...prev, bullets: [...prev.bullets, ...newBullets], lastFired: now };
    }
  }, []);

  const update = useCallback((time: number) => {
    frameCountRef.current++;
    setGameState(prev => {
      if (prev.status === GameStatus.START || prev.status === GameStatus.GAMEOVER || prev.status === GameStatus.PAUSED) return prev;

      let currentState = { ...prev };
      const now = Date.now();

      // Update Timers
      if (currentState.screenShake > 0) currentState.screenShake *= 0.9;
      if (currentState.levelTransitionTimer > 0) {
        currentState.levelTransitionTimer--;
        return currentState;
      }
      if (currentState.invulnerabilityTimer > 0) {
        currentState.invulnerabilityTimer--;
      }

      // Handle Auto-Firing
      if (now - currentState.lastFired > AUTO_FIRE_INTERVAL) {
        currentState = fireBullet(currentState, now);
      }

      let { playerPos, bullets, invaders, powerUps, particles, invaderDirection, score, lives, level, lastEnemyFired, playerSpeed, activeBulletType, specialAmmo, bossActive, invulnerabilityTimer } = currentState;
      
      // Update Player Position
      if (targetPos.current) {
        const dx = targetPos.current.x - playerPos.x;
        const dy = targetPos.current.y - playerPos.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 2) {
          const s = Math.min(dist, playerSpeed);
          playerPos = {
            x: Math.min(CANVAS_WIDTH - 25, Math.max(25, playerPos.x + (dx / dist) * s)),
            y: Math.min(CANVAS_HEIGHT - 25, Math.max(25, playerPos.y + (dy / dist) * s))
          };
        }
      }

      // Update Entities
      bullets = bullets.map(b => ({ ...b, pos: { x: b.pos.x + b.velocity.x, y: b.pos.y + b.velocity.y } }))
                       .filter(b => b.pos.y > -200 && b.pos.y < CANVAS_HEIGHT + 200 && b.pos.x > -200 && b.pos.x < CANVAS_WIDTH + 200);

      particles = particles.map(p => ({ ...p, pos: { x: p.pos.x + p.vel.x, y: p.pos.y + p.vel.y }, life: p.life + 1 }))
                           .filter(p => p.life < p.maxLife);

      powerUps = powerUps.map(p => ({ ...p, pos: { ...p.pos, y: p.pos.y + POWERUP_FALL_SPEED } }))
                         .filter(p => p.pos.y < CANVAS_HEIGHT + 50 && !p.collected);

      const aliveInvaders = invaders.filter(i => i.alive);
      
      // Enemy Logic
      if (bossActive) {
        const boss = aliveInvaders.find(i => i.class === EnemyClass.BOSS);
        if (boss) {
          if (boss.pos.y < 90) boss.pos.y += 2;
          boss.pos.x += invaderDirection * (3 + level * 0.5);
          if (boss.pos.x + boss.size.x >= CANVAS_WIDTH - 40 || boss.pos.x <= 40) invaderDirection = (invaderDirection * -1) as 1 | -1;
          
          if (now - lastEnemyFired > Math.max(400, 1100 - level * 100)) {
             bullets.push({ 
               pos: { x: boss.pos.x + boss.size.x / 2, y: boss.pos.y + boss.size.y - 10 }, 
               size: { x: 14 + level, y: 14 + level }, 
               color: COLORS.BOSS, 
               velocity: { x: (Math.random()-0.5)*5, y: 5 + (level * 0.2) }, 
               owner: 'enemy', 
               type: BulletType.ENEMY_ORB 
             });
             lastEnemyFired = now;
             playSound('laser');
          }
        } else {
          bossActive = false;
          return initLevel(level + 1, score, lives);
        }
      } else {
        if (aliveInvaders.length === 0) {
          bossActive = true;
          invaders.push(spawnBoss(level));
          updateAdvice(score, lives, level);
        } else {
          let edgeReached = false;
          const currentSpeed = INVADER_BASE_SPEED * (1 + level * 0.12) * (1 + (1 - aliveInvaders.length / (INVADER_ROWS * INVADER_COLS)) * 2);
          aliveInvaders.forEach(inv => {
            if (invaderDirection === 1 && inv.pos.x + inv.size.x >= CANVAS_WIDTH - 25) edgeReached = true;
            if (invaderDirection === -1 && inv.pos.x <= 25) edgeReached = true;
          });
          if (edgeReached) {
            invaderDirection = (invaderDirection * -1) as 1 | -1;
            invaders.forEach(inv => inv.pos.y += INVADER_DROP_DISTANCE);
          } else {
            invaders.forEach(inv => { if (inv.alive) inv.pos.x += currentSpeed * invaderDirection; });
          }
          if (now - lastEnemyFired > Math.max(180, 1600 - level * 180)) {
            const fi = aliveInvaders[Math.floor(Math.random() * aliveInvaders.length)];
            bullets.push({ 
              pos: { x: fi.pos.x + fi.size.x / 2, y: fi.pos.y + fi.size.y }, 
              size: { x: BULLET_WIDTH, y: BULLET_HEIGHT }, 
              color: COLORS.BULLET_ENEMY, 
              velocity: { x: 0, y: ENEMY_BULLET_SPEED + level * 0.4 }, 
              owner: 'enemy', 
              type: BulletType.NORMAL 
            });
            lastEnemyFired = now;
          }
        }
      }

      // Collisions
      const bulletsToRemove = new Set<number>();
      
      // Physical Collision
      if (invulnerabilityTimer === 0) {
        for (const inv of invaders) {
          if (inv.alive) {
            const dx = inv.pos.x + inv.size.x / 2 - playerPos.x;
            const dy = inv.pos.y + inv.size.y / 2 - playerPos.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < PLAYER_HITBOX_SIZE) {
              lives -= 1;
              invulnerabilityTimer = INVULNERABILITY_DURATION;
              currentState.screenShake = 40;
              particles = [...particles, ...spawnParticles(playerPos.x, playerPos.y, COLORS.PLAYER, 40)];
              playSound('hit');
              playSound('warning');
              if (inv.class !== EnemyClass.BOSS && inv.class !== EnemyClass.HEAVY) {
                inv.alive = false;
                score += inv.points;
                particles = [...particles, ...spawnParticles(inv.pos.x + inv.size.x/2, inv.pos.y + inv.size.y/2, inv.color, 15)];
                playSound('explosion');
              } else {
                inv.hp -= 10;
                inv.hitFlash = 10;
              }
              break; 
            }
          }
        }
      }

      // Bullet Collisions
      bullets.forEach((bullet, bIdx) => {
        if (bullet.owner === 'player') {
          invaders.forEach((inv) => {
            if (inv.alive && bullet.pos.x < inv.pos.x + inv.size.x && bullet.pos.x + bullet.size.x > inv.pos.x && bullet.pos.y < inv.pos.y + inv.size.y && bullet.pos.y + bullet.size.y > inv.pos.y) {
              const dmg = (bullet.type === BulletType.POWER ? 8 : 1);
              inv.hp -= dmg;
              inv.hitFlash = 4;
              if (bullet.type !== BulletType.POWER) bulletsToRemove.add(bIdx);
              if (inv.hp <= 0) {
                inv.alive = false;
                score += inv.points;
                particles = [...particles, ...spawnParticles(inv.pos.x + inv.size.x/2, inv.pos.y + inv.size.y/2, inv.color, inv.class === EnemyClass.BOSS ? 70 : 15)];
                currentState.screenShake = inv.class === EnemyClass.BOSS ? 30 : 6;
                playSound('explosion');
                const roll = Math.random();
                if (roll < 0.45 || inv.class === EnemyClass.BOSS) {
                  let dt = PowerUpType.AMMO; let dc = COLORS.POWERUP_AMMO;
                  if (roll < 0.08) { dt = PowerUpType.LIFE; dc = COLORS.POWERUP_LIFE; }
                  else {
                     const ts = [PowerUpType.SPEED, PowerUpType.WIDE_SHOT, PowerUpType.POWER_SHOT, PowerUpType.AMMO];
                     const cs = [COLORS.POWERUP_SPEED, COLORS.POWERUP_WIDE, COLORS.POWERUP_POWER, COLORS.POWERUP_AMMO];
                     const idx = Math.floor(Math.random() * ts.length);
                     dt = ts[idx]; dc = cs[idx];
                  }
                  powerUps.push({ pos: { x: inv.pos.x, y: inv.pos.y }, size: { x: POWERUP_SIZE, y: POWERUP_SIZE }, color: dc, type: dt, collected: false });
                }
              }
            }
          });
        } else if (invulnerabilityTimer === 0) {
          const dx = bullet.pos.x - playerPos.x; 
          const dy = bullet.pos.y - playerPos.y;
          if (Math.sqrt(dx*dx + dy*dy) < 30) { 
            bulletsToRemove.add(bIdx); 
            lives -= 1; 
            invulnerabilityTimer = INVULNERABILITY_DURATION;
            currentState.screenShake = 22; 
            particles = [...particles, ...spawnParticles(playerPos.x, playerPos.y, COLORS.PLAYER, 30)]; 
            playSound('hit'); 
          }
        }
      });
      bullets = bullets.filter((_, idx) => !bulletsToRemove.has(idx));

      // PowerUp Collection Logic
      powerUps.forEach(p => {
        if (!p.collected && Math.sqrt(Math.pow(p.pos.x - playerPos.x, 2) + Math.pow(p.pos.y - playerPos.y, 2)) < 45) {
          p.collected = true; 
          score += 750; 
          playSound('collect');
          let msg = "UPGRADE ACQUIRED!";
          if (p.type === PowerUpType.SPEED) { playerSpeed = PLAYER_BOOST_SPEED; msg = "SPEED BOOST!"; }
          else if (p.type === PowerUpType.WIDE_SHOT) { activeBulletType = BulletType.WIDE; specialAmmo += 30; msg = "WIDE SHOT ENGAGED!"; }
          else if (p.type === PowerUpType.POWER_SHOT) { activeBulletType = BulletType.POWER; specialAmmo += 15; msg = "POWER SHOT ENGAGED!"; }
          else if (p.type === PowerUpType.AMMO) { specialAmmo += 40; msg = "AMMO REPLENISHED!"; }
          else if (p.type === PowerUpType.LIFE) { lives = Math.min(lives + 1, 5); msg = "HULL REPAIRED!"; }
          setPowerUpMessage({ text: msg, time: Date.now() });
          setTimeout(() => setPowerUpMessage(null), 1500);
        }
      });

      if (lives <= 0 || aliveInvaders.some(inv => !bossActive && inv.pos.y + inv.size.y >= playerPos.y + 80)) {
        statusRef.current = GameStatus.GAMEOVER;
        saveScore(score);
        return { ...currentState, status: GameStatus.GAMEOVER, score, lives: 0 };
      }

      return { ...currentState, playerPos, bullets, invaders, powerUps, particles, invaderDirection, score, lives, lastEnemyFired, playerSpeed, activeBulletType, specialAmmo, bossActive, invulnerabilityTimer };
    });
    requestRef.current = requestAnimationFrame(update);
  }, [initLevel, fireBullet, spawnBoss, username]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const updateTarget = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      targetPos.current = { 
        x: (e.clientX - r.left) * (CANVAS_WIDTH / r.width), 
        y: (e.clientY - r.top) * (CANVAS_HEIGHT / r.height) 
      };
    };
    canvas.addEventListener('pointerdown', updateTarget);
    canvas.addEventListener('pointermove', (e) => { if (e.buttons > 0 || e.pointerType === 'touch') updateTarget(e); });
    canvas.addEventListener('pointerup', () => targetPos.current = null);
    requestRef.current = requestAnimationFrame(update);
    return () => { if (requestRef.current) cancelAnimationFrame(requestRef.current); };
  }, [update]);

  useEffect(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    
    ctx.save(); 
    ctx.translate((Math.random()-0.5) * gameState.screenShake, (Math.random()-0.5) * gameState.screenShake);
    ctx.fillStyle = '#000'; 
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    
    starsRef.current.forEach(s => { 
      s.y += s.speed; 
      if (s.y > CANVAS_HEIGHT) s.y = -10; 
      ctx.fillStyle = `rgba(255,255,255,${0.1 + (s.speed / 4)})`; 
      ctx.fillRect(s.x, s.y, s.size, s.size); 
    });
    
    const drawInvader = (inv: Invader) => {
      const { x, y } = inv.pos; const { x: w, y: h } = inv.size; const t = frameCountRef.current * 0.1;
      const off = Math.sin(t + inv.pos.x * 0.015) * 4; 
      ctx.save(); 
      ctx.fillStyle = inv.hitFlash > 0 ? '#FFF' : inv.color; 
      if (inv.hitFlash > 0) inv.hitFlash--;
      ctx.shadowBlur = 12; ctx.shadowColor = inv.color;
      
      if (inv.class === EnemyClass.BOSS) {
        if (inv.type % 2 === 0) { 
          ctx.beginPath(); ctx.moveTo(x, y+off); ctx.lineTo(x+w, y+off); ctx.lineTo(x+w*0.8, y+h+off); ctx.lineTo(x+w*0.2, y+h+off); ctx.fill(); 
        } else { 
          ctx.roundRect(x, y+off, w, h, 35); ctx.fill(); 
        }
        ctx.fillStyle = '#000'; ctx.fillRect(x+w*0.25, y+45+off, 20, 10); ctx.fillRect(x+w*0.65, y+45+off, 20, 10);
      } else {
        const variant = inv.type % 4;
        if (variant === 0) { ctx.beginPath(); ctx.arc(x+w/2, y+h/2+off, w/2, 0, Math.PI*2); ctx.fill(); }
        else if (variant === 1) { ctx.beginPath(); ctx.moveTo(x+w/2, y+off); ctx.lineTo(x+w, y+h+off); ctx.lineTo(x+w/2, y+h*0.75+off); ctx.lineTo(x, y+h+off); ctx.closePath(); ctx.fill(); }
        else if (variant === 2) { ctx.roundRect(x, y+off, w, h, 10); ctx.fill(); }
        else { ctx.beginPath(); ctx.moveTo(x+w/2, y+off); ctx.lineTo(x+w, y+h/2+off); ctx.lineTo(x+w/2, y+h+off); ctx.lineTo(x, y+h/2+off); ctx.closePath(); ctx.fill(); }
      }
      ctx.restore();
    };

    if (gameState.status !== GameStatus.START) {
      gameState.particles.forEach(p => { ctx.fillStyle = p.color; ctx.globalAlpha = 1 - (p.life/p.maxLife); ctx.fillRect(p.pos.x, p.pos.y, p.size, p.size); });
      ctx.globalAlpha = 1.0;
      gameState.invaders.forEach(inv => { if (inv.alive) drawInvader(inv); });
      gameState.bullets.forEach(b => {
        ctx.fillStyle = b.color; ctx.shadowBlur = 10; ctx.shadowColor = b.color;
        if (b.type === BulletType.ENEMY_ORB) { ctx.beginPath(); ctx.arc(b.pos.x, b.pos.y, b.size.x, 0, Math.PI*2); ctx.fill(); }
        else { ctx.fillRect(b.pos.x - b.size.x / 2, b.pos.y, b.size.x, b.size.y); }
      });
      ctx.shadowBlur = 0;
      
      // UNIQUE POWERUP RENDERER
      gameState.powerUps.forEach(p => { 
        if (!p.collected) {
          ctx.save(); ctx.translate(p.pos.x, p.pos.y); 
          const rot = frameCountRef.current * 0.08;
          ctx.rotate(rot); ctx.fillStyle = p.color; ctx.shadowBlur = 25; ctx.shadowColor = p.color;
          
          if (p.type === PowerUpType.WIDE_SHOT) { // W shape or triple arrow
            ctx.beginPath(); ctx.moveTo(-15, 10); ctx.lineTo(0, -15); ctx.lineTo(15, 10); ctx.lineTo(7, 10); ctx.lineTo(0, -5); ctx.lineTo(-7, 10); ctx.fill();
          } else if (p.type === PowerUpType.POWER_SHOT) { // Bolt shape
            ctx.beginPath(); ctx.moveTo(5, -18); ctx.lineTo(-10, 0); ctx.lineTo(0, 0); ctx.lineTo(-5, 18); ctx.lineTo(10, 0); ctx.lineTo(0, 0); ctx.fill();
          } else if (p.type === PowerUpType.SPEED) { // Winged chevron
            ctx.beginPath(); ctx.moveTo(-18, 5); ctx.lineTo(0, -18); ctx.lineTo(18, 5); ctx.lineTo(0, -5); ctx.closePath(); ctx.fill();
          } else if (p.type === PowerUpType.LIFE) { // Heart
            ctx.beginPath(); ctx.moveTo(0, 15); ctx.bezierCurveTo(-15, 0, -15, -15, 0, -10); ctx.bezierCurveTo(15, -15, 15, 0, 0, 15); ctx.fill();
          } else { // Ammo crate / basic orb
            ctx.fillRect(-12, -12, 24, 24); ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.strokeRect(-8, -8, 16, 16);
          }
          ctx.restore();
        }
      });
      
      // Player
      const isVisible = gameState.invulnerabilityTimer === 0 || Math.floor(gameState.invulnerabilityTimer / 5) % 2 === 0;
      if (isVisible) {
        ctx.save(); ctx.translate(gameState.playerPos.x, gameState.playerPos.y);
        ctx.fillStyle = '#F80'; ctx.shadowBlur = 20; ctx.shadowColor = '#F40'; 
        ctx.beginPath(); ctx.moveTo(-10, 20); ctx.lineTo(0, 45 + (frameCountRef.current % 5 === 0 ? 15 : 5)); ctx.lineTo(10, 20); ctx.fill();
        ctx.shadowBlur = 0; ctx.fillStyle = gameState.invulnerabilityTimer > 0 ? '#FFFFFF' : COLORS.PLAYER; 
        ctx.beginPath(); ctx.moveTo(0, -48); ctx.lineTo(18, -15); ctx.lineTo(42, 28); ctx.lineTo(18, 15); ctx.lineTo(12, 28); ctx.lineTo(-12, 28); ctx.lineTo(-18, 15); ctx.lineTo(-42, 28); ctx.lineTo(-18, -15); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }

    if (gameState.bossActive) {
      const boss = gameState.invaders.find(i => i.class === EnemyClass.BOSS);
      if (boss && boss.alive) {
        const hpP = boss.hp / boss.maxHp; 
        ctx.fillStyle = '#200'; ctx.fillRect(200, 25, 600, 25);
        ctx.fillStyle = '#F00'; ctx.fillRect(200, 25, 600 * hpP, 25);
      }
    }
    ctx.restore();
  }, [gameState]);

  return (
    <div className="h-screen w-screen flex flex-col items-center bg-black overflow-hidden relative touch-none select-none">
      
      {/* HUD Bar */}
      <div className="absolute top-4 left-4 right-4 z-[200] flex justify-between items-center pointer-events-none">
        <div className="flex gap-3 pointer-events-auto">
          <button onClick={goHome} className="p-4 bg-gray-900/90 border-2 border-purple-500 rounded-lg hover:bg-purple-900/50 active:scale-90 transition-all shadow-[0_0_15px_rgba(168,85,247,0.4)]" title="Home">
             <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#A855F7" strokeWidth="2.5"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
          </button>
          {gameState.status !== GameStatus.START && (
            <button onClick={togglePause} className="p-4 bg-gray-900/90 border-2 border-cyan-500 rounded-lg hover:bg-cyan-900/50 active:scale-90 transition-all shadow-[0_0_15px_rgba(6,182,212,0.4)]">
              {gameState.status === GameStatus.PAUSED ? (
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0FF" strokeWidth="2.5"><polygon points="5 3 19 12 5 21 5 3"/></svg>
              ) : (
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0FF" strokeWidth="2.5"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
              )}
            </button>
          )}
        </div>

        {/* HUD Stats */}
        <div className="flex gap-10 items-end text-[#00FF00]">
          <div className="flex flex-col items-center">
            <span className="text-[8px] text-gray-500">WAVE {gameState.level}</span>
            <div className="flex gap-1 h-3 mt-1 bg-gray-900 p-1 rounded-sm border border-gray-800">
              {Array.from({ length: 20 }).map((_, i) => (
                <div key={i} className={`w-2 h-full rounded-xs ${i < gameState.specialAmmo ? (gameState.activeBulletType === BulletType.WIDE ? 'bg-yellow-400' : 'bg-cyan-400') : 'bg-gray-800'}`}></div>
              ))}
            </div>
          </div>
          <div className="flex flex-col items-end">
            <span className="text-[8px] text-gray-500">HULL</span>
            <div className="flex gap-2 mt-1">
              {Array.from({length: 5}).map((_,i) => (
                <div key={i} className={`w-4 h-4 rounded-sm border transition-all duration-300 ${i < gameState.lives ? 'bg-green-500 border-green-300 shadow-[0_0_8px_#0F0]' : 'bg-red-950 border-red-900 opacity-20'}`}></div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Power-up Message Overlay */}
      {powerUpMessage && (
        <div className="absolute top-32 left-1/2 -translate-x-1/2 z-[150] bg-cyan-900/80 border-2 border-cyan-400 text-white px-6 py-3 rounded-full retro-text text-sm animate-bounce shadow-2xl">
          {powerUpMessage.text}
        </div>
      )}

      {/* Main Viewport */}
      <div className="flex-1 w-full flex items-center justify-center relative p-2 overflow-hidden bg-black">
        <canvas ref={canvasRef} width={CANVAS_WIDTH} height={CANVAS_HEIGHT} className="max-h-full max-w-full object-contain cursor-none touch-none shadow-[0_0_80px_rgba(0,0,0,1)] border border-gray-900" style={{ touchAction: 'none' }} />
        
        {/* HOME SCREEN */}
        {gameState.status === GameStatus.START && (
          <div className="absolute inset-0 bg-black/90 flex flex-col items-center justify-center text-center p-8 z-[120] pointer-events-auto overflow-y-auto">
            <div className="w-full max-w-2xl flex flex-col items-center gap-6 py-20">
              <h1 className="text-4xl sm:text-7xl text-[#FF00FF] mb-2 retro-text tracking-tighter leading-none animate-pulse">GALACTIC ACE</h1>
              <p className="text-gray-600 text-[10px] tracking-[1em] mb-8 uppercase">Neural Combat Protocol</p>
              
              <div className="w-full max-w-sm flex flex-col gap-6 mb-12">
                <input 
                  type="text" 
                  placeholder="ENTER PILOT ID" 
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toUpperCase().slice(0, 15))}
                  className="bg-gray-950 border-2 border-cyan-600 text-cyan-400 p-5 text-center focus:outline-none focus:border-white transition-all uppercase font-bold tracking-[0.2em] rounded-lg shadow-[inset_0_0_15px_rgba(6,182,212,0.2)] pointer-events-auto"
                />
                <button 
                  onClick={startGame} 
                  className="px-12 py-6 bg-green-500 text-black font-black text-2xl hover:scale-105 active:scale-95 transition-all shadow-[0_0_40px_rgba(34,197,94,0.5)] border-4 border-black rounded-xl pointer-events-auto"
                >
                  LAUNCH MISSION
                </button>
              </div>

              {/* HOME SCREEN LEADERBOARD */}
              <div className="w-full max-w-lg bg-gray-950/80 border-2 border-cyan-900/60 p-6 rounded-xl shadow-2xl pointer-events-auto">
                <h3 className="text-cyan-400 text-[11px] mb-6 border-b border-cyan-900/40 pb-3 uppercase tracking-[0.5em] font-black">Galactic Hall of Valor</h3>
                <div className="flex flex-col gap-3 max-h-[250px] overflow-y-auto pr-2 custom-scrollbar">
                  {leaderboard.length > 0 ? leaderboard.map((entry, i) => (
                    <div key={i} className={`flex justify-between items-center text-[12px] sm:text-[14px] p-3 rounded-md transition-all ${entry.username === username.trim() ? 'bg-cyan-500/20 border border-cyan-400' : 'bg-gray-900/40 border border-gray-800'}`}>
                      <div className="flex items-center gap-5">
                        <span className="text-purple-500 font-black w-6">{i + 1}.</span>
                        <span className="text-gray-100 font-bold tracking-wider">{entry.username}</span>
                      </div>
                      <span className="text-green-400 font-black tracking-widest">{entry.score.toLocaleString()}</span>
                    </div>
                  )) : <div className="text-gray-600 italic text-[10px] py-4">NO ACES RECORDED YET. BE THE FIRST.</div>}
                </div>
              </div>

              {/* BUILDER CREDIT */}
              <div className="mt-16 flex flex-col items-center gap-4">
                <a 
                  href="https://base.app/profile/Toky0.base.eth" 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  className="group flex flex-col items-center gap-2 pointer-events-auto transition-all"
                >
                  <span className="text-gray-600 text-[9px] uppercase tracking-widest group-hover:text-cyan-400 transition-colors">Combat System Architect</span>
                  <span className="text-cyan-500/60 text-[12px] font-black tracking-[0.2em] border-b border-cyan-500/20 group-hover:text-white group-hover:border-white transition-all">
                    Built by Toky0.base.eth
                  </span>
                </a>
              </div>
            </div>
          </div>
        )}

        {/* GAME OVER SCREEN */}
        {gameState.status === GameStatus.GAMEOVER && (
          <div className="absolute inset-0 bg-red-950/90 backdrop-blur-lg flex flex-col items-center justify-center text-center z-[140] p-8 pointer-events-auto">
            <h2 className="text-5xl sm:text-8xl text-white mb-6 retro-text leading-tight">MISSION FAILED</h2>
            <div className="text-xl sm:text-3xl mb-12 text-cyan-400 font-black tracking-[0.3em] uppercase">PILOT: {username || 'UNIDENTIFIED'} • SCORE: {gameState.score.toLocaleString()}</div>
            
            <div className="flex flex-wrap gap-6 justify-center mb-12">
              <button onClick={startGame} className="px-14 py-6 bg-white text-black font-black text-xl hover:bg-gray-200 active:scale-95 shadow-[0_0_50px_rgba(255,255,255,0.4)] border-4 border-black rounded-xl transition-all">RE-ENGAGE</button>
              <button onClick={goHome} className="px-14 py-6 bg-purple-700 text-white font-black text-xl hover:bg-purple-600 active:scale-95 shadow-[0_0_50px_rgba(126,34,206,0.4)] border-4 border-black rounded-xl transition-all">BASE COMMAND</button>
            </div>
          </div>
        )}
      </div>
      
      {/* Footer System Message */}
      <div className="w-full text-center text-[9px] text-gray-800 tracking-[0.6em] py-6 uppercase pointer-events-none border-t border-gray-900 bg-black z-[10]">Sector 9 Defense Initiative • Tactical Uplink Stable</div>
      
      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 6px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: rgba(0, 0, 0, 0.4); }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #06b6d4; border-radius: 10px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #22d3ee; }
      `}</style>
    </div>
  );
};

export default App;
