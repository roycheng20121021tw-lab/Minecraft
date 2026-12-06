import * as THREE from "three";
import { WORLD_WIDTH, WORLD_DEPTH, IRON_ORE_ID } from "./world.js";

/**
 * 管理敵對怪物（20秒後生3隻、每15秒生1隻、上限10隻）、友好動物、終界龍與第二 Boss 伏首者。
 */
export class EntityManager {
  constructor(scene, world, player, audio) {
    this.scene = scene;
    this.world = world;
    this.player = player;
    this.audio = audio;

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.mobs = [];
    this.creepers = [];
    this.pinkMobs = [];
    this.animals = [];
    this.crystals = [];
    this.projectiles = [];
    this.dragon = null;
    this.warden = null;

    // 所有怪物自遊戲開始後 3 分鐘 (180s) 開始生成
    this.initialSpawnDone = false;
    this.mobSpawnTimer = 180;
    this.creeperSpawnTimer = 180;
    this.netherSpawnTimer = 3;

    // 終界龍與伏首者擊殺次數
    this.dragonKillCount = 0;
    this.wardenKillCount = 0;
    this.netherKills = 0;

    // 伏首者每 300 秒刷新
    this.wardenRespawnTimer = 0;

    this.onCoreCollected = null;
    this.onLootMessage = null;
    this.onDragonUpdate = null;
    this.onDragonDefeated = null;
    this.onWardenUpdate = null;
    this.onWardenDefeated = null;
    this.onNetherKill = null;
    this.shockwaves = [];
  }

  clearAll() {
    for (const m of this.mobs) this.group.remove(m.mesh);
    for (const cr of this.creepers) this.group.remove(cr.mesh);
    for (const pm of this.pinkMobs) this.group.remove(pm.mesh);
    for (const a of this.animals) this.group.remove(a.mesh);
    for (const c of this.crystals) this.group.remove(c.mesh);
    for (const p of this.projectiles) this.group.remove(p.mesh);
    for (const s of this.shockwaves) this.group.remove(s.mesh);
    if (this.dragon) this.group.remove(this.dragon.mesh);
    if (this.warden) {
      this.group.remove(this.warden.mesh);
      if (this.warden.telegraph) this.group.remove(this.warden.telegraph);
    }

    this.mobs = [];
    this.creepers = [];
    this.pinkMobs = [];
    this.animals = [];
    this.crystals = [];
    this.projectiles = [];
    this.shockwaves = [];
    this.dragon = null;
    this.warden = null;
  }

  resetOverworldEntities() {
    this.clearAll();
    this.initialSpawnDone = false;
    this.mobSpawnTimer = 180;
    this.creeperSpawnTimer = 180;
    this.wardenRespawnTimer = 0;
    this.spawnAnimals(6);
    this.spawnWarden();
  }

  resumeOverworldEntities() {
    this.clearAll();
    this.spawnAnimals(6);
    if (this.wardenRespawnTimer <= 0) {
      this.spawnWarden();
    }
  }

  spawnHostileMobs(count = 1) {
    if (this.world.dimension !== "overworld") return;
    const mobGeo = new THREE.BoxGeometry(0.85, 0.85, 0.85);

    for (let i = 0; i < count; i++) {
      if (this.mobs.length >= 10) break;
      const x = 4 + Math.random() * (WORLD_WIDTH - 8);
      const z = 4 + Math.random() * (WORLD_DEPTH - 8);
      if (Math.hypot(x - this.player.position.x, z - this.player.position.z) < 5) continue;
      if (this.world.hasTorchNear(x, z, 8)) continue;

      const y = this.world.getSurfaceHeight(x, z);
      const mat = new THREE.MeshLambertMaterial({ color: 0xef4444 });
      const mesh = new THREE.Mesh(mobGeo, mat);
      mesh.position.set(x, y + 0.45, z);
      mesh.userData.entityType = "mob";

      this.group.add(mesh);
      this.mobs.push({
        mesh,
        hp: 70,
        maxHp: 70,
        hitCooldown: 0,
        hopPhase: Math.random() * Math.PI * 2
      });
    }
  }

