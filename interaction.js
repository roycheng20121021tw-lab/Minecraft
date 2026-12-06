import * as THREE from "three";
import {
  PLACEABLE_BLOCKS,
  ALL_BLOCKS,
  ALTAR_ID,
  GLOW_ID,
  CRAFTING_TABLE_ID,
  IRON_ORE_ID,
  RETURN_ALTAR_ID,
  DIAMOND_ORE_ID,
  DOOR_CLOSED_ID,
  DOOR_OPEN_ID,
  TORCH_ID,
  CLOUD_ALTAR_ID,
  MACE_PEDESTAL_ID,
  BEDROCK_ID,
  LAVA_ID,
  NETHER_EXIT_ID,
  getBlockDef
} from "./world.js";

const MAX_REACH = 6.5;

/**
 * 處理準心射線偵測、按住挖掘進度條、背包消耗放置、工作檯與終界祭壇互動。
 */
export class BlockInteraction {
  constructor(scene, camera, world, player, entities, audio) {
    this.scene = scene;
    this.camera = camera;
    this.world = world;
    this.player = player;
    this.entities = entities;
    this.audio = audio;

    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = MAX_REACH;
    this.center = new THREE.Vector2(0, 0);

    this.selectedIndex = 0;
    this.currentTarget = null;
    this.particles = [];

    // 挖掘進度狀態
    this.isMining = false;
    this.miningTargetKey = "";
    this.miningProgress = 0;
    this.miningWrap = document.getElementById("mining-progress-wrap");
    this.miningFill = document.getElementById("mining-progress-fill");

    this.onAltarInteract = null;
    this.onReturnAltarInteract = null;
    this.onCloudAltarInteract = null;
    this.onNetherExitInteract = null;
    this.onGlowCoreDrop = null;
    this.onCraftingOpen = null;
    this.onNotify = null;

    // 高亮方塊外框
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.008, 1.008, 1.008));
    const lineMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9
    });
    this.highlightBox = new THREE.LineSegments(edges, lineMat);
    this.highlightBox.visible = false;
    this.scene.add(this.highlightBox);

    this.particleGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);

    this.buildHotbarUI();
    this.bindEvents();
  }

  buildHotbarUI() {
    const hotbar = document.getElementById("hotbar");
    hotbar.innerHTML = "";

    this.player.hotbarSlots.forEach((blockId, index) => {
      const block = getBlockDef(blockId);
      if (!block) return;

      const slot = document.createElement("div");
      slot.className = "hotbar-slot" + (index === this.selectedIndex ? " active" : "");
      slot.dataset.index = String(index);

      const key = document.createElement("span");
      key.className = "slot-key";
      key.textContent = String(index + 1);

      const count = document.createElement("span");
      count.className = "slot-count";
      count.textContent = String(this.player.getCount(block.id));

      const swatch = document.createElement("div");
      swatch.className = "slot-swatch";
      swatch.style.background = block.color;

      const name = document.createElement("span");
      name.className = "slot-name";
      name.textContent = block.name;

      slot.append(key, count, swatch, name);
      slot.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        this.selectSlot(index);
      });
      hotbar.appendChild(slot);
    });
  }

  refreshHotbarCounts() {
    this.buildHotbarUI();
  }

  selectSlot(index) {
    const len = this.player.hotbarSlots.length;
    this.selectedIndex = ((index % len) + len) % len;
    const slots = document.querySelectorAll(".hotbar-slot");
    slots.forEach((el, idx) => {
      el.classList.toggle("active", idx === this.selectedIndex);
    });
  }

  resetMining() {
    this.miningProgress = 0;
    this.miningTargetKey = "";
    if (this.miningWrap) {
      this.miningWrap.classList.add("hidden");
    }
    if (this.miningFill) {
      this.miningFill.style.width = "0%";
    }
  }

  bindEvents() {
    window.addEventListener("keydown", (e) => {
      if (!this.player.isPlaying) return;
      const num = Number(e.key);
      if (num >= 1 && num <= 9) {
        this.selectSlot(num - 1);
      }
    });

    window.addEventListener("wheel", (e) => {
      if (!this.player.isPlaying) return;
      const dir = e.deltaY > 0 ? 1 : -1;
      this.selectSlot(this.selectedIndex + dir);
    });

    window.addEventListener("mousedown", (e) => {
      if (!this.player.isPlaying) return;
      if (e.target !== this.player.domElement && !this.player.isLocked) return;

      if (e.button === 0) {
        this.triggerPrimaryStart();
      } else if (e.button === 2) {
        this.triggerSecondary();
      }
    });

    window.addEventListener("mouseup", (e) => {
      if (e.button === 0) {
        this.triggerPrimaryEnd();
      }
    });

    window.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  triggerPrimaryStart() {
    if (!this.player.isPlaying) return;

    this.raycaster.far = 7.0;
    this.raycaster.setFromCamera(this.center, this.camera);
    const entityHits = this.raycaster.intersectObjects(
      this.entities.getTargetableMeshes(),
      true
    );
    this.raycaster.far = MAX_REACH;

    if (entityHits.length > 0) {
      const hitObj = entityHits[0].object;
      const target = hitObj.userData?.ownerGroup || hitObj;
      const isCrit = this.player.isCriticalHit();
      const fallDist =
        !this.player.onGround && this.player.hasMace
          ? Math.max(0, this.player.peakY - this.player.position.y)
          : 0;
      const maceBonus = Math.floor(fallDist) * 10;
      const baseDmg = this.player.getAttackDamage() + maceBonus;

      if (this.entities.hitEntity(target, baseDmg, isCrit)) {
        if (this.player.hasMace && !this.player.onGround && fallDist >= 1) {
          this.player.triggerMaceBounce(fallDist);
          this.onNotify?.(`重錘重擊！+${maceBonus} 傷害並彈起！`);
        } else if (isCrit) {
          this.onNotify?.("暴擊 (1.5x)！");
        }
        return;
      }
    }

    if (this.currentTarget?.blockId === MACE_PEDESTAL_ID) {
      this.world.setBlock(this.currentTarget.x, this.currentTarget.y, this.currentTarget.z, 0, true);
      this.player.hasMace = true;
      this.player.onInventoryChange?.();
      this.audio?.playPlace();
      this.onNotify?.("獲得傳奇武器「重錘」！高處落下攻擊敵人每格 +10 傷害並彈起！");
      return;
    }

    if (this.world.dimension === "end" && !this.currentTarget) {
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      const origin = this.camera.position.clone().addScaledVector(dir, 0.7);
      const boltDmg = Math.round(this.player.getAttackDamage() * this.entities.getDragonDamageBonus());
      this.entities.spawnPlayerBolt(origin, dir, boltDmg);
      return;
    }

    if (this.currentTarget?.blockId === DOOR_CLOSED_ID) {
      this.world.setBlock(this.currentTarget.x, this.currentTarget.y, this.currentTarget.z, DOOR_OPEN_ID, true);
      this.audio?.playPlace();
      return;
    }
    if (this.currentTarget?.blockId === DOOR_OPEN_ID) {
      this.world.setBlock(this.currentTarget.x, this.currentTarget.y, this.currentTarget.z, DOOR_CLOSED_ID, true);
      this.audio?.playPlace();
      return;
    }

    if (this.currentTarget?.blockId === IRON_ORE_ID && this.player.tools.pickaxe < 2) {
      this.onNotify?.("需要「石鎬」才能挖掘鐵礦！");
      return;
    }

    this.isMining = true;
  }

  triggerPrimaryEnd() {
    this.isMining = false;
    this.resetMining();
  }

  triggerSecondary() {
    if (!this.player.isPlaying || !this.currentTarget) return;
    if (this.currentTarget.blockId === ALTAR_ID) {
      this.onAltarInteract?.();
      return;
    }
    if (this.currentTarget.blockId === RETURN_ALTAR_ID) {
      this.onReturnAltarInteract?.();
      return;
    }
    if (this.currentTarget.blockId === CLOUD_ALTAR_ID) {
      this.onCloudAltarInteract?.();
      return;
    }
    if (this.currentTarget.blockId === NETHER_EXIT_ID) {
      this.onNetherExitInteract?.();
      return;
    }
    if (this.currentTarget.blockId === MACE_PEDESTAL_ID) {
      this.world.setBlock(this.currentTarget.x, this.currentTarget.y, this.currentTarget.z, 0, true);
      this.player.hasMace = true;
      this.player.onInventoryChange?.();
      this.audio?.playPlace();
      this.onNotify?.("獲得傳奇武器「重錘」！高處落下攻擊敵人每格 +10 傷害並彈起！");
      return;
    }
    if (this.currentTarget.blockId === CRAFTING_TABLE_ID) {
      this.onCraftingOpen?.(true);
      return;
    }
    this.placeAdjacentBlock();
  }

  completeBreakBlock(target) {
    const { x, y, z, blockId } = target;
    if (
      blockId === ALTAR_ID ||
      blockId === RETURN_ALTAR_ID ||
      blockId === CLOUD_ALTAR_ID ||
      blockId === MACE_PEDESTAL_ID ||
      blockId === BEDROCK_ID ||
      blockId === LAVA_ID ||
      blockId === NETHER_EXIT_ID
    ) return;

    if (this.world.setBlock(x, y, z, 0, true)) {
      this.spawnBreakParticles(x, y, z, blockId);
      this.audio?.playBreak();

      const isPlaceable = PLACEABLE_BLOCKS.some((b) => b.id === blockId);
      if (isPlaceable || blockId === IRON_ORE_ID) {
        this.player.addItem(blockId, 1);
        if (blockId === IRON_ORE_ID) {
          this.onNotify?.("採集到鐵礦 ×1！");
        }
      } else if (blockId === DIAMOND_ORE_ID) {
        this.player.diamondArmor = true;
        this.player.onInventoryChange?.();
        if (this.entities.warden) {
          this.entities.warden.provoked = true;
          this.onNotify?.("你挖走了鑽石獲得全套鑽石裝（80%減傷）！伏首者被激怒了！");
        } else {
          this.onNotify?.("獲得鑽石並自動裝備「全套鑽石裝」（減傷 80%）！");
        }
      } else if (blockId === 10 || blockId === 12) {
        this.player.addItem(3, 1);
      }

      if (blockId === GLOW_ID && Math.random() < 0.6) {
        this.onGlowCoreDrop?.(1);
      }
    }
    this.resetMining();
  }

  placeAdjacentBlock() {
    const { x, y, z, normal } = this.currentTarget;
    const nx = x + Math.round(normal.x);
    const ny = y + Math.round(normal.y);
    const nz = z + Math.round(normal.z);

    if (!this.world.inBounds(nx, ny, nz)) return;
    if (this.world.isSolid(nx, ny, nz)) return;
    if (this.player.intersectsBlock(nx, ny, nz)) return;

    const blockId = this.player.hotbarSlots[this.selectedIndex];
    const selectedBlock = getBlockDef(blockId);
    if (!selectedBlock) return;
    if (this.player.getCount(selectedBlock.id) <= 0) {
      this.onNotify?.(`「${selectedBlock.name}」庫存不足，請先挖掘收集！`);
      return;
    }

    if (this.world.setBlock(nx, ny, nz, selectedBlock.id, true)) {
      this.player.consumeItem(selectedBlock.id, 1);
      this.audio?.playPlace();
    }
  }

  spawnBreakParticles(bx, by, bz, blockId) {
    const block = ALL_BLOCKS.find((b) => b.id === blockId);
    const color = block ? block.color : "#ffffff";
    const mat = new THREE.MeshBasicMaterial({ color });

    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.set(
        bx + 0.5 + (Math.random() - 0.5) * 0.4,
        by + 0.5 + (Math.random() - 0.5) * 0.4,
        bz + 0.5 + (Math.random() - 0.5) * 0.4
      );
      this.scene.add(mesh);

      this.particles.push({
        mesh,
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * 4.0,
          Math.random() * 3.8 + 1.0,
          (Math.random() - 0.5) * 4.0
        ),
        life: 0.35 + Math.random() * 0.2,
        maxLife: 0.55
      });
    }
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.velocity.y -= 14 * dt;
      p.mesh.position.addScaledVector(p.velocity, dt);
      const scale = Math.max(0.05, p.life / p.maxLife);
      p.mesh.scale.setScalar(scale);
    }

    if (!this.player.isPlaying) {
      this.highlightBox.visible = false;
      this.currentTarget = null;
      this.isMining = false;
      this.resetMining();
      return;
    }

    this.raycaster.setFromCamera(this.center, this.camera);
    const hits = this.raycaster.intersectObjects(this.world.getRaycastMeshes(), false);

    if (hits.length > 0) {
      const hit = hits[0];
      const blockPos = this.world.getBlockFromHit(hit);
      if (blockPos && hit.face) {
        this.currentTarget = {
          ...blockPos,
          normal: hit.face.normal
        };
        this.highlightBox.position.set(
          blockPos.x + 0.5,
          blockPos.y + 0.5,
          blockPos.z + 0.5
        );
        this.highlightBox.visible = true;

        // 處理按住左鍵挖掘進度
        if (
          this.isMining &&
          blockPos.blockId !== ALTAR_ID &&
          blockPos.blockId !== RETURN_ALTAR_ID &&
          blockPos.blockId !== CLOUD_ALTAR_ID &&
          blockPos.blockId !== MACE_PEDESTAL_ID &&
          blockPos.blockId !== BEDROCK_ID &&
          blockPos.blockId !== LAVA_ID &&
          blockPos.blockId !== NETHER_EXIT_ID
        ) {
          const key = `${blockPos.x},${blockPos.y},${blockPos.z}`;
          if (key !== this.miningTargetKey) {
            this.miningTargetKey = key;
            this.miningProgress = 0;
          }
          const def = getBlockDef(blockPos.blockId);
          const hardness = def?.hardness ?? 1.0;
          const speed = this.player.getMiningSpeed(blockPos.blockId);
          this.miningProgress += (dt * speed) / hardness;

          if (this.miningWrap && this.miningFill) {
            this.miningWrap.classList.remove("hidden");
            this.miningFill.style.width = `${Math.min(100, this.miningProgress * 100)}%`;
          }

          if (this.miningProgress >= 1) {
            this.completeBreakBlock(this.currentTarget);
          }
        } else {
          this.resetMining();
        }
        return;
      }
    }

    this.highlightBox.visible = false;
    this.currentTarget = null;
    this.resetMining();
  }
}
