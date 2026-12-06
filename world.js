import * as THREE from "three";
import { Noise2D } from "./noise.js";

export const WORLD_WIDTH = 72;
export const WORLD_HEIGHT = 180;
export const WORLD_DEPTH = 72;

const STORAGE_KEY = "minivoxel_world_v4";

export const WATER_ID = 9;
export const ALTAR_ID = 11;
export const GLOW_ID = 6;
export const CRAFTING_TABLE_ID = 13;
export const IRON_ORE_ID = 14;
export const RETURN_ALTAR_ID = 15;
export const SKY_PLATFORM_ID = 16;
export const DIAMOND_ORE_ID = 17;
export const DOOR_CLOSED_ID = 18;
export const DOOR_OPEN_ID = 19;
export const TORCH_ID = 20;
export const CLOUD_ALTAR_ID = 21;
export const MACE_PEDESTAL_ID = 22;
export const BEDROCK_ID = 23;
export const LAVA_ID = 24;
export const NETHERRACK_ID = 25;
export const NETHER_EXIT_ID = 26;

// 預設快捷欄 9 格方塊（沙子、白雪等其他方塊可透過 C 鍵背包替換至快捷欄）
export const HOTBAR_BLOCKS = [
  { id: 1, key: "grass", name: "草地", color: "#58c96b", hardness: 0.55, tool: "any" },
  { id: 2, key: "dirt", name: "泥土", color: "#b87b4b", hardness: 0.5, tool: "any" },
  { id: 3, key: "stone", name: "石頭", color: "#8c96a6", hardness: 1.8, tool: "pickaxe" },
  { id: 4, key: "wood", name: "原木", color: "#855436", hardness: 1.3, tool: "axe" },
  { id: 5, key: "leaves", name: "樹葉", color: "#3ca35a", hardness: 0.35, tool: "axe" },
  { id: 6, key: "glow", name: "發光石", color: "#5eead4", emissive: "#14b8a6", hardness: 1.5, tool: "pickaxe" },
  { id: 13, key: "table", name: "工作檯", color: "#c08457", hardness: 1.0, tool: "axe" },
  { id: 18, key: "door_closed", name: "木門", color: "#9a6338", hardness: 0.8, tool: "axe" },
  { id: 20, key: "torch", name: "火把", color: "#fbbf24", emissive: "#f59e0b", hardness: 0.2, tool: "any" }
];

export const PLACEABLE_BLOCKS = [
  ...HOTBAR_BLOCKS,
  { id: 7, key: "sand", name: "沙子", color: "#ebd38f", hardness: 0.45, tool: "any" },
  { id: 8, key: "snow", name: "白雪", color: "#f1f5f9", hardness: 0.4, tool: "any" },
  { id: 10, key: "obsidian", name: "黑曜石", color: "#2b1d42", hardness: 3.0, tool: "pickaxe" }
];

export const ALL_BLOCKS = [
  ...PLACEABLE_BLOCKS,
  { id: 9, key: "water", name: "水", color: "#38bdf8", transparent: true, opacity: 0.65, hardness: 999 },
  { id: 11, key: "altar", name: "終界祭壇", color: "#a855f7", emissive: "#9333ea", hardness: 999 },
  { id: 12, key: "endstone", name: "終界石", color: "#e8dfb5", hardness: 1.6, tool: "pickaxe" },
  { id: 14, key: "iron_ore", name: "鐵礦", color: "#8c96a6", hardness: 2.2, tool: "pickaxe" },
  { id: 15, key: "return_altar", name: "返程祭壇", color: "#4c1d95", emissive: "#7c3aed", hardness: 999 },
  { id: 16, key: "sky_white", name: "天空白石", color: "#f8fafc", emissive: "#e2e8f0", hardness: 2.5, tool: "pickaxe" },
  { id: 17, key: "diamond_ore", name: "鑽石礦", color: "#22d3ee", emissive: "#06b6d4", hardness: 2.4, tool: "pickaxe" },
  { id: 19, key: "door_open", name: "木門(開)", color: "#7c4a24", transparent: true, opacity: 0.38, hardness: 0.8, tool: "axe" },
  { id: 21, key: "cloud_altar", name: "雲端祭壇", color: "#38bdf8", emissive: "#0284c7", hardness: 999 },
  { id: 22, key: "mace_pedestal", name: "重錘台座", color: "#f59e0b", emissive: "#d97706", hardness: 999 },
  { id: 23, key: "bedrock", name: "基岩", color: "#1e293b", hardness: 999 },
  { id: 24, key: "lava", name: "岩漿", color: "#f97316", emissive: "#ea580c", hardness: 999 },
  { id: 25, key: "netherrack", name: "地獄石", color: "#7f1d1d", hardness: 0.8, tool: "pickaxe" },
  { id: 26, key: "nether_exit", name: "歸途祭壇", color: "#fde047", emissive: "#eab308", hardness: 999 }
];