  spawnCreeper() {
    if (this.world.dimension !== "overworld" || this.creepers.length >= 2) return;
    const geo = new THREE.BoxGeometry(0.85, 1.35, 0.85);
    for (let attempt = 0; attempt < 8; attempt++) {
      const x = 4 + Math.random() * (WORLD_WIDTH - 8);
      const z = 4 + Math.random() * (WORLD_DEPTH - 8);
      if (Math.hypot(x - this.player.position.x, z - this.player.position.z) < 6) continue;
      if (this.world.hasTorchNear(x, z, 8)) continue;

      const y = this.world.getSurfaceHeight(x, z);
      const mat = new THREE.MeshLambertMaterial({ color: 0x22c55e });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y + 0.68, z);
      mesh.userData.entityType = "creeper";

      this.group.add(mesh);
      this.creepers.push({
        mesh,
        hp: 70,
        maxHp: 70,
        fuseTimer: -1
      });
      this.onLootMessage?.("警告：附近出現了自爆怪（小心 9×9 爆炸）！");
      break;
    }
  }

  spawnAnimals(animalCount = 6) {
    const animalTypes = ["pig", "sheep", "chicken"];
    for (let i = 0; i < animalCount; i++) {
      const kind = animalTypes[i % animalTypes.length];
      const x = 5 + Math.random() * (WORLD_WIDTH - 10);
      const z = 5 + Math.random() * (WORLD_DEPTH - 10);
      const y = this.world.getSurfaceHeight(x, z);

      const animalMesh = this.createAnimalMesh(kind);
      animalMesh.position.set(x, y + 0.4, z);
      this.group.add(animalMesh);

      this.animals.push({
        kind,
        mesh: animalMesh,
        hp: kind === "chicken" ? 6 : 10,
        dirAngle: Math.random() * Math.PI * 2,
        moveTimer: 1 + Math.random() * 2
      });
    }
  }

  createAnimalMesh(kind) {
    const g = new THREE.Group();
    if (kind === "pig") {
      const pink = new THREE.MeshLambertMaterial({ color: 0xf472b6 });
      const snoutMat = new THREE.MeshLambertMaterial({ color: 0xfbcfe8 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.55, 0.9), pink);
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.15), snoutMat);
      snout.position.set(0, -0.05, 0.5);
      g.add(body, snout);
    } else if (kind === "sheep") {
      const wool = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
      const faceMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.65, 0.95), wool);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.35), faceMat);
      head.position.set(0, 0.15, 0.52);
      g.add(body, head);
    } else {
      const white = new THREE.MeshLambertMaterial({ color: 0xffffff });
      const beakMat = new THREE.MeshLambertMaterial({ color: 0xf59e0b });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.55), white);
      const beak = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.18), beakMat);
      beak.position.set(0, 0.05, 0.34);
      g.add(body, beak);
    }
    g.userData.entityType = "animal";
    g.traverse((c) => {
      if (c.isMesh) {
        c.userData.entityType = "animal";
        c.userData.ownerGroup = g;
      }
    });
    return g;
  }

  spawnWarden() {
    if (this.world.dimension !== "overworld" || this.warden) return;

    const g = new THREE.Group();
    const darkTeal = new THREE.MeshLambertMaterial({ color: 0x0f293a });
    const coreMat = new THREE.MeshLambertMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.7
    });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.5, 0.9), darkTeal);
    torso.position.set(0, 1.35, 0);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 0.9), darkTeal);
    head.position.set(0, 2.5, 0);
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.96), coreMat);
    core.position.set(0, 1.45, 0);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.4, 0.45), darkTeal);
    armL.position.set(-0.92, 1.35, 0);
    const armR = armL.clone();
    armR.position.x = 0.92;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.7, 0.55), darkTeal);
    legL.position.set(-0.35, 0.35, 0);
    const legR = legL.clone();
    legR.position.x = 0.35;

    g.add(torso, head, core, armL, armR, legL, legR);
    g.userData.entityType = "warden";
    g.traverse((c) => {
      if (c.isMesh) {
        c.userData.entityType = "warden";
        c.userData.ownerGroup = g;
      }
    });

    const cx = Math.floor(WORLD_WIDTH / 2);
    const cz = Math.floor(WORLD_DEPTH / 2);
    g.position.set(cx, 100, cz);
    this.group.add(g);

    // 音波攻擊 1 秒前搖預警光束
    const teleGeo = new THREE.CylinderGeometry(0.08, 0.08, 1, 6);
    teleGeo.translate(0, 0.5, 0);
    teleGeo.rotateX(Math.PI / 2);
    const teleMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.55
    });
    const telegraph = new THREE.Mesh(teleGeo, teleMat);
    telegraph.visible = false;
    this.group.add(telegraph);

    this.warden = {
      mesh: g,
      coreMat,
      telegraph,
      hp: 7500,
      maxHp: 7500,
      damage: 19,
      provoked: false,
      hitCooldown: 0,
      patrolAngle: 0,
      sonicCooldown: 5,
      sonicWindup: 0,
      sonicDir: new THREE.Vector3(0, 0, 1),
      waveCooldown: 8
    };
    this.onWardenUpdate?.(this.warden.hp, this.warden.maxHp);
  }

  killWarden(reasonMsg) {
    if (!this.warden) return;
    this.group.remove(this.warden.mesh);
    if (this.warden.telegraph) this.group.remove(this.warden.telegraph);
    this.warden = null;
    this.wardenKillCount += 1;
    this.wardenRespawnTimer = 300;
    this.player.goldenApples += 1;
    this.player.onInventoryChange?.();
    this.audio?.playBreak();
    this.onWardenUpdate?.(0, 7500);
    this.onLootMessage?.(reasonMsg);
    this.onWardenDefeated?.();
  }

  getDragonDamageBonus() {
    return 1 + Math.min(1.0, this.wardenKillCount * 0.05);
  }

  spawnEndBossArena(speedrunMode = false) {
    this.clearAll();
    const cx = WORLD_WIDTH / 2;
    const cz = WORLD_DEPTH / 2;

    const crystalGeo = new THREE.OctahedronGeometry(0.65, 0);
    const crystalPositions = [
      [cx - 8 + 0.5, 17.8, cz - 8 + 0.5],
      [cx + 8 + 0.5, 17.8, cz + 8 + 0.5]
    ];

    for (const [x, y, z] of crystalPositions) {
      const mat = new THREE.MeshLambertMaterial({
        color: 0xe879f9,
        emissive: 0xa855f7,
        emissiveIntensity: 0.7
      });
      const mesh = new THREE.Mesh(crystalGeo, mat);
      mesh.position.set(x, y, z);
      mesh.userData.entityType = "crystal";
      this.group.add(mesh);
      this.crystals.push({ mesh, hp: 1 });
    }

    const dragonGroup = new THREE.Group();
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0x1e1b2e });
    const eyeMat = new THREE.MeshLambertMaterial({
      color: 0xe879f9,
      emissive: 0xc084fc,
      emissiveIntensity: 0.9
    });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 3.2), bodyMat);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 1.3), bodyMat);
    head.position.set(0, 0.25, 2.2);

    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.2), eyeMat);
    eyeL.position.set(-0.32, 0.4, 2.82);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.32;

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 2.4), bodyMat);
    tail.position.set(0, 0.1, -2.6);

    const wingGeo = new THREE.BoxGeometry(3.2, 0.14, 1.5);
    const wingL = new THREE.Mesh(wingGeo, bodyMat);
    wingL.position.set(-2.2, 0.3, 0);
    const wingR = new THREE.Mesh(wingGeo, bodyMat);
    wingR.position.set(2.2, 0.3, 0);

    dragonGroup.add(torso, head, eyeL, eyeR, tail, wingL, wingR);
    dragonGroup.userData.entityType = "dragon";
    dragonGroup.traverse((child) => {
      if (child.isMesh) {
        child.userData.entityType = "dragon";
        child.userData.ownerGroup = dragonGroup;
      }
    });

    dragonGroup.position.set(cx, 20, cz - 10);
    this.group.add(dragonGroup);

    const dmgMult = 1 + Math.min(1.0, this.dragonKillCount * 0.1);
    const finalMaxHp = 3000; // 生存與速通皆固定為 3000 HP，重複挑戰不增加

    this.dragon = {
      mesh: dragonGroup,
      wingL,
      wingR,
      hp: finalMaxHp,
      maxHp: finalMaxHp,
      damageMult: dmgMult,
      angle: 0,
      state: "orbit",
      stateTimer: 15,
      fireCooldown: 2.5,
      healTimer: 0
    };

    this.onDragonUpdate?.(this.dragon.hp, this.dragon.maxHp, dmgMult);
  }

  spawnNetherPinkMob() {
    if (this.world.dimension !== "nether" || this.pinkMobs.length >= 6) return;
    const cx = Math.floor(WORLD_WIDTH / 2);
    const cz = Math.floor(WORLD_DEPTH / 2);
    const x = cx - 9 + Math.random() * 18;
    const z = cz - 9 + Math.random() * 18;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 1.1, 0.9),
      new THREE.MeshLambertMaterial({ color: 0xf472b6, emissive: 0xdb2777, emissiveIntensity: 0.25 })
    );
    mesh.position.set(x, 11.55, z);
    mesh.userData.entityType = "pink_mob";
    this.group.add(mesh);
    this.pinkMobs.push({ mesh, hp: 35, hitCooldown: 0 });
  }

  spawnPearl(origin, direction) {
    const geo = new THREE.SphereGeometry(0.22, 8, 8);
    const mat = new THREE.MeshBasicMaterial({ color: 0x2dd4bf });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    this.group.add(mesh);
    this.projectiles.push({
      mesh,
      velocity: direction.clone().multiplyScalar(20),
      isPearl: true,
      gravity: 18,
      life: 4.0
    });
    this.audio?.playJump();
  }

  getTargetableMeshes() {
    const list = [];
    for (const m of this.mobs) list.push(m.mesh);
    for (const cr of this.creepers) list.push(cr.mesh);
    for (const pm of this.pinkMobs) list.push(pm.mesh);
    for (const a of this.animals) list.push(a.mesh);
    for (const c of this.crystals) list.push(c.mesh);
    if (this.dragon) list.push(this.dragon.mesh);
    if (this.warden) list.push(this.warden.mesh);
    return list;
  }

  applyKnockback(mesh, amount = 1.2, minX = 1.5, maxX = WORLD_WIDTH - 1.5, minZ = 1.5, maxZ = WORLD_DEPTH - 1.5) {
    const dx = mesh.position.x - this.player.position.x;
    const dz = mesh.position.z - this.player.position.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = mesh.position.x + (dx / len) * amount;
    const nz = mesh.position.z + (dz / len) * amount;
    mesh.position.x = Math.max(minX, Math.min(maxX, nx));
    mesh.position.z = Math.max(minZ, Math.min(maxZ, nz));
  }

  hitEntity(hitObject, damage = 5, isCrit = false) {
    const target = hitObject.userData?.ownerGroup || hitObject;
    const type = target.userData?.entityType;
    if (!type) return false;

    const finalDmg = isCrit ? Math.round(damage * 1.5) : damage;

    if (type === "mob") {
      const idx = this.mobs.findIndex((m) => m.mesh === target);
      if (idx === -1) return false;
      const mob = this.mobs[idx];
      mob.hp -= finalDmg;
      mob.mesh.material.emissive.setHex(0xffffff);
      setTimeout(() => {
        if (mob.mesh.material) mob.mesh.material.emissive.setHex(0x000000);
      }, 90);

      if (mob.hp <= 0) {
        this.group.remove(mob.mesh);
        this.mobs.splice(idx, 1);
        this.audio?.playBreak();
        this.onCoreCollected?.(1);

        const roll = Math.random();
        if (roll < 0.45) {
          this.player.addItem(IRON_ORE_ID, 1);
          this.onLootMessage?.("擊敗怪物獲得戰利品：鐵礦 ×1！");
        } else if (roll < 0.78) {
          this.player.addItem(3, 2);
          this.onLootMessage?.("擊敗怪物獲得戰利品：石頭 ×2！");
        } else {
          this.player.addFood("pork", 1);
          this.onLootMessage?.("擊敗怪物獲得戰利品：烤豬排 ×1！");
        }
      } else {
        this.applyKnockback(mob.mesh, 1.3);
        this.audio?.playPlace();
      }
      return true;
    }

    if (type === "creeper") {
      const idx = this.creepers.findIndex((c) => c.mesh === target);
      if (idx === -1) return false;
      const cr = this.creepers[idx];
      cr.hp -= finalDmg;
      if (cr.hp <= 0) {
        this.group.remove(cr.mesh);
        this.creepers.splice(idx, 1);
        this.audio?.playBreak();
        this.player.addItem(IRON_ORE_ID, 1);
        this.onLootMessage?.("擊敗自爆怪獲得：鐵礦 ×1！");
      } else {
        this.applyKnockback(cr.mesh, 1.4);
        this.audio?.playPlace();
      }
      return true;
    }

    if (type === "pink_mob") {
      const idx = this.pinkMobs.findIndex((p) => p.mesh === target);
      if (idx === -1) return false;
      const pm = this.pinkMobs[idx];
      pm.hp -= finalDmg;
      if (pm.hp <= 0) {
        this.group.remove(pm.mesh);
        this.pinkMobs.splice(idx, 1);
        this.audio?.playBreak();
        this.netherKills += 1;
        this.player.pearls += 1;
        this.player.onInventoryChange?.();
        this.onNetherKill?.(this.netherKills);
        this.onLootMessage?.(`擊敗粉色怪物 (${this.netherKills}/5)！獲得「珍珠 ×1」（按 T 拋物線瞬移）`);
      } else {
        const cx = Math.floor(WORLD_WIDTH / 2);
        const cz = Math.floor(WORLD_DEPTH / 2);
        this.applyKnockback(pm.mesh, 1.3, cx - 10.5, cx + 10.5, cz - 10.5, cz + 10.5);
        this.audio?.playPlace();
      }
      return true;
    }

    if (type === "animal") {
      const idx = this.animals.findIndex((a) => a.mesh === target);
      if (idx === -1) return false;
      const animal = this.animals[idx];
      animal.hp -= finalDmg;
      this.audio?.playPlace();

      if (animal.hp <= 0) {
        this.group.remove(animal.mesh);
        this.animals.splice(idx, 1);
        this.audio?.playBreak();
        const count = Math.random() < 0.4 ? 2 : 1;
        if (animal.kind === "pig") {
          this.player.addFood("pork", count);
          this.onLootMessage?.(`獲得烤豬排 ×${count}（按 Z 食用：+6 HP 與抗性）`);
        } else if (animal.kind === "sheep") {
          this.player.addFood("mutton", count);
          this.onLootMessage?.(`獲得鮮嫩羊排 ×${count}（按 X 食用：+4 HP 與加速）`);
        } else {
          this.player.addFood("chicken", count);
          this.onLootMessage?.(`獲得香脆雞腿 ×${count}（按 V 食用：+3 HP 與力量）`);
        }
      }
      return true;
    }

    if (type === "warden" && this.warden) {
      this.warden.provoked = true;
      this.warden.hp = Math.max(0, this.warden.hp - finalDmg);
      const cx = Math.floor(WORLD_WIDTH / 2);
      const cz = Math.floor(WORLD_DEPTH / 2);
      this.applyKnockback(this.warden.mesh, 0.8, cx - 9.4, cx + 9.4, cz - 9.4, cz + 9.4);
      this.onWardenUpdate?.(this.warden.hp, this.warden.maxHp);
      this.audio?.playPlace();

      if (this.warden.hp <= 0) {
        this.killWarden("擊敗伏首者！獲得「金蘋果 ×1」（按 G 食用）！");
      }
      return true;
    }

    if (type === "crystal") {
      const idx = this.crystals.findIndex((c) => c.mesh === target);
      if (idx === -1) return false;
      const c = this.crystals[idx];
      this.group.remove(c.mesh);
      this.crystals.splice(idx, 1);
      this.audio?.playBreak();
      return true;
    }

    if (type === "dragon" && this.dragon) {
      const dragonDmg = Math.round(finalDmg * this.getDragonDamageBonus());
      this.dragon.hp = Math.max(0, this.dragon.hp - dragonDmg);
      this.onDragonUpdate?.(this.dragon.hp, this.dragon.maxHp, this.dragon.damageMult);
      this.audio?.playPlace();

      if (this.dragon.hp <= 0) {
        this.group.remove(this.dragon.mesh);
        this.dragon = null;
        this.dragonKillCount += 1;
        this.player.totems += 1;
        if (this.dragonKillCount === 1) {
          this.player.hasDragonEgg = true;
        }
        this.player.onInventoryChange?.();
        this.onDragonDefeated?.(this.dragonKillCount);
      }
      return true;
    }

    return false;
  }

  spawnPlayerBolt(origin, direction, damage = 6) {
    const geo = new THREE.SphereGeometry(0.18, 6, 6);
    const mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    this.group.add(mesh);

    this.projectiles.push({
      mesh,
      velocity: direction.clone().multiplyScalar(28),
      fromPlayer: true,
      damage,
      life: 1.4
    });
    this.audio?.playJump();
  }

  spawnWardenSonic(origin, dir) {
    const geo = new THREE.SphereGeometry(0.42, 8, 8);
    const mat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    this.group.add(mesh);

    this.projectiles.push({
      mesh,
      velocity: dir.clone().multiplyScalar(24),
      fromPlayer: false,
      damage: 10,
      fixedDamage: true,
      life: 1.8
    });
    this.audio?.playBreak();
  }

  spawnSoundWave(origin) {
    const geo = new THREE.RingGeometry(0.4, 0.9, 24);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(origin.x, origin.y + 0.3, origin.z);
    this.group.add(mesh);
    this.shockwaves.push({ mesh, life: 0.6, maxLife: 0.6 });
    this.audio?.playBreak();
  }

  spawnDragonFireball(origin, targetPos, dmg = 3) {
    const dir = targetPos.clone().sub(origin).normalize();
    const geo = new THREE.SphereGeometry(0.35, 8, 8);
    const mat = new THREE.MeshBasicMaterial({ color: 0xd946ef });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    this.group.add(mesh);

    this.projectiles.push({
      mesh,
      velocity: dir.multiplyScalar(14),
      fromPlayer: false,
      damage: dmg,
      life: 3.0
    });
  }

  update(dt) {
    const pPos = this.player.position;

    // 0. 主世界敵對生物定時生成（20s 後生 3 隻，之後每 15s 生 1 隻，上限 10 隻）
    if (this.world.dimension === "overworld") {
      this.mobSpawnTimer -= dt;
      if (this.mobSpawnTimer <= 0) {
        if (!this.initialSpawnDone) {
          this.initialSpawnDone = true;
          this.spawnHostileMobs(3);
          this.onLootMessage?.("警告：荒野出現了 3 隻敵對生物！");
        } else {
          this.spawnHostileMobs(1);
        }
        this.mobSpawnTimer = 15;
      }

      // 遊戲 60 秒後每 30 秒生成 1 隻自爆怪（最多 2 隻）
      this.creeperSpawnTimer -= dt;
      if (this.creeperSpawnTimer <= 0) {
        this.spawnCreeper();
        this.creeperSpawnTimer = 30;
      }

      // 伏首者 300 秒刷新計時
      if (!this.warden && this.wardenRespawnTimer > 0) {
        this.wardenRespawnTimer -= dt;
        if (this.wardenRespawnTimer <= 0) {
          this.wardenRespawnTimer = 0;
          this.spawnWarden();
          this.onLootMessage?.("高空白色平台（y=100）的「伏首者」已重新刷新！");
        }
      }
    }

    // 0.5 地獄維度：每 3 秒生成 1 隻粉色怪物
    if (this.world.dimension === "nether") {
      this.netherSpawnTimer -= dt;
      if (this.netherSpawnTimer <= 0) {
        this.netherSpawnTimer = 3.0;
        this.spawnNetherPinkMob();
      }
      for (const pm of this.pinkMobs) {
        pm.hitCooldown = Math.max(0, pm.hitCooldown - dt);
        const dx = pPos.x - pm.mesh.position.x;
        const dz = pPos.z - pm.mesh.position.z;
        const dist = Math.hypot(dx, dz);
        const cx = Math.floor(WORLD_WIDTH / 2);
        const cz = Math.floor(WORLD_DEPTH / 2);
        if (dist > 0.8) {
          const speed = 2.8;
          const nx = pm.mesh.position.x + (dx / dist) * speed * dt;
          const nz = pm.mesh.position.z + (dz / dist) * speed * dt;
          pm.mesh.position.x = Math.max(cx - 10.5, Math.min(cx + 10.5, nx));
          pm.mesh.position.z = Math.max(cz - 10.5, Math.min(cz + 10.5, nz));
          pm.mesh.lookAt(pPos.x, pm.mesh.position.y, pPos.z);
        }
        if (dist < 1.2 && Math.abs(pPos.y - pm.mesh.position.y) < 1.8 && pm.hitCooldown <= 0) {
          this.player.takeDamage(3);
          pm.hitCooldown = 1.0;
        }
      }
    }

    // 1. 敵對怪物 AI
    for (const mob of this.mobs) {
      mob.hitCooldown = Math.max(0, mob.hitCooldown - dt);
      const dx = pPos.x - mob.mesh.position.x;
      const dz = pPos.z - mob.mesh.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 14 && dist > 0.7) {
        const speed = 2.4;
        const nx = mob.mesh.position.x + (dx / dist) * speed * dt;
        const nz = mob.mesh.position.z + (dz / dist) * speed * dt;
        const groundY = this.world.getSurfaceHeight(nx, nz);

        mob.hopPhase += dt * 7;
        const hop = Math.abs(Math.sin(mob.hopPhase)) * 0.45;
        mob.mesh.position.set(nx, groundY + 0.45 + hop, nz);
        mob.mesh.lookAt(pPos.x, mob.mesh.position.y, pPos.z);
      }

      if (dist < 1.15 && Math.abs(pPos.y - mob.mesh.position.y) < 1.6 && mob.hitCooldown <= 0) {
        this.player.takeDamage(2);
        mob.hitCooldown = 1.0;
      }
    }

    // 1.5 自爆怪 AI（靠近引爆，9×9 範圍最高 20 傷，每遠 1 格減 3 傷，可用護甲減傷）
    for (let i = this.creepers.length - 1; i >= 0; i--) {
      const cr = this.creepers[i];
      const dx = pPos.x - cr.mesh.position.x;
      const dz = pPos.z - cr.mesh.position.z;
      const dist = Math.hypot(dx, dz);

      if (cr.fuseTimer < 0) {
        if (dist < 16 && dist > 1.3) {
          const speed = 2.6;
          const nx = cr.mesh.position.x + (dx / dist) * speed * dt;
          const nz = cr.mesh.position.z + (dz / dist) * speed * dt;
          const gy = this.world.getSurfaceHeight(nx, nz);
          cr.mesh.position.set(nx, gy + 0.68, nz);
          cr.mesh.lookAt(pPos.x, cr.mesh.position.y, pPos.z);
        }
        if (dist <= 2.2 && Math.abs(pPos.y - cr.mesh.position.y) < 2.5) {
          cr.fuseTimer = 1.2;
        }
      } else {
        cr.fuseTimer -= dt;
        const flash = Math.floor(cr.fuseTimer * 12) % 2 === 0;
        cr.mesh.material.emissive.setHex(flash ? 0xffffff : 0x000000);

        if (cr.fuseTimer <= 0) {
          this.spawnSoundWave(cr.mesh.position);
          if (Math.abs(dx) <= 4.5 && Math.abs(dz) <= 4.5 && Math.abs(pPos.y - cr.mesh.position.y) <= 4) {
            const dmg = Math.max(1, 20 - Math.floor(dist) * 3);
            this.player.takeDamage(dmg);
          }
          this.group.remove(cr.mesh);
          this.creepers.splice(i, 1);
        }
      }
    }

    // 2. 友好動物漫步 AI
    for (const animal of this.animals) {
      animal.moveTimer -= dt;
      if (animal.moveTimer <= 0) {
        animal.dirAngle = Math.random() * Math.PI * 2;
        animal.moveTimer = 2 + Math.random() * 2.5;
      }
      const speed = 1.1;
      const nx = animal.mesh.position.x + Math.cos(animal.dirAngle) * speed * dt;
      const nz = animal.mesh.position.z + Math.sin(animal.dirAngle) * speed * dt;
      if (nx > 3 && nx < WORLD_WIDTH - 3 && nz > 3 && nz < WORLD_DEPTH - 3) {
        const gy = this.world.getSurfaceHeight(nx, nz);
        animal.mesh.position.set(nx, gy + 0.4, nz);
        animal.mesh.rotation.y = Math.atan2(Math.cos(animal.dirAngle), Math.sin(animal.dirAngle));
      } else {
        animal.dirAngle += Math.PI;
      }
    }

    // 3. 伏首者 AI（未受攻擊不離開平台；受攻擊後可追擊並施放音波與聲浪攻擊）
    if (this.warden) {
      const w = this.warden;
      w.hitCooldown = Math.max(0, w.hitCooldown - dt);

      const cx = Math.floor(WORLD_WIDTH / 2);
      const cz = Math.floor(WORLD_DEPTH / 2);

      if (!w.provoked) {
        w.patrolAngle += dt * 0.6;
        const tx = cx + Math.cos(w.patrolAngle) * 5;
        const tz = cz + Math.sin(w.patrolAngle) * 5;
        w.mesh.position.set(tx, 100, tz);
        w.mesh.lookAt(
          cx + Math.cos(w.patrolAngle + 0.1) * 5,
          100,
          cz + Math.sin(w.patrolAngle + 0.1) * 5
        );
      } else {
        const dx = pPos.x - w.mesh.position.x;
        const dz = pPos.z - w.mesh.position.z;
        const dist = Math.hypot(dx, dz);

        // 音波攻擊 1 秒前搖處理
        if (w.sonicWindup > 0) {
          w.sonicWindup -= dt;
          w.coreMat.emissiveIntensity = 2.5;
          const origin = w.mesh.position.clone().add(new THREE.Vector3(0, 1.5, 0));
          w.telegraph.visible = true;
          w.telegraph.position.copy(origin);
          w.telegraph.lookAt(origin.clone().add(w.sonicDir));
          w.telegraph.scale.set(1, 1, 22);

          if (w.sonicWindup <= 0) {
            w.telegraph.visible = false;
            w.coreMat.emissiveIntensity = 0.7;
            this.spawnWardenSonic(origin, w.sonicDir);
          }
        } else {
          if (dist > 0.9) {
            const speed = 3.2;
            const nx = w.mesh.position.x + (dx / dist) * speed * dt;
            const nz = w.mesh.position.z + (dz / dist) * speed * dt;
            // 伏首者不會離開雲朵層（限制在 20×20 白色平台範圍內）
            w.mesh.position.x = Math.max(cx - 9.4, Math.min(cx + 9.4, nx));
            w.mesh.position.z = Math.max(cz - 9.4, Math.min(cz + 9.4, nz));
          }
          w.mesh.position.y = 100;
          w.mesh.lookAt(pPos.x, w.mesh.position.y, pPos.z);

          // 觸發音波攻擊（前搖 1 秒）
          w.sonicCooldown -= dt;
          if (w.sonicCooldown <= 0 && dist < 26) {
            w.sonicCooldown = 6.5;
            w.sonicWindup = 1.0;
            const origin = w.mesh.position.clone().add(new THREE.Vector3(0, 1.5, 0));
            const targetCenter = pPos.clone().add(new THREE.Vector3(0, 1.1, 0));
            w.sonicDir.copy(targetCenter.sub(origin).normalize());
            this.onLootMessage?.("伏首者正在蓄力「音波攻擊」（1秒後發射，快閃避）！");
          }

          // 觸發聲浪攻擊（周圍範圍）
          w.waveCooldown -= dt;
          if (w.waveCooldown <= 0 && dist < 14) {
            w.waveCooldown = 9.0;
            this.spawnSoundWave(w.mesh.position);
            if (dist < 7.5 && Math.abs(pPos.y - w.mesh.position.y) < 4) {
              this.player.takeDamage(8);
            }
          }

          if (dist < 1.6 && Math.abs(pPos.y - w.mesh.position.y) < 2.4 && w.hitCooldown <= 0) {
            this.player.takeDamage(w.damage);
            w.hitCooldown = 1.2;
          }
        }
      }
    }

    // 更新聲浪擴散動畫
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        this.group.remove(sw.mesh);
        this.shockwaves.splice(i, 1);
        continue;
      }
      const p = 1 - sw.life / sw.maxLife;
      sw.mesh.scale.setScalar(1 + p * 8.5);
      sw.mesh.material.opacity = 0.75 * (1 - p);
    }

    // 4. 終界水晶旋轉
    for (const c of this.crystals) {
      c.mesh.rotation.y += dt * 2.2;
      c.mesh.rotation.x += dt * 0.8;
    }

    // 5. 終界龍 AI（每盤旋 15 秒，於終界祭壇停留 3 秒）
    if (this.dragon) {
      const d = this.dragon;
      const cx = WORLD_WIDTH / 2;
      const cz = WORLD_DEPTH / 2;
      d.stateTimer -= dt;

      if (d.state === "orbit") {
        d.angle += dt * 0.65;
        const radius = 12;
        const targetX = cx + Math.cos(d.angle) * radius;
        const targetZ = cz + Math.sin(d.angle) * radius;
        const targetY = 18 + Math.sin(d.angle * 2) * 2.0;

        d.mesh.position.lerp(new THREE.Vector3(targetX, targetY, targetZ), Math.min(1, dt * 4));
        const nextAngle = d.angle + 0.1;
        d.mesh.lookAt(
          cx + Math.cos(nextAngle) * radius,
          targetY,
          cz + Math.sin(nextAngle) * radius
        );

        d.fireCooldown -= dt;
        if (d.fireCooldown <= 0) {
          d.fireCooldown = 2.6;
          const playerCenter = pPos.clone().add(new THREE.Vector3(0, 1, 0));
          const fireballDmg = Math.round(3 * d.damageMult);
          this.spawnDragonFireball(d.mesh.position.clone(), playerCenter, fireballDmg);
        }

        if (d.stateTimer <= 0) {
          d.state = "perch";
          d.stateTimer = 3.0;
        }
      } else {
        const altarHover = new THREE.Vector3(cx + 0.5, 13.8, cz + 0.5);
        d.mesh.position.lerp(altarHover, Math.min(1, dt * 3.5));
        d.mesh.lookAt(pPos.x, 13.8, pPos.z);

        if (d.stateTimer <= 0) {
          d.state = "orbit";
          d.stateTimer = 15.0;
        }
      }

      const flap = Math.sin(performance.now() * 0.008) * 0.45;
      d.wingL.rotation.z = flap;
      d.wingR.rotation.z = -flap;

      if (this.crystals.length > 0 && d.hp < d.maxHp) {
        d.healTimer += dt;
        if (d.healTimer >= 1.5) {
          d.healTimer = 0;
          d.hp = Math.min(d.maxHp, d.hp + this.crystals.length * 2);
          this.onDragonUpdate?.(d.hp, d.maxHp, d.damageMult);
        }
      }
    }

    // 6. 更新投射物（含拋物線珍珠瞬移）
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      proj.life -= dt;
      if (proj.gravity) {
        proj.velocity.y -= proj.gravity * dt;
      }
      proj.mesh.position.addScaledVector(proj.velocity, dt);

      let remove = proj.life <= 0;

      if (proj.isPearl) {
        const px = Math.floor(proj.mesh.position.x);
        const py = Math.floor(proj.mesh.position.y);
        const pz = Math.floor(proj.mesh.position.z);
        if (this.world.isSolid(px, py, pz) || py <= 1 || remove) {
          const safeX = Math.max(1.5, Math.min(WORLD_WIDTH - 1.5, proj.mesh.position.x));
          const safeZ = Math.max(1.5, Math.min(WORLD_DEPTH - 1.5, proj.mesh.position.z));
          this.player.position.set(safeX, Math.max(1.5, proj.mesh.position.y + 0.6), safeZ);
          this.player.velocity.set(0, 0, 0);
          this.player.peakY = this.player.position.y;
          this.player.syncCamera();
          this.audio?.playJump();
          remove = true;
        }
      } else if (!remove && proj.fromPlayer) {
        const boltDmg = proj.damage ?? 6;
        for (const c of this.crystals) {
          if (proj.mesh.position.distanceTo(c.mesh.position) < 1.2) {
            this.hitEntity(c.mesh, boltDmg, false);
            remove = true;
            break;
          }
        }
        if (!remove && this.dragon) {
          if (proj.mesh.position.distanceTo(this.dragon.mesh.position) < 2.8) {
            this.hitEntity(this.dragon.mesh, boltDmg, false);
            remove = true;
          }
        }
      } else if (!remove && !proj.fromPlayer) {
        const playerCenter = pPos.clone().add(new THREE.Vector3(0, 0.9, 0));
        if (proj.mesh.position.distanceTo(playerCenter) < 1.1) {
          this.player.takeDamage(proj.damage ?? 3, false, Boolean(proj.fixedDamage));
          remove = true;
        }
      }

      if (remove) {
        this.group.remove(proj.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }
}
