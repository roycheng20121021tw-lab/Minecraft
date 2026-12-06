import * as THREE from "three";
import { WORLD_WIDTH, WORLD_DEPTH, WORLD_HEIGHT, GLOW_ID, LAVA_ID, getBlockDef } from "./world.js";

const PLAYER_RADIUS = 0.28;
const PLAYER_HEIGHT = 1.72;
const EYE_HEIGHT = 1.52;
const CROUCH_EYE_HEIGHT = 1.24;

const GRAVITY = 24;
const JUMP_SPEED = 8.4;
const WALK_SPEED = 5.6;
const CROUCH_SPEED = 2.8;
const FLY_SPEED = 10.5;

/**
 * 第一人稱控制器：虛空死亡、極限模式、自然回血、護甲減傷、食物效果與蹲下防掉落。
 */
export class PlayerController {
  constructor(camera, world, domElement, audio) {
    this.camera = camera;
    this.world = world;
    this.domElement = domElement;
    this.audio = audio;

    this.position = new THREE.Vector3(WORLD_WIDTH / 2, 16, WORLD_DEPTH / 2);
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = -0.15;

    this.maxHp = 20;
    this.hp = 20;
    this.invulnTimer = 0;
    this.timeSinceDamage = 0;
    this.regenTimer = 0;
    this.hardcoreMode = false;

    this.onGround = false;
    this.peakY = 16;
    this.isCrouching = false;
    this.isPlaying = false;
    this.isLocked = false;
    this.isTouchDevice = "ontouchstart" in window || navigator.maxTouchPoints > 0;
    this.dragLookFallback = false;
    this.isDragging = false;
    this.lastMouseX = 0;
    this.lastMouseY = 0;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchJump = false;
    this.touchCrouch = false;
    this.lookTouchId = null;
    this.lastTouchX = 0;
    this.lastTouchY = 0;
    this.keys = new Set();

    // 背包、9格快捷欄、工具、護甲、食物、圖騰與龍蛋
    this.inventory = new Map();
    this.hotbarSlots = [1, 2, 3, 4, 5, 6, 13, 18, 20];
    this.tools = { pickaxe: 0, axe: 0, sword: 0 };
    this.armor = { helmet: false, chest: false, legs: false, boots: false };
    this.diamondArmor = false;
    this.foods = { pork: 0, mutton: 0, chicken: 0 };
    this.buffs = { resistance: 0, speed: 0, strength: 0, invincible: 0 };
    this.totems = 0;
    this.hasDragonEgg = false;
    this.hasMace = false;
    this.pearls = 0;
    this.goldenApples = 0;
    this.glowStandTimer = 0;
    this.portalStandTimer = 0;
    this.goldenEffectElapsed = -1; // -1 = 未啟動, 0..15s 追蹤金蘋果延遲回血
    this.goldenTickAccum = 0;

    this.camera.rotation.order = "YXZ";
    this.bindEvents();
    this.spawnAtCenter();
  }

  resetInventoryAndTools() {
    this.inventory.clear();
    this.hotbarSlots = [1, 2, 3, 4, 5, 6, 13, 18, 20];
    this.tools = { pickaxe: 0, axe: 0, sword: 0 };
    this.armor = { helmet: false, chest: false, legs: false, boots: false };
    this.diamondArmor = false;
    this.foods = { pork: 0, mutton: 0, chicken: 0 };
    this.buffs = { resistance: 0, speed: 0, strength: 0, invincible: 0 };
    this.totems = 0;
    this.hasDragonEgg = false;
    this.hasMace = false;
    this.pearls = 0;
    this.goldenApples = 0;
    this.glowStandTimer = 0;
    this.portalStandTimer = 0;
    this.goldenEffectElapsed = -1;
    this.goldenTickAccum = 0;
    this.onInventoryChange?.();
    this.onBuffChange?.();
  }

  getCount(id) {
    return this.inventory.get(id) ?? 0;
  }

