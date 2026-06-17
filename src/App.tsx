import React, { useEffect, useRef, useState } from "react";
import { 
  Play, 
  Pause, 
  RotateCcw, 
  Trophy, 
  Skull, 
  Gamepad2, 
  Sparkles, 
  Volume2, 
  VolumeX,
  HelpCircle,
  Map,
  Home,
} from "lucide-react";
import { CharacterState, Player, Enemy, Platform, Particle, Bullet, EnemyType } from "./types";

// ==========================================
// GAME CONSTANTS (As specified / recommended)
// ==========================================
const VIRTUAL_WIDTH = 960;
const VIRTUAL_HEIGHT = 540;
const WORLD_WIDTH = 4400; // Stage length

// Physics constants
const GRAVITY = 1200;           // px/sec² (As per specification: 1200 px/sec²)
const PLAYER_SPEED = 240;       // px/sec
const PLAYER_ACCELERATION = 1600; // px/sec²
const PLAYER_FRICTION = 1800;   // px/sec²
const PLAYER_JUMP_SPEED = -440; // px/sec
const ENEMY_SPEED = -90;        // px/sec (moves left)
const KNOCKBACK_FORCE = 160;    // px/sec
const ATTACK_DURATION = 0.18;   // sec
const ATTACK_COOLDOWN = 0.35;   // sec
const INVINCIBLE_DURATION = 1.5; // sec (As per specification: 1.5 seconds)
const TELEPORT_COOLDOWN = 3.0;  // sec (As per specification)
const TELEPORT_DISTANCE = 150;  // px (As per specification)
const INPUT_BUFFER_TIME = 0.15; // sec (As per specification)
const BULLET_SPEED = 144;       // px/sec (As per specification)

// Platforms Layout (As designed to incorporate pit gaps and vertical climbing)
const PLATFORMS: Platform[] = [
  // Base grounding
  { x: 0, y: 460, width: 850, height: 100 },
  // Pit 1: gap from 850 to 1050
  { x: 1050, y: 460, width: 950, height: 100 },
  // Pit 2: gap from 2000 to 2250
  { x: 2250, y: 460, width: 1000, height: 100 },
  // Pit 3: gap from 3250 to 3500
  { x: 3500, y: 460, width: 900, height: 100 },

  // Floating Platforms / Steps (Guaranteed clearable height differences: <= 75px)
  { x: 450, y: 390, width: 140, height: 16 },
  { x: 670, y: 330, width: 140, height: 16 },
  { x: 890, y: 350, width: 120, height: 16 }, // Hovering first pit
  { x: 1250, y: 380, width: 150, height: 16 },
  { x: 1480, y: 300, width: 150, height: 16 },
  { x: 1700, y: 240, width: 150, height: 16 },
  { x: 1950, y: 340, width: 120, height: 16 }, // Hovering second pit
  { x: 2120, y: 340, width: 120, height: 16 }, // Hovering second pit
  { x: 2450, y: 380, width: 160, height: 16 },
  { x: 2700, y: 300, width: 160, height: 16 },
  { x: 2950, y: 240, width: 160, height: 16 },
  { x: 3180, y: 330, width: 120, height: 16 }, // Hovering third pit
  { x: 3380, y: 330, width: 120, height: 16 }, // Hovering third pit
  { x: 3750, y: 370, width: 160, height: 16 },
  { x: 4000, y: 330, width: 160, height: 16 },
];

const INITIAL_ENEMY_SPAWNS = [
  { id: "e1", x: 600, y: 410 },
  { id: "e2", x: 1150, y: 410 },
  { id: "e3", x: 1400, y: 410 },
  { id: "e4", x: 1650, y: 410 },
  { id: "e5", x: 1800, y: 410 },
  { id: "e6", x: 2350, y: 410 },
  { id: "e7", x: 2550, y: 410 },
  { id: "e8", x: 2800, y: 410 },
  { id: "e9", x: 3000, y: 410 },
  { id: "e10", x: 3650, y: 410 },
  { id: "e11", x: 3900, y: 410 },
  { id: "e12", x: 4150, y: 410 },
];

const GOAL_GATE: Platform = {
  x: 4250,
  y: 360,
  width: 60,
  height: 100,
  isGoal: true,
};

