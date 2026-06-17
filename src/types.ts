export enum CharacterState {
  IDLE = "IDLE",
  WALK = "WALK",
  JUMP = "JUMP",
  ATTACK = "ATTACK",
  HURT = "HURT",
  DEAD = "DEAD",
}

export interface Player {
  x: number;
  y: number;
  width: number;
  height: number;
  velocityX: number;
  velocityY: number;
  direction: "left" | "right";
  state: CharacterState;
  health: number;         // Max 3
  isInvincible: boolean;
  invincibleTimer: number; // in frames or ms
  isGrounded: boolean;
  attackTimer: number;    // Remaining duration of current attack swing
  attackCooldown: number; // Remaining cooldown for next attack
  jumpsMade: number;      // To track double jumps
  teleportCooldown: number; // Teleport cooldown timer

  // Input buffering timers
  attackBuffered: boolean;
  attackBufferTimer: number;
  teleportBuffered: boolean;
  teleportBufferTimer: number;
  jumpBuffered: boolean;
  jumpBufferTimer: number;
  bombBuffered: boolean;
  bombBufferTimer: number;

  skin: "steelblue" | "cyan" | "emerald";
  bombCooldown: number; // Remaining cooldown for bomb (C-key)
}

export enum EnemyType {
  CHARGER = "CHARGER",
  SNIPER = "SNIPER",
}

export interface Enemy {
  id: string;
  type: EnemyType;
  x: number;
  y: number;
  width: number;
  height: number;
  velocityX: number;
  direction: "left" | "right";
  state: CharacterState;
  health: number;         // charger: 2, sniper: 1
  knockbackTimer: number; // remaining knockback force frames
  knockbackDir: number;   // -1 or 1
  flashTimer: number;     // hit flash visual duration
  isDead: boolean;
  shootCooldown: number;  // sniper reload
  isAiming: boolean;      // sniper targeting
  aimTimer: number;       // sniper aim delay (0.2s)
}

export interface Bullet {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  isDead: boolean;
}

export interface Platform {
  x: number;
  y: number;
  width: number;
  height: number;
  isGoal?: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
}

export interface Bomb {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  vy: number;
  isDead: boolean;
}