  addItem(id, amount = 1) {
    this.inventory.set(id, this.getCount(id) + amount);
    this.onInventoryChange?.();
  }

  consumeItem(id, amount = 1) {
    const cur = this.getCount(id);
    if (cur < amount) return false;
    this.inventory.set(id, cur - amount);
    this.onInventoryChange?.();
    return true;
  }

  addFood(type, amount = 1) {
    if (this.foods[type] === undefined) return;
    this.foods[type] += amount;
    this.onInventoryChange?.();
  }

  eatFood(type) {
    if (!this.foods[type] || this.foods[type] <= 0) return false;
    this.foods[type] -= 1;

    if (type === "pork") {
      this.heal(6);
      this.buffs.resistance = 12;
      this.onFoodEffect?.("食用烤豬排：回復 6 HP ＋ 抗性強化 12 秒！");
    } else if (type === "mutton") {
      this.heal(4);
      this.buffs.speed = 12;
      this.onFoodEffect?.("食用鮮嫩羊排：回復 4 HP ＋ 速度提升 12 秒！");
    } else if (type === "chicken") {
      this.heal(3);
      this.buffs.strength = 12;
      this.onFoodEffect?.("食用香脆雞腿：回復 3 HP ＋ 力量強化 12 秒！");
    }

    this.audio?.playPlace();
    this.onInventoryChange?.();
    this.onBuffChange?.();
    return true;
  }

  eatGoldenApple() {
    if (this.goldenApples <= 0) return false;
    this.goldenApples -= 1;
    this.heal(10);
    this.buffs.invincible = 5;
    this.goldenEffectElapsed = 0;
    this.goldenTickAccum = 0;
    this.audio?.playPlace();
    this.onFoodEffect?.("食用金蘋果：5秒無敵 ＋ 立即回復 10 HP（10~15秒將持續回血）！");
    this.onInventoryChange?.();
    this.onBuffChange?.();
    return true;
  }

  isCriticalHit() {
    return !this.onGround;
  }

  triggerMaceBounce(fallDist) {
    // 彈回原高度所需的垂直初速度，並重設 peakY 以免疫該次摔落傷害且彈起後可繼續使用重錘
    this.velocity.y = Math.sqrt(2 * GRAVITY * Math.max(2, fallDist));
    this.peakY = this.position.y;
    this.onGround = false;
    this.audio?.playJump();
  }

  isStandingOnGlowstone() {
    const checkY = Math.floor(this.position.y - 0.15);
    const minX = Math.floor(this.position.x - PLAYER_RADIUS);
    const maxX = Math.floor(this.position.x + PLAYER_RADIUS);
    const minZ = Math.floor(this.position.z - PLAYER_RADIUS);
    const maxZ = Math.floor(this.position.z + PLAYER_RADIUS);

    for (let cx = minX; cx <= maxX; cx++) {
      for (let cz = minZ; cz <= maxZ; cz++) {
        if (this.world.getBlock(cx, checkY, cz) === GLOW_ID) {
          return true;
        }
      }
    }
    return false;
  }

  getArmorReduction() {
    if (this.diamondArmor) return 0.8;
    let pieces = 0;
    if (this.armor.helmet) pieces++;
    if (this.armor.chest) pieces++;
    if (this.armor.legs) pieces++;
    if (this.armor.boots) pieces++;
    return pieces * 0.125; // 最多 50%
  }

  getAttackDamage() {
    let base = 4;
    if (this.tools.sword === 3) base = 18;
    else if (this.tools.sword === 2) base = 13;
    else if (this.tools.sword === 1) base = 8;

    if (this.buffs.strength > 0) base += 5;
    return base;
  }

  getMiningSpeed(blockId) {
    const def = getBlockDef(blockId);
    if (!def) return 1;
    if (def.tool === "pickaxe") {
      if (this.tools.pickaxe === 3) return 5.2;
      if (this.tools.pickaxe === 2) return 3.6;
      if (this.tools.pickaxe === 1) return 2.1;
    } else if (def.tool === "axe") {
      if (this.tools.axe === 3) return 5.2;
      if (this.tools.axe === 2) return 3.6;
      if (this.tools.axe === 1) return 2.1;
    }
    return 1.0;
  }