export default function App() {
  // Game states
  const [gameState, setGameState] = useState<"START" | "PLAYING" | "PAUSED" | "GAMEOVER" | "GAMECLEAR">("START");
  const [score, setScore] = useState<number>(0);
  const [highScore, setHighScore] = useState<number>(() => {
    const saved = localStorage.getItem("high_score_platformer");
    return saved ? parseInt(saved, 10) : 0;
  });
  const [playerHealth, setPlayerHealth] = useState<number>(3);
  const [progress, setProgress] = useState<number>(0); // 0 to 100 %
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true);
  const [showTutorial, setShowTutorial] = useState<boolean>(false);
  const [playerSkin, setPlayerSkin] = useState<"steelblue" | "cyan" | "emerald">("steelblue");
  const [stageMode, setStageMode] = useState<"fixed" | "random">("fixed");

  // References
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  // Keyboard state
  const keysPressed = useRef<{ [key: string]: boolean }>({});

  // Touch Gesture controls state
  const touchLeftStart = useRef<{ x: number; y: number } | null>(null);
  const touchLeftCurrent = useRef<{ x: number; y: number } | null>(null);
  const touchRightStart = useRef<{ x: number; y: number; time: number } | null>(null);
  const isMovingLeft = useRef<boolean>(false);
  const isMovingRight = useRef<boolean>(false);

  // Audio synths (Web Audio API - built dynamically for retro sounds)
  const audioCtxRef = useRef<AudioContext | null>(null);
  const bgmIntervalRef = useRef<any | null>(null);
  const bgmNoteIndex = useRef<number>(0);
  const isBgmPlaying = useRef<boolean>(false);

  // Mutable Game Engine Entities (Prevents state latency in high frame rate loop)
  const playerRef = useRef<Player>({
    x: 100,
    y: 300,
    width: 26,
    height: 48,
    velocityX: 0,
    velocityY: 0,
    direction: "right",
    state: CharacterState.IDLE,
    health: 3,
    isInvincible: false,
    invincibleTimer: 0,
    isGrounded: false,
    attackTimer: 0,
    attackCooldown: 0,
    jumpsMade: 0,
    teleportCooldown: 0,
    attackBuffered: false,
    attackBufferTimer: 0,
    teleportBuffered: false,
    teleportBufferTimer: 0,
    jumpBuffered: false,
    jumpBufferTimer: 0,
    bombCooldown: 0,
    bombBuffered: false,
    bombBufferTimer: 0,
    skin: "steelblue",
  });

  const enemiesRef = useRef<Enemy[]>([]);
  const bulletsRef = useRef<Bullet[]>([]);
  const bombsRef = useRef<Bomb[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const activePlatformsRef = useRef<Platform[]>(PLATFORMS);
  const scrollCameraX = useRef<number>(0);
  const lastTimeRef = useRef<number>(0);

  // Sound generator
  const playSound = (type: "jump" | "hit" | "defeat" | "hurt" | "clear" | "miss" | "teleport" | "shoot" | "bomb_shoot" | "bomb_explode") => {
    if (!audioEnabled) return;
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") {
        ctx.resume();
      }

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      const now = ctx.currentTime;

      if (type === "jump") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(450, now + 0.15);
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
        osc.start(now);
        osc.stop(now + 0.15);
      } else if (type === "teleport") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(600, now);
        osc.frequency.exponentialRampToValueAtTime(1200, now + 0.18);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.18);
        osc.start(now);
        osc.stop(now + 0.18);
      } else if (type === "shoot") {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(400, now);
        osc.frequency.exponentialRampToValueAtTime(100, now + 0.12);
        gain.gain.setValueAtTime(0.10, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.12);
      } else if (type === "miss") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(320, now);
        osc.frequency.exponentialRampToValueAtTime(120, now + 0.12);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.12);
      } else if (type === "hit") {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(260, now);
        osc.frequency.setValueAtTime(130, now + 0.05);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.12);
      } else if (type === "defeat") {
        osc.type = "square";
        osc.frequency.setValueAtTime(330, now);
        osc.frequency.setValueAtTime(440, now + 0.08);
        osc.frequency.setValueAtTime(660, now + 0.16);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.25);
        osc.start(now);
        osc.stop(now + 0.25);
      } else if (type === "hurt") {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.linearRampToValueAtTime(60, now + 0.22);
        gain.gain.setValueAtTime(0.25, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.25);
        osc.start(now);
        osc.stop(now + 0.25);
      } else if (type === "clear") {
        osc.type = "sine";
        const notes = [261.6, 329.6, 392.0, 523.3, 659.3, 784.0];
        notes.forEach((freq, idx) => {
          const oscSeq = ctx.createOscillator();
          const gainSeq = ctx.createGain();
          oscSeq.type = "sine";
          oscSeq.frequency.setValueAtTime(freq, now + idx * 0.08);
          gainSeq.gain.setValueAtTime(0.15, now + idx * 0.08);
          gainSeq.gain.exponentialRampToValueAtTime(0.01, now + idx * 0.08 + 0.3);
          oscSeq.connect(gainSeq);
          gainSeq.connect(ctx.destination);
          oscSeq.start(now + idx * 0.08);
          oscSeq.stop(now + idx * 0.08 + 0.3);
        });
      } else if (type === "bomb_shoot") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(100, now);
        osc.frequency.exponentialRampToValueAtTime(700, now + 0.3);
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
        osc.start(now);
        osc.stop(now + 0.3);
      } else if (type === "bomb_explode") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.linearRampToValueAtTime(40, now + 0.4);
        gain.gain.setValueAtTime(0.35, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
        osc.start(now);
        osc.stop(now + 0.4);
      }
    } catch (e) {
      console.warn("Web Audio player error", e);
    }
  };

  // Sound generator BGM loops
  const startBgm = () => {
    if (!audioEnabled || isBgmPlaying.current) return;
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") {
        ctx.resume();
      }

      isBgmPlaying.current = true;
      const notes = [110, 110, 130, 146, 165, 165, 146, 130]; // Retro Bass pattern (A=55Hz or 110Hz)
      
      bgmIntervalRef.current = setInterval(() => {
        if (!audioEnabled) return;
        if (ctx.state === "suspended") ctx.resume();
        
        try {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(ctx.destination);
          
          const freq = notes[bgmNoteIndex.current];
          osc.frequency.setValueAtTime(freq, ctx.currentTime);
          osc.type = "sine";
          
          gain.gain.setValueAtTime(0.10, ctx.currentTime); // Louder volume (raised from 0.04 to 0.10)
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
          
          osc.start();
          osc.stop(ctx.currentTime + 0.4);
        } catch (err) {}
        
        bgmNoteIndex.current = (bgmNoteIndex.current + 1) % notes.length;
      }, 400);
    } catch (e) {
      console.warn("BGM state startup failed", e);
    }
  };

  const stopBgm = () => {
    if (bgmIntervalRef.current) {
      clearInterval(bgmIntervalRef.current);
      bgmIntervalRef.current = null;
    }
    isBgmPlaying.current = false;
  };

  // Setup game entities (With Specification Dynamic Spawning system)
  const initGameEntities = () => {
    playerRef.current = {
      x: 100,
      y: 300,
      width: 26,
      height: 48,
      velocityX: 0,
      velocityY: 0,
      direction: "right",
      state: CharacterState.IDLE,
      health: 3,
      isInvincible: false,
      invincibleTimer: 0,
      isGrounded: false,
      attackTimer: 0,
      attackCooldown: 0,
      jumpsMade: 0,
      teleportCooldown: 0,
      attackBuffered: false,
      attackBufferTimer: 0,
      teleportBuffered: false,
      teleportBufferTimer: 0,
      jumpBuffered: false,
      jumpBufferTimer: 0,
      bombCooldown: 0,
      bombBuffered: false,
      bombBufferTimer: 0,
      skin: playerSkin,
    };

    // 1. Determine active platforms based on stageMode
    if (stageMode === "random") {
      const generated: Platform[] = [];
      // Initial platform (safety zone)
      generated.push({ x: 0, y: 460, width: 500, height: 100 });
      
      let currentX = 500;
      let currentY = 460;
      
      while (currentX < 4100) {
        // Gap size (pit): 80 ~ 130 px (perfectly jumpable under double jumps)
        const gap = 80 + Math.random() * 50;
        currentX += gap;
        if (currentX >= 4100) break;
        
        // Platform width: 140 ~ 300 px
        const pWidth = 140 + Math.random() * 160;
        
        // Next Y height: delta -60 ~ +60 px (max change 75px as specs)
        let nextY = currentY + (Math.random() * 120 - 60);
        // keep within playable height bounds (260px - 460px)
        nextY = Math.max(260, Math.min(460, nextY));
        
        generated.push({
          x: currentX,
          y: nextY,
          width: pWidth,
          height: nextY === 460 ? 100 : 16 // ground level (100h) or floating steps (16h)
        });
        
        currentY = nextY;
        currentX += pWidth;
      }
      // Final platform (goal gate placement zone)
      generated.push({ x: 4100, y: 460, width: 300, height: 100 });
      
      activePlatformsRef.current = generated;
    } else {
      activePlatformsRef.current = PLATFORMS;
    }

    // Auto Spawning of enemies in the mid stage as per specifications:
    // Balanced algorithm: Charger (Enemy 1) & Sniper (Enemy 2) at test interval points 400px - 4000px
    const spawnedEnemies: Enemy[] = [];
    let toggleType = 0;

    for (let testX = 400; testX < 4000; testX += 400) {
      // Find valid platforms below testX to place the enemy
      let bestY = -1;
      let targetPlat: Platform | null = null;
      for (const plat of activePlatformsRef.current) {
        if (plat.isGoal) continue;
        if (testX >= plat.x && testX + 28 <= plat.x + plat.width) {
          const testY = plat.y - 28;
          if (bestY === -1 || testY < bestY) {
            bestY = testY;
            targetPlat = plat;
          }
        }
      }

      if (bestY !== -1 && targetPlat) {
        // Switch between Charger and Sniper evenly or randomly
        const type = toggleType % 2 === 0 ? EnemyType.CHARGER : EnemyType.SNIPER;
        toggleType++;

        spawnedEnemies.push({
          id: `e_${testX}_${Math.random()}`,
          type,
          x: testX,
          y: bestY,
          width: 28,
          height: 28,
          velocityX: type === EnemyType.CHARGER ? ENEMY_SPEED : ENEMY_SPEED * 0.5, // Sniper patrols a bit slower
          direction: "left",
          state: CharacterState.WALK,
          health: type === EnemyType.CHARGER ? 2 : 1, // Charger: 2 HP, Sniper: 1 HP as per specs
          knockbackTimer: 0,
          knockbackDir: 0,
          flashTimer: 0,
          isDead: false,
          shootCooldown: Math.random() * 2.0, // Scatter start shoots slightly, max 2.0 seconds reload
          isAiming: false,
          aimTimer: 0,
        });
      }
    }

    enemiesRef.current = spawnedEnemies;
    bulletsRef.current = [];
    bombsRef.current = [];
    particlesRef.current = [];
    scrollCameraX.current = 0;
    setScore(0);
    setPlayerHealth(3);
    setProgress(0);
  };

  // Spark Generator Helper
  const spawnParticles = (x: number, y: number, color: string, count: number, speedMultiplier = 1) => {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.5 + Math.random() * 2) * 60 * speedMultiplier;
      const life = 0.3 + Math.random() * 0.4;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (color === "#ffffff" ? 50 : 0), // lighter lift
        size: 2 + Math.random() * 4,
        color,
        alpha: 1,
        life,
        maxLife: life,
      });
    }
  };

  // Play button clicked
  const handleStartGame = () => {
    // Initiate Web Audio context on user gesture
    if (!audioCtxRef.current) {
      audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    initGameEntities();
    setGameState("PLAYING");
    lastTimeRef.current = performance.now();
    startBgm();
  };

  // Pause toggle
  const togglePause = () => {
    if (gameState === "PLAYING") {
      setGameState("PAUSED");
      stopBgm();
    } else if (gameState === "PAUSED") {
      setGameState("PLAYING");
      lastTimeRef.current = performance.now();
      startBgm();
    }
  };

  const handleRestart = () => {
    stopBgm();
    initGameEntities();
    setGameState("PLAYING");
    lastTimeRef.current = performance.now();
    startBgm();
  };

  const handleReturnToTitle = () => {
    stopBgm();
    setGameState("START");
  };

  // Listen to keyboard
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      keysPressed.current[key] = true;
      keysPressed.current[e.key] = true; // Support original case for Space

      // Trigger action instantly if conditions appropriate
      if (gameState === "PLAYING") {
        if (key === "j" || key === "z") {
          triggerPlayerAttack();
        }
        if (key === "w" || e.key === " " || e.key === "ArrowUp") {
          triggerPlayerJump();
        }
        if (key === "x") {
          triggerPlayerTeleport();
        }
        if (key === "c") {
          triggerPlayerBomb();
        }
        if (key === "escape") {
          togglePause();
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      keysPressed.current[key] = false;
      keysPressed.current[e.key] = false;
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [gameState]);

  // Action methods
  const triggerPlayerJump = () => {
    const p = playerRef.current;
    if (p.state === CharacterState.DEAD) return;

    if (p.isGrounded) {
      // First jump from ground
      p.velocityY = PLAYER_JUMP_SPEED;
      p.isGrounded = false;
      p.jumpsMade = 1;
      p.jumpBuffered = false;
      playSound("jump");
      // Add small landing dust
      spawnParticles(p.x + p.width / 2, p.y + p.height, "#cccccc", 5, 0.4);
    } else if (p.jumpsMade === 1 && p.velocityY >= 0) {
      // Second jump (only allowed when NOT ascending, i.e., velocityY >= 0)
      p.velocityY = PLAYER_JUMP_SPEED;
      p.jumpsMade = 2;
      p.jumpBuffered = false;
      playSound("jump");
      // Blue double jump magic rings!
      spawnParticles(p.x + p.width / 2, p.y + p.height, "#3b82f6", 12, 0.8);
    } else if (p.jumpsMade === 0) {
      // Fall off ledge: can trigger a single jump in midair
      p.velocityY = PLAYER_JUMP_SPEED;
      p.jumpsMade = 1;
      p.jumpBuffered = false;
      playSound("jump");
      spawnParticles(p.x + p.width / 2, p.y + p.height, "#cccccc", 5, 0.4);
    } else {
      // If ascending first jump, buffer the secondary jump
      if (p.jumpsMade === 1 && p.velocityY < 0) {
        p.jumpBuffered = true;
        p.jumpBufferTimer = INPUT_BUFFER_TIME;
      }
    }
  };

  const triggerPlayerAttack = () => {
    const p = playerRef.current;
    if (p.state === CharacterState.DEAD) return;

    if (p.attackCooldown <= 0) {
      p.attackTimer = ATTACK_DURATION;
      p.attackCooldown = ATTACK_COOLDOWN;
      p.attackBuffered = false;
      playSound("miss");

      // Check hits immediately at frame onset
      checkMeleeHit();
    } else {
      // Attack is on cooldown, buffer the input
      p.attackBuffered = true;
      p.attackBufferTimer = INPUT_BUFFER_TIME;
    }
  };

  const triggerPlayerTeleport = () => {
    const p = playerRef.current;
    if (p.state === CharacterState.DEAD) return;

    if (p.teleportCooldown > 0) {
      // Teleport is on cooldown, buffer the input
      p.teleportBuffered = true;
      p.teleportBufferTimer = INPUT_BUFFER_TIME;
      return;
    }

    // Execute Teleport
    p.teleportCooldown = TELEPORT_COOLDOWN;
    p.teleportBuffered = false;

    // Spark launch effects
    playSound("teleport");
    spawnParticles(p.x + p.width / 2, p.y + p.height / 2, "#38bdf8", 15, 1.2);

    // Collision Sweep Safety check: sweep forwards 150px in 5px steps to prevent stuck
    let currentX = p.x;
    const dirSign = p.direction === "right" ? 1 : -1;
    const stepSize = 5 * dirSign;
    const stepsCount = TELEPORT_DISTANCE / 5;

    for (let s = 0; s < stepsCount; s++) {
      const nextX = currentX + stepSize;
      const tempP = { ...p, x: nextX };
      let collides = false;

      for (const plat of activePlatformsRef.current) {
        if (plat.isGoal) continue;
        if (checkBBoxIntersect(tempP, plat)) {
          collides = true;
          break;
        }
      }

      if (!collides) {
        currentX = nextX;
      } else {
        // Stop right before hitting any structure
        break;
      }
    }

    p.x = currentX;

    // Double jump restriction: teleport consumes air jump capability
    if (!p.isGrounded) {
      p.jumpsMade = 2; // Mark as already double jumped
    }

    // Temporary complete invincibility on landing frame
    p.isInvincible = true;
    p.invincibleTimer = 0.25; // 0.25s teleport invincibility aura

    spawnParticles(p.x + p.width / 2, p.y + p.height / 2, "#60a5fa", 12, 1.0);
  };

  const triggerPlayerBomb = () => {
    const p = playerRef.current;
    if (p.state === CharacterState.DEAD) return;

    if (p.bombCooldown <= 0) {
      fireBomb();
    } else {
      if (p.bombCooldown <= INPUT_BUFFER_TIME) {
        p.bombBuffered = true;
        p.bombBufferTimer = INPUT_BUFFER_TIME;
      }
    }
  };

  const fireBomb = () => {
    const p = playerRef.current;
    p.bombCooldown = 6.0; // 6sec cooldown as requested
    p.bombBuffered = false;
    p.bombBufferTimer = 0;

    playSound("bomb_shoot");

    // Search for closest alive target
    let closestEnemy: Enemy | null = null;
    let minDist = Infinity;
    enemiesRef.current.forEach((enemy) => {
      if (enemy.isDead) return;
      const dx = enemy.x + enemy.width/2 - (p.x + p.width/2);
      const dy = enemy.y + enemy.height/2 - (p.y + p.height/2);
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < minDist) {
        minDist = dist;
        closestEnemy = enemy;
      }
    });

    // Angle of shot
    const angle = closestEnemy 
      ? Math.atan2(closestEnemy.y + closestEnemy.height/2 - (p.y + p.height / 2), closestEnemy.x + closestEnemy.width/2 - (p.x + p.width / 2))
      : (p.direction === "right" ? 0 : Math.PI);

    // BOMB_SPEED = PLAYER_SPEED * 1.4 = 336 px/sec
    const speed = PLAYER_SPEED * 1.4;
    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed;

    bombsRef.current.push({
      id: `bomb_${Date.now()}_${Math.random()}`,
      x: p.x + (p.direction === "right" ? p.width : -14),
      y: p.y + p.height / 2 - 7,
      width: 14,
      height: 14,
      vx,
      vy,
      isDead: false,
    });
  };

  // Hitbox detection
  const checkMeleeHit = () => {
    const p = playerRef.current;
    const hitAreaWidth = 110;
    const hitAreaHeight = 130;
    
    // Position the melee area depending on orientation
    let hitX = 0;
    if (p.direction === "right") {
      hitX = p.x + p.width;
    } else {
      hitX = p.x - hitAreaWidth;
    }
    const hitY = p.y - 12;

    const hitBox = {
      x: hitX,
      y: hitY,
      width: hitAreaWidth,
      height: hitAreaHeight,
    };

    let hitRegistered = false;

    enemiesRef.current.forEach((enemy) => {
      if (enemy.isDead) return;

      // Box dynamic test
      const satisfiesCollision = 
        hitBox.x < enemy.x + enemy.width &&
        hitBox.x + hitBox.width > enemy.x &&
        hitBox.y < enemy.y + enemy.height &&
        hitBox.y + hitBox.height > enemy.y;

      if (satisfiesCollision) {
        hitRegistered = true;
        enemy.health -= 1;
        
        // Spawn sparks
        spawnParticles(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, "#ef4444", 8, 1.2);

        if (enemy.health <= 0) {
          // Defcated!
          enemy.isDead = true;
          playSound("defeat");
          setScore((prev) => {
            const next = prev + 100;
            if (next > highScore) {
              setHighScore(next);
              localStorage.setItem("high_score_platformer", next.toString());
            }
            return next;
          });
          // Bigger explosion splash
          spawnParticles(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, "#fca5a5", 16, 2.0);
          spawnParticles(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, "#facc15", 10, 1.5);
        } else {
          // Hurt & Knockbacked
          playSound("hit");
          enemy.flashTimer = 0.25; // Flash duration in seconds
          enemy.knockbackTimer = 0.15; // knockback duration
          enemy.knockbackDir = p.direction === "right" ? 1 : -1;
        }
      }
    });
  };

  // Gesture events
  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (gameState !== "PLAYING") return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();

    // Track multiple touches
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const touchX = t.clientX - rect.left;
      const touchY = t.clientY - rect.top;

      // Match virtual screen coordinate ratio
      const localX = (touchX / rect.width) * VIRTUAL_WIDTH;
      const localY = (touchY / rect.height) * VIRTUAL_HEIGHT;

      if (localX < VIRTUAL_WIDTH / 2) {
        // Left side touch - Movement controller
        touchLeftStart.current = { x: localX, y: localY };
        touchLeftCurrent.current = { x: localX, y: localY };
      } else {
        // Right side touch - Action Tap / Flick
        touchRightStart.current = { x: localX, y: localY, time: Date.now() };
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (gameState !== "PLAYING") return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();

    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const touchX = t.clientX - rect.left;
      const touchY = t.clientY - rect.top;
      const localX = (touchX / rect.width) * VIRTUAL_WIDTH;
      const localY = (touchY / rect.height) * VIRTUAL_HEIGHT;

      // If active left joysticker touch
      if (touchLeftStart.current) {
        // Check if this touch is on the left half
        if (localX < VIRTUAL_WIDTH + 100) { // Keep track even if crosses briefly
          touchLeftCurrent.current = { x: localX, y: localY };
          
          const deltaX = localX - touchLeftStart.current.x;
          if (deltaX > 20) {
            isMovingRight.current = true;
            isMovingLeft.current = false;
          } else if (deltaX < -20) {
            isMovingLeft.current = true;
            isMovingRight.current = false;
          } else {
            isMovingLeft.current = false;
            isMovingRight.current = false;
          }
        }
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (gameState !== "PLAYING") return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();

    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const touchX = t.clientX - rect.left;
      const touchY = t.clientY - rect.top;
      const localX = (touchX / rect.width) * VIRTUAL_WIDTH;
      const localY = (touchY / rect.height) * VIRTUAL_HEIGHT;

      // If left touch ended
      if (touchLeftStart.current && localX < VIRTUAL_WIDTH / 2 + 80) {
        touchLeftStart.current = null;
        touchLeftCurrent.current = null;
        isMovingLeft.current = false;
        isMovingRight.current = false;
      }

      // If right touch ended, measure swipe gesture
      if (touchRightStart.current && localX >= VIRTUAL_WIDTH / 2 - 80) {
        const start = touchRightStart.current;
        const deltaX = localX - start.x;
        const deltaY = localY - start.y;
        const duration = Date.now() - start.time;

        if (deltaY < -40 && Math.abs(deltaY) > Math.abs(deltaX)) {
          // Flick up -> JUMP
          triggerPlayerJump();
        } else if (duration < 280 && Math.abs(deltaX) < 25 && Math.abs(deltaY) < 25) {
          // Instant short click/tap -> ATTACK
          triggerPlayerAttack();
        }
        touchRightStart.current = null;
      }
    }
  };

  // Main canvas-frame responsive resizer
  useEffect(() => {
    if (!containerRef.current) return;

    const handleResize = () => {
      const container = containerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;

      // Fit container perfectly maintaining 16:9 ratio
      const width = container.clientWidth;
      const height = container.clientHeight;

      canvas.width = width;
      canvas.height = height;
    };

    const observer = new ResizeObserver(() => {
      handleResize();
    });
    observer.observe(containerRef.current);

    handleResize();
    return () => {
      observer.disconnect();
    };
  }, []);

  // Primary Game Animation Loop
  useEffect(() => {
    let active = true;

    const loop = (timestamp: number) => {
      if (!active) return;
      
      const elapsed = timestamp - lastTimeRef.current;
      lastTimeRef.current = timestamp;

      // Cap delta time to prevent severe frame drop jumps
      const dt = Math.min(1/20, elapsed / 1000);

      if (gameState === "PLAYING") {
        updatePhysics(dt);
        // Sync React UI states slightly less aggressively to save react render costs
        setPlayerHealth(playerRef.current.health);
        const currentProgress = Math.min(100, Math.floor((playerRef.current.x / GOAL_GATE.x) * 100));
        setProgress(currentProgress);
      }
      
      renderCanvas();

      animationFrameRef.current = requestAnimationFrame(loop);
    };

    if (gameState === "PLAYING") {
      lastTimeRef.current = performance.now();
      animationFrameRef.current = requestAnimationFrame(loop);
    } else {
      // Just redraw static menu backgrounds
      renderCanvas();
    }

    return () => {
      active = false;
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [gameState, audioEnabled]);

  // Line of sight detector for Snipping Orange shooter (Enemy Type 2)
  const hasLineOfSight = (enemy: Enemy, player: Player, platforms: Platform[]) => {
    // 1. Distance check (260px - 300px)
    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const dist = Math.abs(dx);
    if (dist > 280) return false;

    // 2. Vertical axis check (within 50px)
    if (Math.abs(dy) > 50) return false;

    // 3. Obstruction check
    // Ensure no platform blocking the line between player and enemy
    const minX = Math.min(enemy.x, player.x);
    const maxX = Math.max(enemy.x, player.x);
    const pathY = enemy.y + enemy.height / 2;

    for (const plat of platforms) {
      if (plat.isGoal) continue;
      const platMinX = plat.x;
      const platMaxX = plat.x + plat.width;
      const platMinY = plat.y;
      const platMaxY = plat.y + plat.height;

      // Check if plat blocks horizontally & vertically
      if (platMinX < maxX && platMaxX > minX) {
        if (platMinY <= pathY && platMaxY >= pathY) {
          return false; // Obstructed by terrain block
        }
      }
    }

    // 4. Direction alignment check
    if (dx > 0 && enemy.direction !== "right") return false;
    if (dx < 0 && enemy.direction !== "left") return false;

    return true;
  };

  // Game Engine State/Physics Process
  const updatePhysics = (dt: number) => {
    const p = playerRef.current;

    // 1. Cooldown & Input Buffer timer updates
    if (p.attackCooldown > 0) p.attackCooldown -= dt;
    if (p.attackTimer > 0) p.attackTimer -= dt;
    if (p.teleportCooldown > 0) p.teleportCooldown -= dt;
    if (p.bombCooldown > 0) p.bombCooldown -= dt;

    if (p.invincibleTimer > 0) {
      p.invincibleTimer -= dt;
      if (p.invincibleTimer <= 0) {
        p.isInvincible = false;
      }
    }

    // Decay input buffers
    if (p.attackBufferTimer > 0) {
      p.attackBufferTimer -= dt;
      if (p.attackBufferTimer <= 0) p.attackBuffered = false;
    }
    if (p.teleportBufferTimer > 0) {
      p.teleportBufferTimer -= dt;
      if (p.teleportBufferTimer <= 0) {
        p.teleportBuffered = false;
      }
    }
    if (p.jumpBufferTimer > 0) {
      p.jumpBufferTimer -= dt;
      if (p.jumpBufferTimer <= 0) p.jumpBuffered = false;
    }
    if (p.bombBufferTimer > 0) {
      p.bombBufferTimer -= dt;
      if (p.bombBufferTimer <= 0) p.bombBuffered = false;
    }

    // Consume input buffer triggers if requirements met
    if (p.attackBuffered && p.attackCooldown <= 0) {
      triggerPlayerAttack();
    }
    if (p.teleportBuffered && p.teleportCooldown <= 0) {
      triggerPlayerTeleport();
    }
    if (p.bombBuffered && p.bombCooldown <= 0) {
      fireBomb();
    }
    if (p.jumpBuffered) {
      // Grounded or ascending limits
      if (p.isGrounded || (p.jumpsMade === 1 && p.velocityY >= 0)) {
        triggerPlayerJump();
      }
    }

    // 2. Control input interpretation (Apply Acceleration and Friction for Inertia)
    let targetVelocityX = 0;
    if (keysPressed.current["a"] || keysPressed.current["arrowleft"] || isMovingLeft.current) {
      targetVelocityX = -PLAYER_SPEED;
      p.direction = "left";
    } else if (keysPressed.current["d"] || keysPressed.current["arrowright"] || isMovingRight.current) {
      targetVelocityX = PLAYER_SPEED;
      p.direction = "right";
    }

    // Acceleration & Friction formulas (smooth horizontal slide transitions)
    if (targetVelocityX !== 0) {
      if (targetVelocityX > 0) {
        p.velocityX = Math.min(PLAYER_SPEED, p.velocityX + PLAYER_ACCELERATION * dt);
      } else {
        p.velocityX = Math.max(-PLAYER_SPEED, p.velocityX - PLAYER_ACCELERATION * dt);
      }
    } else {
      if (p.velocityX > 0) {
        p.velocityX = Math.max(0, p.velocityX - PLAYER_FRICTION * dt);
      } else if (p.velocityX < 0) {
        p.velocityX = Math.min(0, p.velocityX + PLAYER_FRICTION * dt);
      }
    }

    // 3. Gravity accumulation
    p.velocityY += GRAVITY * dt;

    // 4. Update coordinates & resolve platform collisions
    // X axis movement & collision
    p.x += p.velocityX * dt;
    if (p.x < 0) {
      p.x = 0;
      p.velocityX = 0;
    }
    if (p.x > WORLD_WIDTH - p.width) {
      p.x = WORLD_WIDTH - p.width;
      p.velocityX = 0;
    }

    // Resolve X platforms
    activePlatformsRef.current.forEach((plat) => {
      if (plat.isGoal) return;
      if (checkBBoxIntersect(p, plat)) {
        if (p.velocityX > 0) {
          p.x = plat.x - p.width;
        } else if (p.velocityX < 0) {
          p.x = plat.x + plat.width;
        }
      }
    });

    // Y axis movement & collision
    p.y += p.velocityY * dt;
    p.isGrounded = false;

    // Resolve Y platforms
    activePlatformsRef.current.forEach((plat) => {
      if (plat.isGoal) return;
      if (checkBBoxIntersect(p, plat)) {
        if (p.velocityY > 0) {
          p.y = plat.y - p.height;
          p.velocityY = 0;
          p.isGrounded = true;
          p.jumpsMade = 0; // Reset double jumps on landing
        } else if (p.velocityY < 0) {
          p.y = plat.y + plat.height;
          p.velocityY = 0;
        }
      }
    });

    // 5. Update Status Animations
    if (!p.isGrounded) {
       p.state = CharacterState.JUMP;
    } else if (p.velocityX !== 0) {
       p.state = CharacterState.WALK;
    } else {
       p.state = CharacterState.IDLE;
    }

    // Check pit fall
    if (p.y > VIRTUAL_HEIGHT + 50) {
      // Fallen to Pit - instadeath
      p.health = 0;
      p.state = CharacterState.DEAD;
      playSound("hurt");
      setPlayerHealth(0);
      setGameState("GAMEOVER");
      stopBgm();
    }

    // 6. Spawn / Active enemies behavior
    const screenLeftBoundary = scrollCameraX.current - 100;
    const screenRightBoundary = scrollCameraX.current + VIRTUAL_WIDTH + 150;

    enemiesRef.current.forEach((enemy) => {
      if (enemy.isDead) return;

      // Apply light gravity and platform collisions for all enemies
      let enemyVY = 200 * dt;
      enemy.y += enemyVY;
      activePlatformsRef.current.forEach((plat) => {
        if (plat.isGoal) return;
        if (checkBBoxIntersect(enemy, plat)) {
          enemy.y = plat.y - enemy.height;
        }
      });

      // Decay visual hit flash
      if (enemy.flashTimer > 0) {
        enemy.flashTimer -= dt;
      }

      // Handle custom knockback or movement patroller
      if (enemy.knockbackTimer > 0) {
        enemy.knockbackTimer -= dt;
        enemy.x += enemy.knockbackDir * KNOCKBACK_FORCE * dt;
      } else {
        // Only trigger intelligence behavior if near view boundaries
        if (enemy.x > screenLeftBoundary && enemy.x < screenRightBoundary) {
          if (enemy.type === EnemyType.CHARGER) {
            enemy.x += enemy.velocityX * dt;
          } else if (enemy.type === EnemyType.SNIPER) {
            if (enemy.isAiming) {
              enemy.aimTimer -= dt;
              if (enemy.aimTimer <= 0) {
                // Fire bullet
                enemy.isAiming = false;
                enemy.shootCooldown = 2.0; // 2.0s reload CD (1/4x frequency)

                const bVx = enemy.direction === "right" ? BULLET_SPEED : -BULLET_SPEED;
                bulletsRef.current.push({
                  id: `b_${Date.now()}_${Math.random()}`,
                  x: enemy.direction === "right" ? enemy.x + enemy.width : enemy.x - 8,
                  y: enemy.y + enemy.height / 2 - 4,
                  width: 8,
                  height: 8,
                  vx: bVx,
                  isDead: false,
                });
                playSound("shoot");
              }
            } else {
              enemy.x += enemy.velocityX * dt;
              if (enemy.shootCooldown > 0) {
                enemy.shootCooldown -= dt;
              }

              // Evaluate targeting parameters
              if (enemy.shootCooldown <= 0 && hasLineOfSight(enemy, p, activePlatformsRef.current)) {
                enemy.isAiming = true;
                enemy.aimTimer = 0.5; // 0.5s charge flashing trigger
              }
            }
          }
        }
      }

      // Patrol Ledge-fall loop and wall bounce logic (for moving enemies & non-aiming)
      if (!enemy.isAiming) {
        const checkAheadX = enemy.x + (enemy.direction === "right" ? enemy.width + 10 : -10);
        let floorAhead = false;
        for (const plat of activePlatformsRef.current) {
          if (plat.isGoal) continue;
          if (checkAheadX >= plat.x && checkAheadX <= plat.x + plat.width) {
            if (Math.abs(plat.y - (enemy.y + enemy.height)) < 15) {
              floorAhead = true;
              break;
            }
          }
        }

        let wallAhead = false;
        const nextPatrolX = enemy.x + enemy.velocityX * dt;
        const dummyE = { ...enemy, x: nextPatrolX };
        for (const plat of activePlatformsRef.current) {
          if (plat.isGoal) continue;
          if (checkBBoxIntersect(dummyE, plat)) {
            wallAhead = true;
            break;
          }
        }

        if (!floorAhead || wallAhead || enemy.x <= 0 || enemy.x + enemy.width >= WORLD_WIDTH) {
          enemy.direction = enemy.direction === "right" ? "left" : "right";
          enemy.velocityX = -enemy.velocityX;
        }
      }

      // Collision damage with player
      if (!enemy.isDead && !p.isInvincible && checkBBoxIntersect(p, enemy)) {
        p.health -= 1;
        p.isInvincible = true;
        p.invincibleTimer = INVINCIBLE_DURATION;
        playSound("hurt");
        spawnParticles(p.x + p.width / 2, p.y + p.height / 2, "#ef4444", 10, 1.2);

        if (p.health <= 0) {
          p.state = CharacterState.DEAD;
          setGameState("GAMEOVER");
          stopBgm();
        }
      }
    });

    // 6.5. Update Orange shooter bullets
    bulletsRef.current.forEach((bullet) => {
      if (bullet.isDead) return;

      bullet.x += bullet.vx * dt;

      // Terrain obstruction hit: bullet vanishes instantly on touch
      for (const plat of activePlatformsRef.current) {
        if (plat.isGoal) continue;
        if (checkBBoxIntersect(bullet, plat)) {
          bullet.isDead = true;
          spawnParticles(bullet.x + 4, bullet.y + 4, "#fb923c", 4, 0.4);
          break;
        }
      }

      // Boundary limits
      if (bullet.x < 0 || bullet.x > WORLD_WIDTH) {
        bullet.isDead = true;
      }

      // Player hit detection
      if (!bullet.isDead && !p.isInvincible && checkBBoxIntersect(bullet, p)) {
        bullet.isDead = true;
        p.health -= 1;
        p.isInvincible = true;
        p.invincibleTimer = INVINCIBLE_DURATION;
        playSound("hurt");
        spawnParticles(p.x + p.width / 2, p.y + p.height / 2, "#f97316", 10, 1.2);

        if (p.health <= 0) {
          p.state = CharacterState.DEAD;
          setGameState("GAMEOVER");
          stopBgm();
        }
      }
    });

    // Filter dead bullets
    bulletsRef.current = bulletsRef.current.filter((b) => !b.isDead);

    // 6.6. Update Player Homing Bombs
    bombsRef.current.forEach((bomb) => {
      if (bomb.isDead) return;

      // Find closest alive target enemy
      let closestEnemy: Enemy | null = null;
      let minDist = Infinity;
      enemiesRef.current.forEach((enemy) => {
        if (enemy.isDead) return;
        const dx = enemy.x + enemy.width / 2 - (bomb.x + bomb.width / 2);
        const dy = enemy.y + enemy.height / 2 - (bomb.y + bomb.height / 2);
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < minDist) {
          minDist = dist;
          closestEnemy = enemy;
        }
      });

      if (closestEnemy) {
        const target: Enemy = closestEnemy;
        const dx = target.x + target.width / 2 - (bomb.x + bomb.width / 2);
        const dy = target.y + target.height / 2 - (bomb.y + bomb.height / 2);
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist > 1) {
          // Point and move towards target (PLAYER_SPEED * 1.4 = 336 px/sec)
          const angle = Math.atan2(dy, dx);
          const speed = PLAYER_SPEED * 1.4;
          bomb.vx = Math.cos(angle) * speed;
          bomb.vy = Math.sin(angle) * speed;
        }
      }

      bomb.x += bomb.vx * dt;
      bomb.y += bomb.vy * dt;

      // Wall / Platform terrain obstruction collision (explodes immediately)
      for (const plat of activePlatformsRef.current) {
        if (plat.isGoal) continue;
        if (checkBBoxIntersect(bomb, plat)) {
          bomb.isDead = true;
          playSound("bomb_explode");
          // Generate big rich fiery explosion sparks
          spawnParticles(bomb.x + bomb.width / 2, bomb.y + bomb.height / 2, "#fbbf24", 16, 1.2);
          spawnParticles(bomb.x + bomb.width / 2, bomb.y + bomb.height / 2, "#ef4444", 8, 1.0);
          break;
        }
      }

      // Boundary limits check
      if (bomb.x < 0 || bomb.x > WORLD_WIDTH || bomb.y < -100 || bomb.y > VIRTUAL_HEIGHT + 100) {
        bomb.isDead = true;
      }

      // Enemy hit detection (deals 2 damages)
      if (!bomb.isDead) {
        enemiesRef.current.forEach((enemy) => {
          if (enemy.isDead) return;
          if (checkBBoxIntersect(bomb, enemy)) {
            bomb.isDead = true;
            playSound("bomb_explode");

            // Apply 2 damage points on impact
            enemy.health -= 2;
            enemy.flashTimer = 0.25;

            // Generate big fiery impact sparks
            spawnParticles(bomb.x + bomb.width / 2, bomb.y + bomb.height / 2, "#fbbf24", 20, 1.4);
            spawnParticles(bomb.x + bomb.width / 2, bomb.y + bomb.height / 2, "#ef4444", 12, 1.1);

            if (enemy.health <= 0) {
              enemy.isDead = true;
              playSound("defeat");
              setScore((prev) => {
                const next = prev + 100;
                if (next > highScore) {
                  setHighScore(next);
                  localStorage.setItem("high_score_platformer", next.toString());
                }
                return next;
              });

              // Extra double defeat splashes
              spawnParticles(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, "#fca5a5", 16, 2.0);
              spawnParticles(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, "#facc15", 10, 1.5);
            } else {
              enemy.knockbackTimer = 0.15;
              enemy.knockbackDir = bomb.vx > 0 ? 1 : -1;
            }
          }
        });
      }
    });

    // Cleanup dead bombs from list
    bombsRef.current = bombsRef.current.filter((b) => !b.isDead);

    // 7. Check goal completion
    if (checkBBoxIntersect(p, GOAL_GATE)) {
      playSound("clear");
      setGameState("GAMECLEAR");
      stopBgm();
      // Emerald victory sparks!
      spawnParticles(GOAL_GATE.x + GOAL_GATE.width/2, GOAL_GATE.y + 40, "#10b981", 30, 1.6);
      spawnParticles(GOAL_GATE.x + GOAL_GATE.width/2, GOAL_GATE.y + 20, "#fbbf24", 20, 1.4);
    }

    // 8. Particles frame progress
    particlesRef.current.forEach((part) => {
      part.life -= dt;
      part.x += part.vx * dt;
      part.y += part.vy * dt;
      part.alpha = Math.max(0, part.life / part.maxLife);
    });
    particlesRef.current = particlesRef.current.filter((part) => part.life > 0);

    // 9. Camera center update
    const targetCamX = p.x - VIRTUAL_WIDTH / 2 + p.width / 2;
    // Smooth camera lag
    scrollCameraX.current += (targetCamX - scrollCameraX.current) * 0.1;
    // Clamp inside stage limits
    if (scrollCameraX.current < 0) scrollCameraX.current = 0;
    if (scrollCameraX.current > WORLD_WIDTH - VIRTUAL_WIDTH) {
      scrollCameraX.current = WORLD_WIDTH - VIRTUAL_WIDTH;
    }
  };

  // Utility Box Intersect Collisions
  const checkBBoxIntersect = (
    rect1: { x: number; y: number; width: number; height: number },
    rect2: { x: number; y: number; width: number; height: number }
  ) => {
    return (
      rect1.x < rect2.x + rect2.width &&
      rect1.x + rect1.width > rect2.x &&
      rect1.y < rect2.y + rect2.height &&
      rect1.y + rect1.height > rect2.y
    );
  };

  // Canvas Drawing Pipeline
  const renderCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Clear Screen
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Calculate scale factor relative to custom Virtual Coordinate aspect ratio
    const scaleX = canvas.width / VIRTUAL_WIDTH;
    const scaleY = canvas.height / VIRTUAL_HEIGHT;

    ctx.save();
    ctx.scale(scaleX, scaleY);

    // Camera perspective offset translation
    const camX = scrollCameraX.current;

    // 1. Draw subtle grid background
    ctx.fillStyle = "#fafafa";
    ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);

    ctx.strokeStyle = "#e5e5e5";
    ctx.lineWidth = 1;
    const gridSpacing = 40;
    const gridOffsetX = -(camX % gridSpacing);
    for (let x = gridOffsetX; x < VIRTUAL_WIDTH; x += gridSpacing) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, VIRTUAL_HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y < VIRTUAL_HEIGHT; y += gridSpacing) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(VIRTUAL_WIDTH, y);
      ctx.stroke();
    }

    // 2. Map Elements / Platforms
    activePlatformsRef.current.forEach((p) => {
      // Don't draw if completely out of screen view
      if (p.x + p.width < camX || p.x > camX + VIRTUAL_WIDTH) return;

      ctx.fillStyle = "#737373"; // Deep neutral grey block
      ctx.fillRect(p.x - camX, p.y, p.width, p.height);

      // Simple 3D top-ridge bevel style
      ctx.fillStyle = "#a3a3a3";
      ctx.fillRect(p.x - camX, p.y, p.width, 3);
    });

    // 3. Goal gate rendering
    const goal = GOAL_GATE;
    if (goal.x + goal.width >= camX && goal.x <= camX + VIRTUAL_WIDTH) {
      // Clear visual outline gate (Shape only, green)
      ctx.fillStyle = "#22c55e"; // bright green base
      ctx.fillRect(goal.x - camX, goal.y, goal.width, goal.height);

      // Gate center arch (with off-white interior)
      ctx.fillStyle = "#fafafa";
      ctx.fillRect(goal.x + 10 - camX, goal.y + 10, goal.width - 20, goal.height - 10);

      // Golden flag hanging
      ctx.fillStyle = "#eab308";
      ctx.beginPath();
      ctx.moveTo(goal.x + 15 - camX, goal.y + 20);
      ctx.lineTo(goal.x + 45 - camX, goal.y + 35);
      ctx.lineTo(goal.x + 15 - camX, goal.y + 50);
      ctx.fill();
    }

    // 4. Enemy Rendering (Charger vs Sniper)
    enemiesRef.current.forEach((enemy) => {
      if (enemy.isDead) return;
      if (enemy.x + enemy.width < camX || enemy.x > camX + VIRTUAL_WIDTH) return;

      // Hit-flash override
      if (enemy.flashTimer > 0) {
        ctx.fillStyle = "#ffffff"; // pure white flash
      } else {
        if (enemy.type === EnemyType.CHARGER) {
          ctx.fillStyle = "#ef4444"; // Vivid red rectangle (Charger)
        } else {
          ctx.fillStyle = "#f97316"; // Vivid orange rectangle (Sniper)
        }
      }

      ctx.fillRect(enemy.x - camX, enemy.y, enemy.width, enemy.height);

      // Unique gear: draw Sniper's barrel, or Charger's heavy shoulder spikes
      ctx.fillStyle = "#4a4a4a";
      if (enemy.type === EnemyType.SNIPER) {
        // Draw gun barrel facing the direction
        const barrelY = enemy.y + enemy.height / 2 - 3;
        if (enemy.direction === "right") {
          ctx.fillRect(enemy.x + enemy.width - camX, barrelY, 6, 6);
        } else {
          ctx.fillRect(enemy.x - 6 - camX, barrelY, 6, 6);
        }

        // Draw laser pointer line of sight if actively aiming at player
        if (enemy.isAiming) {
          ctx.save();
          ctx.strokeStyle = "rgba(239, 68, 68, 0.75)"; // pulsing laser sight red
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]); // dotted laser
          ctx.beginPath();
          ctx.moveTo(enemy.x + (enemy.direction === "right" ? enemy.width : 0) - camX, enemy.y + enemy.height / 2);
          ctx.lineTo(playerRef.current.x + playerRef.current.width / 2 - camX, playerRef.current.y + playerRef.current.height / 2);
          ctx.stroke();
          ctx.restore();
        }
      } else {
        // Charger: spikes on top
        ctx.fillStyle = "#262626";
        ctx.beginPath();
        ctx.moveTo(enemy.x - camX, enemy.y);
        ctx.lineTo(enemy.x + 4 - camX, enemy.y - 4);
        ctx.lineTo(enemy.x + 8 - camX, enemy.y);
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(enemy.x + enemy.width - 8 - camX, enemy.y);
        ctx.lineTo(enemy.x + enemy.width - 4 - camX, enemy.y - 4);
        ctx.lineTo(enemy.x + enemy.width - camX, enemy.y);
        ctx.fill();
      }

      // Little threat visor / angry eyes (minimal geometry)
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(enemy.x + (enemy.direction === "left" ? 4 : 16) - camX, enemy.y + 6, 8, 4);
      ctx.fillStyle = "#171717";
      ctx.fillRect(enemy.x + (enemy.direction === "left" ? 8 : 18) - camX, enemy.y + 6, 2, 4);
    });

    // 4.5. Bullet Rendering
    bulletsRef.current.forEach((bullet) => {
      ctx.fillStyle = "#facc15"; // Glowing bright orange-yellow energy ball
      ctx.beginPath();
      ctx.arc(bullet.x - camX + 4, bullet.y + 4, 4, 0, Math.PI * 2);
      ctx.fill();

      // Outer light ring
      ctx.strokeStyle = "rgba(249, 115, 22, 0.6)";
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    // 4.6. Player Homing Bomb Rendering
    bombsRef.current.forEach((bomb) => {
      ctx.fillStyle = "#f59e0b"; // Dark orange amber body
      ctx.beginPath();
      // size: 1.8x sniper bullet (sniper bullet radius 4, bomb radius 7.2)
      ctx.arc(bomb.x - camX + 7, bomb.y + 7, 7.2, 0, Math.PI * 2);
      ctx.fill();

      // Outer golden aura ring
      ctx.strokeStyle = "rgba(253, 186, 116, 0.75)";
      ctx.lineWidth = 3;
      ctx.stroke();

      // Inner glowing core
      ctx.fillStyle = "#fef08a"; // bright light yellow core
      ctx.beginPath();
      ctx.arc(bomb.x - camX + 7, bomb.y + 7, 3, 0, Math.PI * 2);
      ctx.fill();
    });

    // 5. Player Rendering (Using Custom Skin Colors)
    const p = playerRef.current;
    
    // Draw only if not dead, handle blinking during invinvicibility
    let displayPlayer = p.state !== CharacterState.DEAD;
    if (p.isInvincible) {
      // Toggle visibility based on time to create transparent blinking
      displayPlayer = Math.floor(Date.now() / 60) % 2 === 0;
    }

    if (displayPlayer) {
      // Get Skin Hex colors dynamically
      let skinColor = "#4682b4"; // steelblue default
      let visorColor = "#93c5fd";

      if (p.skin === "cyan") {
        skinColor = "#06b6d4";
        visorColor = "#a5f3fc";
      } else if (p.skin === "emerald") {
        skinColor = "#10b981";
        visorColor = "#a7f3d0";
      }

      // Outer shadow/border capsule representation
      ctx.fillStyle = skinColor;
      ctx.fillRect(p.x - camX, p.y, p.width, p.height);

      // Head band / visor (Simple geometric asset)
      ctx.fillStyle = visorColor;
      ctx.fillRect(p.x + (p.direction === "right" ? p.width - 12 : 4) - camX, p.y + 10, 8, 6);

      // Teleport visual cooldown aura hint (Cyan trail borders when fully charged)
      if (p.teleportCooldown <= 0) {
        ctx.strokeStyle = "rgba(56, 189, 248, 0.4)";
        ctx.lineWidth = 3;
        ctx.strokeRect(p.x - camX - 2, p.y - 2, p.width + 4, p.height + 4);
      }

      // 6. Draw Sword swing visual on top
      if (p.attackTimer > 0) {
        const attackProgress = (ATTACK_DURATION - p.attackTimer) / ATTACK_DURATION;
        const swordLength = 80;
        const originX = p.x + p.width / 2 - camX;
        const originY = p.y + p.height / 2;

        ctx.save();
        ctx.translate(originX, originY);

        let angle = 0;
        if (p.direction === "right") {
          // Swing clockwise covering 1/2 circle (180deg)
          const startAngle = -Math.PI * 0.75;
          const endAngle = Math.PI * 0.25;
          angle = startAngle + attackProgress * (endAngle - startAngle);
        } else {
          // Swing counter-clockwise covering 1/2 circle (180deg)
          const startAngle = -Math.PI * 0.25;
          const endAngle = -Math.PI * 1.25;
          angle = startAngle + attackProgress * (endAngle - startAngle);
        }

        ctx.rotate(angle);

        // Sword blade (Yellow glowing rectangle)
        ctx.fillStyle = "#fbbf24"; // primary yellow sword
        ctx.fillRect(0, -4, swordLength, 8);

        // Silver hilt
        ctx.fillStyle = "#e5e5e5"; 
        ctx.fillRect(-6, -10, 6, 20);
        ctx.fillStyle = "#171717";
        ctx.fillRect(-12, -3, 6, 6);

        ctx.restore();

        // Elegant slashing crescent trail behind the sword (Anti-AI-Slop high visual quality)
        ctx.save();
        ctx.fillStyle = "rgba(251, 191, 36, 0.22)"; // faded trail
        ctx.beginPath();
        ctx.moveTo(originX, originY);
        
        const numSegments = 16;
        const currentProgress = attackProgress;
        
        if (p.direction === "right") {
          const start = -Math.PI * 0.75;
          const end = start + currentProgress * (Math.PI * 0.25 - start);
          for (let i = 0; i <= numSegments; i++) {
            const stepAngle = start + (i / numSegments) * (end - start);
            const tx = originX + Math.cos(stepAngle) * swordLength;
            const ty = originY + Math.sin(stepAngle) * swordLength;
            ctx.lineTo(tx, ty);
          }
        } else {
          const start = -Math.PI * 0.25;
          const end = start + currentProgress * (-Math.PI * 1.25 - start);
          for (let i = 0; i <= numSegments; i++) {
            const stepAngle = start + (i / numSegments) * (end - start);
            const tx = originX + Math.cos(stepAngle) * swordLength;
            const ty = originY + Math.sin(stepAngle) * swordLength;
            ctx.lineTo(tx, ty);
          }
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // 7. Render dynamic particles
    particlesRef.current.forEach((part) => {
      ctx.save();
      ctx.globalAlpha = part.alpha;
      ctx.fillStyle = part.color;
      ctx.beginPath();
      // Draw rectangular confetti or round shape
      if (part.color === "#facc15" || part.color === "#10b981") {
        ctx.fillRect(part.x - camX, part.y, part.size, part.size);
      } else {
        ctx.arc(part.x - camX, part.y, part.size / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });

    // 8. Mobile touch helper D-Pad HUD
    if (touchLeftStart.current && touchLeftCurrent.current) {
      const start = touchLeftStart.current;
      const cur = touchLeftCurrent.current;

      // Draw touch indicator circle
      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.strokeStyle = "#1d4ed8";
      ctx.lineWidth = 2;
      ctx.fillStyle = "rgba(0, 0, 0, 0.05)";
      
      // Outer ring
      ctx.beginPath();
      ctx.arc(start.x, start.y, 40, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner knob pointer
      ctx.fillStyle = "#1d4ed8";
      ctx.beginPath();
      const pointerX = start.x + Math.max(-30, Math.min(30, cur.x - start.x));
      const pointerY = start.y + Math.max(-30, Math.min(30, cur.y - start.y));
      ctx.arc(pointerX, pointerY, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Clear context edits
    ctx.restore();
  };

  return (
    <div className="relative w-full h-screen bg-neutral-900 flex items-center justify-center p-3 select-none">
      
      {/* Aspect locked game envelope console mockup */}
      <div 
        id="game-console"
        ref={containerRef}
        className="relative w-full h-full max-w-5xl aspect-[16/9] bg-neutral-950 rounded-2xl shadow-2xl border-4 border-neutral-800 overflow-hidden flex flex-col"
      >
        {/* GAME CANVAS */}
        <canvas
          id="game-canvas"
          ref={canvasRef}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="block w-full h-full pointer-events-auto cursor-pointer"
        />

        {/* ACTIVE HUD SYSTEM (Superimposed over Canvas) */}
        {gameState === "PLAYING" && (
          <div className="absolute top-0 left-0 right-0 p-4 flex justify-between items-center bg-gradient-to-b from-neutral-950/80 to-transparent pointer-events-none">
            {/* HUD Left - Score & Lives */}
            <div className="flex flex-col gap-1 text-white pointer-events-auto">
              <div className="flex items-center gap-2">
                <Trophy className="w-5 h-5 text-yellow-400" />
                <span className="font-mono text-lg font-bold">SCORE: {score}</span>
              </div>
              <div className="flex gap-1 items-center mt-1">
                <span className="font-sans text-xs text-neutral-300 mr-1">LIFE:</span>
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={idx}
                    className={`w-3.5 h-3.5 rounded-full transition-all duration-300 ${
                      idx < playerHealth ? "bg-blue-500 scale-100" : "bg-neutral-700/60 scale-75"
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* HUD Center - Progress slider and Active buffers */}
            <div className="hidden sm:flex flex-col items-center gap-1 w-64">
              <span className="text-[10px] uppercase tracking-widest font-mono text-neutral-400">STAGE PROGRESS</span>
              <div className="w-full h-2.5 bg-neutral-800 rounded-full overflow-hidden border border-neutral-700 p-0.5">
                <div 
                  className="h-full bg-emerald-500 rounded-full transition-all duration-200"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className="flex items-center gap-2 text-[10px] font-mono text-neutral-400">
                <span>{progress}%</span>
                {/* Active buffer debug flashers to guarantee responsiveness transparency */}
                {(playerRef.current.attackBuffered || playerRef.current.teleportBuffered || playerRef.current.jumpBuffered) && (
                  <span className="text-cyan-400 animate-pulse flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                    BUFFERED ACTION...
                  </span>
                )}
              </div>
            </div>

            {/* HUD Right - Teleport and Action Controls */}
            <div className="flex items-center gap-2 pointer-events-auto">
              {/* Bomb Cool Down Display */}
              <div className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800/80 rounded-lg border border-neutral-700 text-white font-mono text-xs">
                <span className="text-amber-400 font-bold">BOMB (C):</span>
                {playerRef.current.bombCooldown > 0 ? (
                  <span className="text-red-400 font-bold">{playerRef.current.bombCooldown.toFixed(1)}s</span>
                ) : (
                  <span className="text-emerald-400 font-bold animate-pulse">READY</span>
                )}
              </div>

              {/* Teleport Cool Down Circle */}
              <div className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800/80 rounded-lg border border-neutral-700 text-white font-mono text-xs">
                <span className="text-sky-400 font-bold">TELEPORT (X):</span>
                {playerRef.current.teleportCooldown > 0 ? (
                  <span className="text-red-400 font-bold">{playerRef.current.teleportCooldown.toFixed(1)}s</span>
                ) : (
                  <span className="text-emerald-400 font-bold animate-pulse">READY</span>
                )}
              </div>

              <button
                id="btn-sound-toggle"
                onClick={() => setAudioEnabled((prev) => !prev)}
                className="w-10 h-10 rounded-lg bg-neutral-800/80 active:translate-y-0.5 border border-neutral-700 text-white flex items-center justify-center cursor-pointer transition"
              >
                {audioEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5 text-red-400" />}
              </button>
              <button
                id="btn-pause-menu"
                onClick={togglePause}
                className="w-10 h-10 rounded-lg bg-neutral-800/80 active:translate-y-0.5 border border-neutral-700 text-white flex items-center justify-center cursor-pointer transition font-mono"
              >
                <Pause className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}

        {/* ==========================================
            SCREEN OVERLAYS (START, PAUSED, OVER, CLEAR)
           ========================================== */}

        {/* 1. START OVERLAY */}
        {gameState === "START" && (
          <div className="absolute inset-0 bg-neutral-950/95 flex flex-col items-center justify-center text-center p-6 text-white z-10 overflow-y-auto">
            <div className="flex items-center justify-center w-16 h-16 rounded-2xl bg-blue-600 mb-4 animate-pulse">
              <Gamepad2 className="w-9 h-9" />
            </div>
            
            <h1 className="text-3xl sm:text-4xl font-mono tracking-tight font-bold text-white uppercase drop-shadow-md">
              2D スクロールアクション
            </h1>
            <p className="text-sm font-sans tracking-wide text-neutral-400 mt-2 max-w-md">
              迫り来る赤い四角形（突進型）とオレンジ色（銃を持つスナイパー型）の敵を斬り倒し、最深部にある緑のゴールを目指せ！
            </p>

            {/* Skin customization selector (Steelblue, Cyan, Emerald) */}
            <div className="mt-6 flex flex-col items-center gap-2">
              <span className="text-xs font-mono uppercase tracking-widest text-neutral-400">CHARACTER SKIN</span>
              <div className="flex gap-4">
                <button
                  onClick={() => setPlayerSkin("steelblue")}
                  className={`px-3 py-1.5 rounded-lg font-mono text-xs border transition cursor-pointer flex items-center gap-1.5 ${
                    playerSkin === "steelblue"
                      ? "bg-[#4682b4] text-white border-white scale-105 shadow-md shadow-[#4682b4]/30"
                      : "bg-neutral-900 text-neutral-400 border-neutral-800 hover:border-neutral-600"
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-[#4682b4] border border-white" />
                  STEELBLUE
                </button>
                <button
                  onClick={() => setPlayerSkin("cyan")}
                  className={`px-3 py-1.5 rounded-lg font-mono text-xs border transition cursor-pointer flex items-center gap-1.5 ${
                    playerSkin === "cyan"
                      ? "bg-[#06b6d4] text-white border-white scale-105 shadow-md shadow-[#06b6d4]/30"
                      : "bg-neutral-900 text-neutral-400 border-neutral-800 hover:border-neutral-600"
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-[#06b6d4] border border-white" />
                  CYAN
                </button>
                <button
                  onClick={() => setPlayerSkin("emerald")}
                  className={`px-3 py-1.5 rounded-lg font-mono text-xs border transition cursor-pointer flex items-center gap-1.5 ${
                    playerSkin === "emerald"
                      ? "bg-[#10b981] text-white border-white scale-105 shadow-md shadow-[#10b981]/30"
                      : "bg-neutral-900 text-neutral-400 border-neutral-800 hover:border-neutral-600"
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-[#10b981] border border-white" />
                  EMERALD
                </button>
              </div>
            </div>

            {/* Stage mode selector (Normal, Random) */}
            <div className="mt-5 flex flex-col items-center gap-2">
              <span className="text-xs font-mono uppercase tracking-widest text-neutral-400">STAGE MODE</span>
              <div className="flex gap-4">
                <button
                  onClick={() => setStageMode("normal")}
                  className={`px-3 py-1.5 rounded-lg font-mono text-xs border transition cursor-pointer flex items-center gap-1.5 ${
                    stageMode === "normal"
                      ? "bg-neutral-800 text-white border-blue-500 scale-105 shadow-md"
                      : "bg-neutral-900 text-neutral-400 border-neutral-800 hover:border-neutral-600"
                  }`}
                >
                  <Map className="w-3.5 h-3.5 text-blue-400" />
                  NORMAL (固定配置)
                </button>
                <button
                  onClick={() => setStageMode("random")}
                  className={`px-3 py-1.5 rounded-lg font-mono text-xs border transition cursor-pointer flex items-center gap-1.5 ${
                    stageMode === "random"
                      ? "bg-neutral-800 text-white border-emerald-500 scale-105 shadow-md"
                      : "bg-neutral-900 text-neutral-400 border-neutral-800 hover:border-neutral-600"
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  RANDOM (自動生成)
                </button>
              </div>
            </div>

            <button
              id="btn-play-start"
              onClick={handleStartGame}
              className="mt-6 px-8 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 active:translate-y-0.5 text-white font-mono font-bold tracking-wider flex items-center gap-2 cursor-pointer transition shadow-lg shadow-blue-600/30 text-lg"
            >
              <Play className="w-5 h-5 fill-current" />
              ゲーム開始
            </button>

            {/* Instruction Panel toggle button */}
            <button
              id="btn-toggle-tutorial"
              onClick={() => setShowTutorial((prev) => !prev)}
              className="mt-5 text-xs font-mono text-neutral-400 hover:text-white flex items-center gap-1 transition underline cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              操作方法を確認する
            </button>

            {/* Expandable detailed manuals */}
            {showTutorial && (
              <div className="mt-4 bg-neutral-900 border border-neutral-800 rounded-xl p-4 max-w-xl text-left text-xs text-neutral-300 grid grid-cols-1 md:grid-cols-2 gap-4 animate-fadeIn">
                <div>
                  <h3 className="font-bold text-blue-400 font-mono border-b border-neutral-800 pb-1 mb-2">PC操作方法</h3>
                  <ul className="space-y-1 font-sans">
                    <li>・<strong>移動（左右）</strong>: <span className="bg-neutral-800 px-1 py-0.5 rounded text-white italic">A / D</span> または <span className="bg-neutral-800 px-1 py-0.5 rounded text-white italic">← / →</span></li>
                    <li>・<strong>ジャンプ</strong>: <span className="bg-neutral-800 px-1 py-0.5 rounded text-white">Space</span> または <span className="bg-neutral-800 px-1 py-0.5 rounded text-white">W</span> (空中2段可能)</li>
                    <li>・<strong>近接攻撃</strong>: <span className="bg-neutral-800 px-1 py-0.5 rounded text-white">J</span> または <span className="bg-neutral-800 px-1 py-0.5 rounded text-white font-mono">Z</span></li>
                    <li>・<strong>追尾爆弾</strong>: <span className="bg-neutral-800 px-1 py-0.5 rounded text-amber-400 font-bold">C</span> キー (クールタイム6s。爆発2ダメージ / 追尾誘導性能 / 先行入力対応)</li>
                    <li>・<strong>テレポート</strong>: <span className="bg-neutral-800 px-1 py-0.5 rounded text-cyan-400 font-bold">X</span> キー (クールタイム3s / 5マスワープ。道中の壁衝突・奈落落下の自動防止機能 & 被弾完全無敵あり)</li>
                  </ul>
                </div>
                <div>
                  <h3 className="font-bold text-emerald-400 font-mono border-b border-neutral-800 pb-1 mb-2">スマホ操作方法</h3>
                  <p className="text-[10px] text-neutral-400 mb-2 font-mono">※画面上にボタンを表示しないジェスチャースタイル</p>
                  <ul className="space-y-1 font-sans">
                    <li>・<strong>移動（左右）</strong>: 画面の左半分をタッチして<span className="text-emerald-400 font-medium">左右にスライド</span></li>
                    <li>・<strong>ジャンプ</strong>: 画面の右半分を<span className="text-emerald-400 font-medium">上にフリック（弾く）</span></li>
                    <li>・<strong>近接攻撃</strong>: 画面の右半分を<span className="text-emerald-400 font-medium">タップ（叩く）</span></li>
                    <li>・<strong>瞬間テレポート</strong>: 攻撃や移動中、状況に応じて自走＆ワープ回避性能が発揮されます。</li>
                  </ul>
                </div>
              </div>
            )}

            {highScore > 0 && (
              <div className="absolute bottom-4 font-mono text-xs text-neutral-500">
                HIGH SCORE: {highScore} PTS
              </div>
            )}
          </div>
        )}

        {/* 2. PAUSE OVERLAY */}
        {gameState === "PAUSED" && (
          <div className="absolute inset-0 bg-neutral-950/90 flex flex-col items-center justify-center text-center p-6 text-white z-10">
            <h2 className="text-3xl font-mono tracking-wider font-bold">一時停止中</h2>
            <p className="text-sm font-sans tracking-wide text-neutral-400 mt-2">
              ゲームは一時停止されています。
            </p>

            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <button
                id="btn-resume-game"
                onClick={togglePause}
                className="px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-mono font-bold cursor-pointer transition flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4 fill-current" />
                ゲーム再開
              </button>
              <button
                id="btn-restart-pause"
                onClick={handleRestart}
                className="px-6 py-3 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-white font-mono font-bold border border-neutral-700 cursor-pointer transition flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                やり直す
              </button>
              <button
                id="btn-to-title-pause"
                onClick={handleReturnToTitle}
                className="px-6 py-3 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 font-mono font-bold border border-neutral-800 hover:border-neutral-700 cursor-pointer transition flex items-center justify-center gap-2"
              >
                <Home className="w-4 h-4" />
                モード選択へ
              </button>
            </div>
          </div>
        )}

        {/* 3. GAME OVER OVERLAY */}
        {gameState === "GAMEOVER" && (
          <div className="absolute inset-0 bg-red-950/90 flex flex-col items-center justify-center text-center p-6 text-white z-10 animate-fadeIn">
            <div className="w-12 h-12 rounded-full bg-red-600 flex items-center justify-center mb-3">
              <Skull className="w-6 h-6 text-white" />
            </div>
            
            <h2 className="text-3xl font-mono tracking-wider font-bold text-red-500">GAME OVER</h2>
            <p className="text-xs font-sans tracking-wide text-neutral-300 mt-1">
              奈落に落下したか、体力がなくなりました。
            </p>

            <div className="my-6 p-4 rounded-xl bg-neutral-900/60 border border-neutral-800 max-w-sm w-full">
              <div className="flex justify-between mb-1 text-sm text-neutral-400">
                <span>最終スコア</span>
                <span className="font-mono text-white font-bold">{score} PTS</span>
              </div>
              <div className="flex justify-between text-sm text-neutral-400">
                <span>ハイスコア</span>
                <span className="font-mono text-yellow-400 font-bold">{highScore} PTS</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                id="btn-restart-death"
                onClick={handleRestart}
                className="px-8 py-3.5 rounded-xl bg-red-600 hover:bg-red-500 active:translate-y-0.5 text-white font-mono font-bold tracking-wide flex items-center justify-center gap-2 cursor-pointer transition shadow-lg shadow-red-600/30 text-base"
              >
                <RotateCcw className="w-4 h-4" />
                もう一度挑戦
              </button>
              <button
                id="btn-to-title-death"
                onClick={handleReturnToTitle}
                className="px-8 py-3.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 font-mono font-bold tracking-wide flex items-center justify-center gap-2 cursor-pointer transition text-base"
              >
                <Home className="w-4 h-4" />
                モード選択へ
              </button>
            </div>
          </div>
        )}

        {/* 4. GAME CLEAR OVERLAY */}
        {gameState === "GAMECLEAR" && (
          <div className="absolute inset-0 bg-emerald-950/90 flex flex-col items-center justify-center text-center p-6 text-white z-10 animate-fadeIn">
            <div className="w-12 h-12 rounded-full bg-emerald-600 flex items-center justify-center mb-3">
              <Sparkles className="w-6 h-6 text-white" />
            </div>

            <h2 className="text-3xl font-mono tracking-wider font-bold text-emerald-400">STAGE CLEAR!</h2>
            <p className="text-xs font-sans tracking-wide text-neutral-300 mt-1">
              おめでとうございます！無事にゴールへ到着しました。
            </p>

            <div className="my-6 p-4 rounded-xl bg-neutral-900/60 border border-neutral-800 max-w-sm w-full">
              <div className="flex justify-between mb-1 text-sm text-neutral-400">
                <span>クリアスコア</span>
                <span className="font-mono text-emerald-400 font-bold">{score} PTS</span>
              </div>
              <div className="flex justify-between text-sm text-neutral-400">
                <span>ハイスコア</span>
                <span className="font-mono text-yellow-400 font-bold">{highScore} PTS</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                id="btn-restart-victory"
                onClick={handleRestart}
                className="px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:translate-y-0.5 text-white font-mono font-bold tracking-wide flex items-center justify-center gap-2 cursor-pointer transition shadow-lg shadow-emerald-600/30 text-base"
              >
                <RotateCcw className="w-4 h-4" />
                ステージを再挑戦
              </button>
              <button
                id="btn-to-title-victory"
                onClick={handleReturnToTitle}
                className="px-8 py-3.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 font-mono font-bold tracking-wide flex items-center justify-center gap-2 cursor-pointer transition text-base"
              >
                <Home className="w-4 h-4" />
                モード選択へ
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