export function getBlockDef(id) {
  return ALL_BLOCKS.find((b) => b.id === id);
}

/**
 * 產生 9×9 像素風格方塊貼圖（NearestFilter 保持銳利像素感）。
 */
function create9x9BlockTexture(block) {
  const size = 9;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  const base = new THREE.Color(block.color);
  const r0 = Math.round(base.r * 255);
  const g0 = Math.round(base.g * 255);
  const b0 = Math.round(base.b * 255);

  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const paint = (x, y, dr, dg, db) => {
    ctx.fillStyle = `rgb(${clamp(r0 + dr)}, ${clamp(g0 + dg)}, ${clamp(b0 + db)})`;
    ctx.fillRect(x, y, 1, 1);
  };
  const paintAbs = (x, y, r, g, b) => {
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(x, y, 1, 1);
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hash = Math.sin((x + 1) * 19.3 + (y + 1) * 47.7 + block.id * 11.1) * 43758.5453;
      const frac = hash - Math.floor(hash);
      let delta = (frac - 0.5) * 26;

      if (block.key === "iron_ore") {
        // 鐵礦：石頭底色＋橘銅色/亮銀色金屬斑點
        if ((x === 2 && y === 2) || (x === 3 && y === 2) || (x === 5 && y === 4) || (x === 6 && y === 5) || (x === 2 && y === 6) || (x === 4 && y === 7)) {
          paintAbs(x, y, 216, 174, 138);
          continue;
        }
        if ((x === 6 && y === 2) || (x === 3 && y === 5)) {
          paintAbs(x, y, 240, 215, 190);
          continue;
        }
      } else if (block.key === "wood") {
        delta = (x % 3 === 0 ? -24 : 10) + (frac - 0.5) * 14;
      } else if (block.key === "stone" || block.key === "endstone") {
        if ((x + y * 2) % 7 === 0) delta -= 22;
      } else if (block.key === "leaves") {
        if ((x + y) % 2 === 0 && frac > 0.65) delta -= 32;
      } else if (block.key === "glow" || block.key === "altar" || block.key === "return_altar" || block.key === "diamond_ore" || block.key === "cloud_altar" || block.key === "mace_pedestal") {
        const isBorder = x === 0 || y === 0 || x === size - 1 || y === size - 1;
        delta = isBorder ? -34 : (x >= 3 && x <= 5 && y >= 3 && y <= 5 ? 48 : 8);
      } else if (block.key === "door_closed" || block.key === "door_open") {
        const isHandle = x === 7 && y === 4;
        if (isHandle) {
          paintAbs(x, y, 250, 204, 21);
          continue;
        }
        delta = (x === 0 || x === 8 || y === 0 || y === 8 || y === 4) ? -32 : 12;
      } else if (block.key === "torch") {
        if (y <= 2 && x >= 3 && x <= 5) {
          paintAbs(x, y, 254, 240, 138);
          continue;
        }
        delta = -30;
      } else if (block.key === "table") {
        const isBorder = x === 0 || y === 0 || x === size - 1 || y === size - 1;
        const isGrid = x === 3 || x === 5 || y === 3 || y === 5;
        if (isBorder) delta = -42;
        else if (isGrid && x >= 1 && x <= 7 && y >= 1 && y <= 7) delta = -26;
        else delta = 14 + (frac - 0.5) * 10;
      } else if (block.key === "obsidian") {
        if (frac > 0.85) {
          paint(x, y, 55, 15, 85);
          continue;
        }
      }

      if (x === 0 || y === 0 || x === size - 1 || y === size - 1) {
        delta -= 10;
      }

      paint(x, y, delta, delta, delta);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * 管理體素網格資料、9x9 像素材質、多生態域地形、鐵礦生成與終界祭壇。
 */
export class VoxelWorld {
  constructor(scene) {
    this.scene = scene;
    this.data = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT * WORLD_DEPTH);
    this.overworldBackup = null;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.dimension = "overworld";
    this.altarPos = null;
    this.endAltarPos = null;

    this.geometry = new THREE.BoxGeometry(1, 1, 1);
    this.materials = new Map();
    this.meshes = new Map();
    this.instanceCoords = new Map();

    // 終界祭壇紫色指引光柱
    const beamGeo = new THREE.CylinderGeometry(0.28, 0.28, 42, 8, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.altarBeacon = new THREE.Mesh(beamGeo, beamMat);
    this.altarBeacon.visible = false;
    this.scene.add(this.altarBeacon);

    // 龍蛋定位伏首者傳送要塞的青色光柱
    const fortressBeamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.fortressBeacon = new THREE.Mesh(beamGeo, fortressBeamMat);
    this.fortressBeacon.visible = false;
    this.scene.add(this.fortressBeacon);

    for (const block of ALL_BLOCKS) {
      const tex = block.key === "water" ? null : create9x9BlockTexture(block);
      const mat = new THREE.MeshLambertMaterial({
        color: tex ? 0xffffff : block.color,
        map: tex,
        emissive: block.emissive ? new THREE.Color(block.emissive) : new THREE.Color(0x000000),
        emissiveIntensity: block.emissive ? 0.5 : 0,
        transparent: Boolean(block.transparent),
        opacity: block.opacity ?? 1
      });
      this.materials.set(block.id, mat);
    }
  }

  index(x, y, z) {
    return x + z * WORLD_WIDTH + y * WORLD_WIDTH * WORLD_DEPTH;
  }

  inBounds(x, y, z) {
    return (
      x >= 0 &&
      x < WORLD_WIDTH &&
      y >= 0 &&
      y < WORLD_HEIGHT &&
      z >= 0 &&
      z < WORLD_DEPTH
    );
  }

  getBlock(x, y, z) {
    if (!this.inBounds(x, y, z)) return 0;
    return this.data[this.index(x, y, z)];
  }

  isSolid(x, y, z) {
    const id = this.getBlock(x, y, z);
    return (
      id !== 0 &&
      id !== WATER_ID &&
      id !== LAVA_ID &&
      id !== DOOR_OPEN_ID &&
      id !== TORCH_ID
    );
  }

  isWater(x, y, z) {
    return this.getBlock(x, y, z) === WATER_ID;
  }

  setBlock(x, y, z, id, rebuild = true) {
    if (!this.inBounds(x, y, z)) return false;
    this.data[this.index(x, y, z)] = id;
    if (rebuild) {
      this.rebuildMeshes();
    }
    return true;
  }

  generate(seed = Math.floor(Math.random() * 100000)) {
    this.dimension = "overworld";
    this.overworldBackup = null;
    this.data.fill(0);
    const heightNoise = new Noise2D(seed);
    const biomeNoise = new Noise2D(seed + 4219);
    const waterLevel = 6;

    for (let x = 0; x < WORLD_WIDTH; x++) {
      for (let z = 0; z < WORLD_DEPTH; z++) {
        const n = heightNoise.fbm(x * 0.052, z * 0.052, 3);
        const temp = biomeNoise.fbm(x * 0.035, z * 0.035, 2);

        let height = Math.floor(5 + n * 14);
        if (temp < 0.35 && n > 0.52) {
          height = Math.min(22, height + Math.floor((n - 0.52) * 18));
        }
        height = Math.max(3, Math.min(22, height));

        const isDesert = temp > 0.58 && height < 14;
        const isSnowPeak = height >= 14 || (temp < 0.32 && height >= 11);

        for (let y = 0; y <= height; y++) {
          let id = 3;
          if (y === 0) {
            id = BEDROCK_ID; // 最底部不可破壞的基岩
          } else if (y === 1 && heightNoise.hash(x * 4.3, z * 6.1) > 0.72) {
            id = 10; // 基岩上一層隨機生成黑曜石
          } else if (isSnowPeak) {
            id = y === height ? 8 : 3;
          } else if (isDesert) {
            id = y >= height - 2 ? 7 : 3;
          } else {
            if (y === height) {
              id = height <= waterLevel ? 7 : 1;
            } else if (y >= height - 2) {
              id = 2;
            }
          }

          // 鐵礦只生成在山上（height >= 12 且非最頂層雪）與地底（y <= 6 石頭層）
          if (id === 3) {
            const oreHash = heightNoise.hash(x * 3.1 + y * 7.3, z * 5.7 + y * 2.9);
            if ((y <= 6 && oreHash > 0.9) || (height >= 12 && y >= 10 && oreHash > 0.87)) {
              id = IRON_ORE_ID;
            }
          }

          this.setBlock(x, y, z, id, false);
        }

        if (height < waterLevel) {
          for (let y = height + 1; y <= waterLevel; y++) {
            this.setBlock(x, y, z, WATER_ID, false);
          }
        }

        if (
          x > 3 &&
          x < WORLD_WIDTH - 4 &&
          z > 3 &&
          z < WORLD_DEPTH - 4 &&
          height > waterLevel
        ) {
          const r = heightNoise.hash(x * 1.7, z * 2.3);
          if (!isDesert && !isSnowPeak && r > 0.976) {
            this.placeTree(x, height + 1, z);
          } else if (isDesert && r > 0.982) {
            this.placeCactus(x, height + 1, z);
          } else if (r < 0.012) {
            this.setBlock(x, height, z, GLOW_ID, false);
          }
        }
      }
    }

    this.placeEndAltar();
    this.placeSkyPlatform();
    this.placeUndergroundCloudAltar(seed);
    this.rebuildMeshes();
  }

  placeUndergroundCloudAltar(seed) {
    const ax = 8 + (seed % 28);
    const az = 8 + (Math.floor(seed / 7) % 28);
    const ay = 3;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dy = 0; dy <= 2; dy++) {
          this.setBlock(ax + dx, ay + dy, az + dz, 0, false);
        }
        this.setBlock(ax + dx, ay - 1, az + dz, 10, false);
      }
    }
    this.setBlock(ax, ay, az, CLOUD_ALTAR_ID, false);
    this.setBlock(ax + 1, ay, az, MACE_PEDESTAL_ID, false);
    this.cloudAltarPos = { x: ax, y: ay, z: az };
    this.fortressBeacon.visible = false;
  }

  showFortressBeacon() {
    if (!this.cloudAltarPos || this.dimension !== "overworld") return;
    this.fortressBeacon.position.set(
      this.cloudAltarPos.x + 0.5,
      this.cloudAltarPos.y + 21,
      this.cloudAltarPos.z + 0.5
    );
    this.fortressBeacon.visible = true;
  }

  hasTorchNear(x, z, halfSize = 8) {
    const xi = Math.floor(x);
    const zi = Math.floor(z);
    const minX = Math.max(0, xi - halfSize);
    const maxX = Math.min(WORLD_WIDTH - 1, xi + halfSize);
    const minZ = Math.max(0, zi - halfSize);
    const maxZ = Math.min(WORLD_DEPTH - 1, zi + halfSize);

    for (let y = 0; y < 35; y++) {
      for (let cz = minZ; cz <= maxZ; cz++) {
        for (let cx = minX; cx <= maxX; cx++) {
          if (this.getBlock(cx, y, cz) === TORCH_ID) {
            return true;
          }
        }
      }
    }
    return false;
  }

  placeSkyPlatform() {
    const cx = Math.floor(WORLD_WIDTH / 2);
    const cz = Math.floor(WORLD_DEPTH / 2);
    // 在高處 y = 99 建立 20×20 白色平台（站立高度為 y = 100）
    for (let x = cx - 10; x < cx + 10; x++) {
      for (let z = cz - 10; z < cz + 10; z++) {
        this.setBlock(x, 99, z, SKY_PLATFORM_ID, false);
      }
    }
    // 平台上方生成 1 個鑽石礦，挖掉可獲得全套鑽石裝
    this.setBlock(cx, 100, cz - 8, DIAMOND_ORE_ID, false);
  }

  placeTree(x, baseY, z) {
    const trunkHeight = 4;
    for (let dy = 0; dy < trunkHeight; dy++) {
      this.setBlock(x, baseY + dy, z, 4, false);
    }

    const crownY = baseY + trunkHeight - 1;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dy = 0; dy <= 2; dy++) {
          if (dy === 2 && Math.abs(dx) + Math.abs(dz) > 1) continue;
          if (dx === 0 && dz === 0 && dy === 0) continue;
          this.setBlock(x + dx, crownY + dy, z + dz, 5, false);
        }
      }
    }
  }

  placeCactus(x, baseY, z) {
    for (let dy = 0; dy < 3; dy++) {
      this.setBlock(x, baseY + dy, z, 5, false);
    }
  }

  placeEndAltar() {
    const ax = WORLD_WIDTH - 10;
    const az = WORLD_DEPTH - 10;
    const baseY = Math.max(8, this.getSurfaceHeight(ax, az));

    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let y = baseY - 2; y < baseY; y++) {
          this.setBlock(ax + dx, y, az + dz, 10, false);
        }
        for (let y = baseY; y <= baseY + 6; y++) {
          this.setBlock(ax + dx, y, az + dz, 0, false);
        }
        this.setBlock(ax + dx, baseY, az + dz, 10, false);
      }
    }

    const corners = [
      [-2, -2],
      [2, -2],
      [-2, 2],
      [2, 2]
    ];
    for (const [cx, cz] of corners) {
      this.setBlock(ax + cx, baseY + 1, az + cz, 10, false);
      this.setBlock(ax + cx, baseY + 2, az + cz, 10, false);
      this.setBlock(ax + cx, baseY + 3, az + cz, GLOW_ID, false);
    }

    this.setBlock(ax, baseY + 1, az, ALTAR_ID, false);
    this.altarPos = { x: ax, y: baseY + 1, z: az };

    this.altarBeacon.position.set(ax + 0.5, baseY + 22, az + 0.5);
    this.altarBeacon.visible = true;
  }

  generateNetherDimension() {
    if (!this.overworldBackup) {
      this.overworldBackup = new Uint8Array(this.data);
    }
    this.dimension = "nether";
    this.data.fill(0);
    this.altarBeacon.visible = false;
    this.fortressBeacon.visible = false;

    const cx = Math.floor(WORLD_WIDTH / 2);
    const cz = Math.floor(WORLD_DEPTH / 2);

    for (let x = 0; x < WORLD_WIDTH; x++) {
      for (let z = 0; z < WORLD_DEPTH; z++) {
        this.setBlock(x, 0, z, BEDROCK_ID, false);
        const inPlatform = x >= cx - 11 && x <= cx + 11 && z >= cz - 11 && z <= cz + 11;
        if (inPlatform) {
          for (let y = 1; y <= 10; y++) {
            this.setBlock(x, y, z, y === 10 ? NETHERRACK_ID : 10, false);
          }
        } else {
          for (let y = 1; y <= 8; y++) {
            this.setBlock(x, y, z, y >= 7 ? LAVA_ID : NETHERRACK_ID, false);
          }
        }
      }
    }

    // 地獄平台邊緣設歸途祭壇返回主世界
    this.setBlock(cx, 11, cz - 9, NETHER_EXIT_ID, false);
    this.rebuildMeshes();
  }

  checkNetherPortalAt(px, py, pz) {
    if (this.dimension !== "overworld") return false;
    const tx = Math.floor(px);
    const ty = Math.floor(py + 0.1);
    const tz = Math.floor(pz);
    if (this.getBlock(tx, ty, tz) !== TORCH_ID) return false;

    // 檢查火把下方是否為 3×3 黑曜石平台
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (this.getBlock(tx + dx, ty - 1, tz + dz) !== 10) {
          return false;
        }
      }
    }
    return true;
  }

  generateEndDimension() {
    // 備份主世界資料以便擊敗終界龍後返回
    if (!this.overworldBackup) {
      this.overworldBackup = new Uint8Array(this.data);
    }
    this.dimension = "end";
    this.data.fill(0);
    this.altarPos = null;
    this.altarBeacon.visible = false;

    const cx = WORLD_WIDTH / 2;
    const cz = WORLD_DEPTH / 2;
    const radius = 15;

    for (let x = 0; x < WORLD_WIDTH; x++) {
      for (let z = 0; z < WORLD_DEPTH; z++) {
        const dist = Math.hypot(x - cx, z - cz);
        if (dist <= radius) {
          const thickness = dist < 10 ? 3 : 2;
          for (let y = 10 - thickness; y <= 10; y++) {
            this.setBlock(x, y, z, 12, false);
          }
        }
      }
    }

    // 終界中央的「終界祭壇」（終界龍停留點，擊敗後可傳送回主世界）
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        this.setBlock(cx + dx, 11, cz + dz, 10, false);
      }
    }
    this.setBlock(cx, 11, cz, RETURN_ALTAR_ID, false);
    this.endAltarPos = { x: cx, y: 11, z: cz };

    const pillars = [
      [cx - 8, cz - 8],
      [cx + 8, cz + 8]
    ];
    for (const [px, pz] of pillars) {
      for (let y = 11; y <= 16; y++) {
        this.setBlock(px, y, pz, 10, false);
      }
    }

    this.rebuildMeshes();
  }

  activateEndReturnBeacon() {
    if (!this.endAltarPos) return;
    this.altarBeacon.position.set(
      this.endAltarPos.x + 0.5,
      this.endAltarPos.y + 22,
      this.endAltarPos.z + 0.5
    );
    this.altarBeacon.visible = true;
  }

  returnToOverworld() {
    if (!this.overworldBackup) return false;
    this.data.set(this.overworldBackup);
    this.overworldBackup = null;
    this.dimension = "overworld";
    this.endAltarPos = null;
    if (this.altarPos) {
      this.altarBeacon.position.set(this.altarPos.x + 0.5, this.altarPos.y + 21, this.altarPos.z + 0.5);
      this.altarBeacon.visible = true;
    }
    this.rebuildMeshes();
    return true;
  }

  rebuildMeshes() {
    for (const mesh of this.meshes.values()) {
      this.group.remove(mesh);
      mesh.dispose();
    }
    this.meshes.clear();
    this.instanceCoords.clear();

    const buckets = new Map();
    for (const block of ALL_BLOCKS) {
      buckets.set(block.id, []);
    }

    const strideZ = WORLD_WIDTH;
    const strideY = WORLD_WIDTH * WORLD_DEPTH;
    const data = this.data;

    for (let y = 0; y < WORLD_HEIGHT; y++) {
      const yOffset = y * strideY;
      for (let z = 0; z < WORLD_DEPTH; z++) {
        const zOffset = yOffset + z * strideZ;
        for (let x = 0; x < WORLD_WIDTH; x++) {
          const idx = zOffset + x;
          const id = data[idx];
          if (id === 0) continue;

          const exposed =
            x === 0 ||
            x === WORLD_WIDTH - 1 ||
            y === 0 ||
            y === WORLD_HEIGHT - 1 ||
            z === 0 ||
            z === WORLD_DEPTH - 1 ||
            data[idx + 1] === 0 ||
            data[idx - 1] === 0 ||
            data[idx + strideZ] === 0 ||
            data[idx - strideZ] === 0 ||
            data[idx + strideY] === 0 ||
            data[idx - strideY] === 0 ||
            (id !== WATER_ID &&
              (data[idx + 1] === WATER_ID ||
                data[idx - 1] === WATER_ID ||
                data[idx + strideZ] === WATER_ID ||
                data[idx - strideZ] === WATER_ID ||
                data[idx + strideY] === WATER_ID ||
                data[idx - strideY] === WATER_ID));

          if (exposed) {
            buckets.get(id)?.push({ x, y, z });
          }
        }
      }
    }

    const dummy = new THREE.Object3D();

    for (const block of ALL_BLOCKS) {
      const coords = buckets.get(block.id);
      if (!coords || coords.length === 0) continue;

      const mesh = new THREE.InstancedMesh(
        this.geometry,
        this.materials.get(block.id),
        coords.length
      );
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.userData.blockId = block.id;

      for (let i = 0; i < coords.length; i++) {
        const pos = coords[i];
        dummy.position.set(pos.x + 0.5, pos.y + 0.5, pos.z + 0.5);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }

      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();

      this.group.add(mesh);
      this.meshes.set(block.id, mesh);
      this.instanceCoords.set(block.id, coords);
    }
  }

  getRaycastMeshes() {
    return Array.from(this.meshes.values());
  }

  getBlockFromHit(hit) {
    const blockId = hit.object?.userData?.blockId;
    if (!blockId || hit.instanceId === undefined) return null;
    const coords = this.instanceCoords.get(blockId);
    const pos = coords?.[hit.instanceId];
    if (!pos) return null;
    return { ...pos, blockId };
  }

  getSurfaceHeight(x, z) {
    const xi = Math.max(0, Math.min(WORLD_WIDTH - 1, Math.floor(x)));
    const zi = Math.max(0, Math.min(WORLD_DEPTH - 1, Math.floor(z)));
    // 主世界從 y = 40 往下掃描，避免出生點或怪物生成到高空 y = 100 的白色平台上
    const maxScanY = this.dimension === "overworld" ? 40 : 40;
    for (let y = maxScanY; y >= 0; y--) {
      if (this.isSolid(xi, y, zi)) {
        return y + 1;
      }
    }
    return 10;
  }

  saveToStorage() {
    if (this.dimension !== "overworld") return false;
    try {
      let binary = "";
      for (let i = 0; i < this.data.length; i++) {
        binary += String.fromCharCode(this.data[i]);
      }
      localStorage.setItem(STORAGE_KEY, btoa(binary));
      return true;
    } catch {
      return false;
    }
  }

  loadFromStorage() {
    try {
      const encoded = localStorage.getItem(STORAGE_KEY);
      if (!encoded) return false;
      const binary = atob(encoded);
      if (binary.length !== this.data.length) return false;
      for (let i = 0; i < this.data.length; i++) {
        this.data[i] = binary.charCodeAt(i);
      }
      this.rebuildMeshes();
      return true;
    } catch {
      return false;
    }
  }
}