  heal(amount) {
    if (this.hp <= 0 || this.hp >= this.maxHp) return;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    this.onHpChange?.(this.hp, this.maxHp);
  }

  resetHp() {
    this.hp = this.maxHp;
    this.invulnTimer = 0;
    this.timeSinceDamage = 0;
    this.regenTimer = 0;
    this.peakY = this.position.y;
    this.onHpChange?.(this.hp, this.maxHp);
  }

  takeDamage(amount, isVoid = false, fixedDamage = false) {
    if (this.hp <= 0) return;
    if (!isVoid && (this.invulnTimer > 0 || this.buffs.invincible > 0)) return;

    let finalDmg = amount;
    if (!isVoid && !fixedDamage) {
      let mult = 1 - this.getArmorReduction();
      if (this.buffs.resistance > 0) mult *= 0.7;
      finalDmg = Math.max(1, Math.round(amount * mult));
    }

    // 不死圖騰：免除致命攻擊一次並立即回到滿血，若於虛空觸發則傳回安全區域
    if (this.hp - finalDmg <= 0 && this.totems > 0) {
      this.totems -= 1;
      this.hp = this.maxHp;
      this.invulnTimer = 1.5;
      this.timeSinceDamage = 0;
      this.regenTimer = 0;
      if (isVoid) {
        this.spawnAtCenter();
      }
      this.audio?.playPlace();
      this.onHpChange?.(this.hp, this.maxHp);
      this.onInventoryChange?.();
      this.onTotemTriggered?.(isVoid);
      return;
    }

    this.hp = Math.max(0, this.hp - finalDmg);
    this.invulnTimer = 0.55;
    this.timeSinceDamage = 0;
    this.regenTimer = 0;
    this.audio?.playBreak();
    this.onHpChange?.(this.hp, this.maxHp);
    this.onDamaged?.();

    if (this.hp <= 0) {
      this.setPlaying(false);
      if (document.pointerLockElement === this.domElement) {
        document.exitPointerLock?.();
      }
      this.onDeath?.(isVoid);
    }
  }

  spawnAtCenter() {
    const cx = WORLD_WIDTH / 2 + 0.5;
    const cz = WORLD_DEPTH / 2 + 0.5;
    const surfaceY = this.world.getSurfaceHeight(cx, cz);
    this.position.set(cx, surfaceY + 0.5, cz);
    this.velocity.set(0, 0, 0);
    this.onGround = false;
    this.peakY = this.position.y;
    this.syncCamera();
  }

  bindEvents() {
    document.addEventListener("pointerlockchange", () => {
      const locked = document.pointerLockElement === this.domElement;
      this.isLocked = locked;
      if (locked) {
        this.dragLookFallback = false;
        this.setPlaying(true);
      } else if (!this.dragLookFallback && !this.modalOpen) {
        this.setPlaying(false);
      }
    });

    document.addEventListener("pointerlockerror", () => {
      if (this.isPlaying && !this.dragLookFallback) {
        this.dragLookFallback = true;
        this.onFallbackMode?.();
      }
    });

    document.addEventListener("mousedown", (e) => {
      if (!this.isPlaying || this.isLocked) return;
      if (e.target === this.domElement) {
        this.isDragging = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
    });

    document.addEventListener("mouseup", () => {
      this.isDragging = false;
    });

    // 手機觸控視角旋轉（在畫布空白處滑動）
    this.domElement.addEventListener(
      "touchstart",
      (e) => {
        if (!this.isPlaying) return;
        for (const t of e.changedTouches) {
          if (this.lookTouchId === null) {
            this.lookTouchId = t.identifier;
            this.lastTouchX = t.clientX;
            this.lastTouchY = t.clientY;
            break;
          }
        }
      },
      { passive: true }
    );

    this.domElement.addEventListener(
      "touchmove",
      (e) => {
        if (!this.isPlaying || this.lookTouchId === null) return;
        for (const t of e.changedTouches) {
          if (t.identifier === this.lookTouchId) {
            const dx = t.clientX - this.lastTouchX;
            const dy = t.clientY - this.lastTouchY;
            this.lastTouchX = t.clientX;
            this.lastTouchY = t.clientY;
            const sensitivity = 0.0042;
            this.yaw -= dx * sensitivity;
            this.pitch -= dy * sensitivity;
            const maxPitch = Math.PI / 2 - 0.02;
            this.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.pitch));
            break;
          }
        }
      },
      { passive: true }
    );

    const endLookTouch = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.lookTouchId) {
          this.lookTouchId = null;
        }
      }
    };
    this.domElement.addEventListener("touchend", endLookTouch, { passive: true });
    this.domElement.addEventListener("touchcancel", endLookTouch, { passive: true });

    document.addEventListener("mousemove", (e) => {
      if (!this.isPlaying) return;
      const sensitivity = 0.0022;

      if (this.isLocked) {
        this.yaw -= e.movementX * sensitivity;
        this.pitch -= e.movementY * sensitivity;
      } else if (this.dragLookFallback && this.isDragging) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.yaw -= dx * sensitivity * 1.4;
        this.pitch -= dy * sensitivity * 1.4;
      } else {
        return;
      }

      const maxPitch = Math.PI / 2 - 0.02;
      this.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.pitch));
    });

    window.addEventListener("keydown", (e) => {
      if (!this.isPlaying) return;

      if (e.code === "Escape" && this.dragLookFallback) {
        this.setPlaying(false);
        return;
      }

      this.keys.add(e.code);

      if (e.code === "KeyZ") {
        this.eatFood("pork");
      } else if (e.code === "KeyX") {
        this.eatFood("mutton");
      } else if (e.code === "KeyV") {
        this.eatFood("chicken");
      } else if (e.code === "KeyG") {
        this.eatGoldenApple();
      } else if (e.code === "KeyY") {
        this.onUseDragonEgg?.();
      } else if (e.code === "KeyT") {
        this.onThrowPearl?.();
      }
    });

    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
    });
  }

  setPlaying(active) {
    this.isPlaying = active;
    if (!active) {
      this.keys.clear();
      this.isDragging = false;
      this.isCrouching = false;
    }
    this.onLockChange?.(active);
  }

  lock() {
    this.modalOpen = false;
    this.setPlaying(true);
    if (this.isTouchDevice) {
      this.dragLookFallback = true;
      return;
    }
    try {
      const maybePromise = this.domElement.requestPointerLock?.();
      if (maybePromise && typeof maybePromise.catch === "function") {
        maybePromise.catch(() => {
          this.dragLookFallback = true;
          this.onFallbackMode?.();
        });
      } else if (!this.domElement.requestPointerLock) {
        this.dragLookFallback = true;
        this.onFallbackMode?.();
      }
    } catch {
      this.dragLookFallback = true;
      this.onFallbackMode?.();
    }
  }

  unlockForModal() {
    this.modalOpen = true;
    this.isPlaying = false;
    this.keys.clear();
    if (document.pointerLockElement === this.domElement) {
      document.exitPointerLock?.();
    }
  }

  syncCamera() {
    const eye = this.isCrouching ? CROUCH_EYE_HEIGHT : EYE_HEIGHT;
    this.camera.position.set(
      this.position.x,
      this.position.y + eye,
      this.position.z
    );
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
  }

  intersectsBlock(bx, by, bz) {
    const minX = this.position.x - PLAYER_RADIUS;
    const maxX = this.position.x + PLAYER_RADIUS;
    const minY = this.position.y;
    const maxY = this.position.y + PLAYER_HEIGHT;
    const minZ = this.position.z - PLAYER_RADIUS;
    const maxZ = this.position.z + PLAYER_RADIUS;

    return (
      maxX > bx &&
      minX < bx + 1 &&
      maxY > by &&
      minY < by + 1 &&
      maxZ > bz &&
      minZ < bz + 1
    );
  }

  collidesAt(pos) {
    const minX = Math.floor(pos.x - PLAYER_RADIUS);
    const maxX = Math.floor(pos.x + PLAYER_RADIUS);
    const minY = Math.floor(pos.y);
    const maxY = Math.floor(pos.y + PLAYER_HEIGHT - 0.001);
    const minZ = Math.floor(pos.z - PLAYER_RADIUS);
    const maxZ = Math.floor(pos.z + PLAYER_RADIUS);

    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (this.world.isSolid(x, y, z)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  hasGroundSupport(x, y, z) {
    const checkY = Math.floor(y - 0.15);
    const minX = Math.floor(x - PLAYER_RADIUS);
    const maxX = Math.floor(x + PLAYER_RADIUS);
    const minZ = Math.floor(z - PLAYER_RADIUS);
    const maxZ = Math.floor(z + PLAYER_RADIUS);

    for (let cx = minX; cx <= maxX; cx++) {
      for (let cz = minZ; cz <= maxZ; cz++) {
        if (this.world.isSolid(cx, checkY, cz)) {
          return true;
        }
      }
    }
    return false;
  }

  update(dt) {
    if (!this.isPlaying) return;

    const clampedDt = Math.min(dt, 0.05);
    this.invulnTimer = Math.max(0, this.invulnTimer - clampedDt);

    // 踩在螢光石上 5 秒傳送至終界祭壇 & 踩在 9x9 黑曜石火把上 3 秒進地獄 & 岩漿傷害
    const inLava =
      this.world.getBlock(
        Math.floor(this.position.x),
        Math.floor(this.position.y + 0.2),
        Math.floor(this.position.z)
      ) === LAVA_ID;
    if (inLava) {
      this.takeDamage(4);
    }

    if (this.onGround && this.isStandingOnGlowstone() && this.world.dimension === "overworld") {
      this.glowStandTimer += clampedDt;
      if (this.glowStandTimer >= 5.0) {
        this.glowStandTimer = 0;
        this.onGlowTeleport?.();
      }
    } else {
      this.glowStandTimer = 0;
    }

    if (this.world.checkNetherPortalAt(this.position.x, this.position.y, this.position.z)) {
      this.portalStandTimer += clampedDt;
      if (this.portalStandTimer >= 3.0) {
        this.portalStandTimer = 0;
        this.onNetherPortal?.();
      }
    } else {
      this.portalStandTimer = 0;
    }

    // 自然回血機制：不受傷 8 秒後每 2 秒回 1 滴
    this.timeSinceDamage += clampedDt;
    if (this.timeSinceDamage >= 8 && this.hp > 0 && this.hp < this.maxHp) {
      this.regenTimer += clampedDt;
      if (this.regenTimer >= 2) {
        this.regenTimer = 0;
        this.heal(1);
      }
    }

    // 食物 Buff 與金蘋果 10~15 秒延遲回血
    let buffChanged = false;
    for (const k of ["resistance", "speed", "strength", "invincible"]) {
      if (this.buffs[k] > 0) {
        this.buffs[k] = Math.max(0, this.buffs[k] - clampedDt);
        buffChanged = true;
      }
    }
    if (this.goldenEffectElapsed >= 0) {
      this.goldenEffectElapsed += clampedDt;
      if (this.goldenEffectElapsed >= 10 && this.goldenEffectElapsed <= 15) {
        this.goldenTickAccum += clampedDt;
        if (this.goldenTickAccum >= 1) {
          this.goldenTickAccum -= 1;
          this.heal(2);
        }
      } else if (this.goldenEffectElapsed > 15) {
        this.goldenEffectElapsed = -1;
      }
    }
    if (buffChanged) this.onBuffChange?.();

    if (this.keys.has("KeyQ")) this.yaw += 2.0 * clampedDt;
    if (this.keys.has("KeyE")) this.yaw -= 2.0 * clampedDt;

    const shiftHeld = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") || this.touchCrouch;
    this.isCrouching = shiftHeld;

    let forward = this.touchMoveY;
    let strafe = this.touchMoveX;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) forward += 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) forward -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) strafe += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) strafe -= 1;

    const len = Math.hypot(forward, strafe);
    if (len > 1) {
      forward /= len;
      strafe /= len;
    }

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const moveX = -sin * forward + cos * strafe;
    const moveZ = -cos * forward - sin * strafe;

    const inWater = this.world.isWater(
      Math.floor(this.position.x),
      Math.floor(this.position.y + 0.5),
      Math.floor(this.position.z)
    );

    const speedMult = this.buffs.speed > 0 ? 1.4 : 1.0;
    const speed = this.isCrouching
      ? CROUCH_SPEED * speedMult
      : inWater
        ? WALK_SPEED * 0.65 * speedMult
        : WALK_SPEED * speedMult;

    this.velocity.x = moveX * speed;
    this.velocity.z = moveZ * speed;

    if (inWater) {
      this.peakY = this.position.y;
      if (this.keys.has("Space") || this.touchJump) {
        this.velocity.y = 4.2;
      } else {
        this.velocity.y = Math.max(-2.5, this.velocity.y - GRAVITY * 0.25 * clampedDt);
      }
    } else {
      if ((this.keys.has("Space") || this.touchJump) && this.onGround) {
        this.velocity.y = JUMP_SPEED;
        this.onGround = false;
        this.peakY = this.position.y;
        this.audio?.playJump();
      }
      this.velocity.y -= GRAVITY * clampedDt;
    }

    // X 軸移動（地圖外為虛空，不再強制阻擋邊界）
    const nextX = this.position.clone();
    nextX.x += this.velocity.x * clampedDt;
    if (!this.collidesAt(nextX)) {
      if (!this.isCrouching || !this.onGround || this.hasGroundSupport(nextX.x, this.position.y, this.position.z)) {
        this.position.x = nextX.x;
      }
    }

    // Z 軸移動
    const nextZ = this.position.clone();
    nextZ.z += this.velocity.z * clampedDt;
    if (!this.collidesAt(nextZ)) {
      if (!this.isCrouching || !this.onGround || this.hasGroundSupport(this.position.x, this.position.y, nextZ.z)) {
        this.position.z = nextZ.z;
      }
    }

    // Y 軸移動與摔落傷害結算
    const wasOnGround = this.onGround;
    const nextY = this.position.clone();
    nextY.y += this.velocity.y * clampedDt;
    if (!this.collidesAt(nextY)) {
      this.position.y = nextY.y;
      this.onGround = false;
      if (this.position.y > this.peakY) {
        this.peakY = this.position.y;
      }
    } else {
      if (this.velocity.y < 0) {
        this.onGround = true;
        this.position.y = Math.floor(this.position.y) + 0.001;
        if (!wasOnGround && !inWater && !this.isStandingOnGlowstone()) {
          const fallDist = this.peakY - this.position.y;
          if (fallDist > 3.5) {
            const dmg = Math.floor(fallDist - 3);
            if (dmg > 0) this.takeDamage(dmg);
          }
        }
        this.peakY = this.position.y;
      }
      this.velocity.y = 0;
    }

    // 地圖外或掉入 y < -4 虛空直接死亡
    if (
      this.position.y < -4 ||
      this.position.x < -1.5 ||
      this.position.x > WORLD_WIDTH + 1.5 ||
      this.position.z < -1.5 ||
      this.position.z > WORLD_DEPTH + 1.5
    ) {
      this.takeDamage(999, true);
      return;
    }

    if (this.position.y > WORLD_HEIGHT + 24) {
      this.position.y = WORLD_HEIGHT + 24;
      this.velocity.y = 0;
    }

    this.syncCamera();
  }
}
