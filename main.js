import * as THREE from "three";
import {
  VoxelWorld,
  WORLD_WIDTH,
  WORLD_DEPTH,
  CRAFTING_TABLE_ID,
  IRON_ORE_ID,
  DOOR_CLOSED_ID,
  TORCH_ID,
  PLACEABLE_BLOCKS,
  getBlockDef
} from "./world.js";
import { PlayerController } from "./player.js";
import { BlockInteraction } from "./interaction.js";
import { EntityManager } from "./entities.js";
import { SoundEffects } from "./audio.js";

const container = document.getElementById("canvas-container");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlaySubtitle = document.getElementById("overlay-subtitle");
const playBtn = document.getElementById("play-btn");
const resetBtn = document.getElementById("reset-btn");
const crosshair = document.getElementById("crosshair");
const hudTopLeft = document.getElementById("hud-top-left");
const hudTopRight = document.getElementById("hud-top-right");
const hotbar = document.getElementById("hotbar");
const modeBadge = document.getElementById("mode-badge");
const coordsDisplay = document.getElementById("coords-display");
const hpBarFill = document.getElementById("hp-bar-fill");
const hpText = document.getElementById("hp-text");
const questText = document.getElementById("quest-text");
const bossHud = document.getElementById("boss-hud");
const bossBarFill = document.getElementById("boss-bar-fill");
const damageFlash = document.getElementById("damage-flash");
const toastEl = document.getElementById("toast");
const toolsDisplay = document.getElementById("tools-display");
const foodDisplay = document.getElementById("food-display");
const buffDisplay = document.getElementById("buff-display");
const speedrunTimerEl = document.getElementById("speedrun-timer");
const modeRadios = document.querySelectorAll('input[name="gamemode"]');
const craftingModal = document.getElementById("crafting-modal");
const craftingTitle = document.getElementById("crafting-title");
const craftingSubtitle = document.getElementById("crafting-subtitle");
const backpackGrid = document.getElementById("backpack-grid");
const recipeTabs = document.getElementById("recipe-tabs");
const recipeList = document.getElementById("recipe-list");
const closeCraftingBtn = document.getElementById("close-crafting-btn");

let toastTimer = null;
function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.add("hidden");
  }, 2400);
}

// 1. 建立場景與高效能渲染器
const scene = new THREE.Scene();
const overworldSky = new THREE.Color(0xcfe6f8);
const netherSky = new THREE.Color(0x2a0808);
const endSky = new THREE.Color(0x160d29);
scene.background = overworldSky.clone();
scene.fog = new THREE.FogExp2(0xcfe6f8, 0.011);

const camera = new THREE.PerspectiveCamera(
  72,
  window.innerWidth / window.innerHeight,
  0.1,
  180
);

const renderer = new THREE.WebGLRenderer({
  antialias: false,
  powerPreference: "high-performance"
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
renderer.shadowMap.enabled = false;
container.appendChild(renderer.domElement);

// 2. 簡約高效能光影
const hemiLight = new THREE.HemisphereLight(0xffffff, 0x7c93aa, 0.9);
hemiLight.position.set(0, 40, 0);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.1);
sunLight.position.set(WORLD_WIDTH * 0.85, 42, WORLD_DEPTH * 0.65);
scene.add(sunLight);

// 3. 初始化世界、音效、玩家、怪物與互動系統
const audio = new SoundEffects();
const world = new VoxelWorld(scene);
world.generate();

const player = new PlayerController(camera, world, renderer.domElement, audio);
const entities = new EntityManager(scene, world, player, audio);
const interaction = new BlockInteraction(scene, camera, world, player, entities, audio);

entities.resetOverworldEntities();

let enderCores = 0;
let dragonDefeated = false;
let dragonDefeatedOnce = false;
let wardenDefeatedOnce = false;
let gameMode = "normal"; // "normal" | "hardcore" | "speedrun" | "double_speedrun"
let speedrunStartTime = 0;
let speedrunFinished = false;
const REQUIRED_CORES = 3;

function isSpeedrunActive() {
  return gameMode === "speedrun" || gameMode === "double_speedrun";
}

function formatSpeedrunTime(ms) {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = (totalSec % 60).toFixed(1).padStart(4, "0");
  return `${String(mins).padStart(2, "0")}:${secs}`;
}

function updateQuestUI() {
  if (dragonDefeated && world.dimension === "end") {
    questText.textContent = "終界龍已擊敗！右鍵中央紫光「返程祭壇」回主世界";
    return;
  }
  if (dragonDefeated) {
    questText.textContent = "終界龍已擊敗！恭喜通關（按 R 可開新世界）";
    return;
  }
  if (world.dimension === "end") {
    questText.textContent = "擊敗終界龍！（每15秒會於祭壇停留3秒，左鍵可發射光彈）";
    return;
  }
  if (world.dimension === "nether") {
    questText.textContent = `地獄維度：擊敗粉色怪物 (${entities.netherKills}/5) · 右鍵黃色歸途祭壇回主世界`;
    return;
  }
  const coreOk = enderCores >= REQUIRED_CORES;
  const netherOk = entities.netherKills >= 5;
  if (!coreOk || !netherOk) {
    questText.textContent = `終界核心 (${enderCores}/3) · 地獄粉怪 (${entities.netherKills}/5)（任意處3×3黑曜石+火把踩3秒進地獄）`;
  } else {
    questText.textContent = "條件已集齊！前往紫色光柱「終界祭壇」右鍵啟動（踩螢光石5秒可傳送）";
  }
}

function addEnderCore(amount = 1) {
  if (world.dimension !== "overworld") return;
  enderCores = Math.min(REQUIRED_CORES, enderCores + amount);
  updateQuestUI();
  if (enderCores >= REQUIRED_CORES) {
    showToast("已集齊 3 顆終界核心！快前往紫色光柱的終界祭壇！");
  } else {
    showToast(`獲得終界核心 (${enderCores}/${REQUIRED_CORES})`);
  }
}

function enterNetherDimension() {
  world.generateNetherDimension();
  scene.background.copy(netherSky);
  scene.fog.color.copy(netherSky);
  scene.fog.density = 0.015;
  hemiLight.intensity = 0.7;
  entities.clearAll();
  entities.netherSpawnTimer = 1.5;
  player.spawnAtCenter();
  updateQuestUI();
  showToast("已傳送至地獄維度！打倒 5 隻粉色怪物即可解鎖終界祭壇！");
}

function returnFromNetherToOverworld() {
  if (world.returnToOverworld()) {
    scene.background.copy(overworldSky);
    scene.fog.color.copy(overworldSky);
    scene.fog.density = 0.011;
    hemiLight.intensity = 0.9;
    player.spawnAtCenter();
    entities.resumeOverworldEntities();
    updateQuestUI();
    showToast("已從地獄返回主世界！");
  }
}

function enterEndDimension() {
  dragonDefeated = false;
  world.generateEndDimension();
  scene.background.copy(endSky);
  scene.fog.color.copy(endSky);
  scene.fog.density = 0.015;
  hemiLight.intensity = 0.75;

  player.spawnAtCenter();
  player.resetHp();
  entities.spawnEndBossArena(isSpeedrunActive());
  const dmgPct = Math.round((1 + Math.min(1, entities.dragonKillCount * 0.1)) * 100);
  const bonusPct = Math.round(entities.getDragonDamageBonus() * 100);
  document.querySelector(".boss-name").textContent =
    `終界龍 · 第 ${entities.dragonKillCount + 1} 次挑戰（傷害 ${dmgPct}% · 我方對龍輸出 ${bonusPct}%）`;
  bossHud.classList.remove("hidden");
  updateQuestUI();
  showToast("已傳送至終界！左鍵發射能量彈擊敗終界龍！");
}

function returnFromEndToOverworld() {
  if (world.returnToOverworld()) {
    enderCores = 0;
    dragonDefeated = false;
    scene.background.copy(overworldSky);
    scene.fog.color.copy(overworldSky);
    scene.fog.density = 0.013;
    hemiLight.intensity = 0.9;
    bossHud.classList.add("hidden");
    player.spawnAtCenter();
    entities.resumeOverworldEntities();
    updateQuestUI();
    showToast("已透過終界祭壇返回主世界！收集 3 顆核心可再次挑戰更強的終界龍！");
  }
}

function resetToOverworld() {
  enderCores = 0;
  dragonDefeated = false;
  dragonDefeatedOnce = false;
  wardenDefeatedOnce = false;
  speedrunFinished = false;
  speedrunStartTime = performance.now();
  entities.dragonKillCount = 0;
  entities.wardenKillCount = 0;
  entities.netherKills = 0;
  scene.background.copy(overworldSky);
  scene.fog.color.copy(overworldSky);
  scene.fog.density = 0.011;
  hemiLight.intensity = 0.9;

  bossHud.classList.add("hidden");
  world.generate();
  player.spawnAtCenter();
  player.resetHp();
  player.resetInventoryAndTools();
  entities.resetOverworldEntities();
  updateQuestUI();
  overlayTitle.textContent = "MiniVoxel";
  overlaySubtitle.textContent = "簡約極簡風 3D 生存冒險 · 終界龍主線";
  playBtn.textContent = "點擊進入世界";
  playBtn.classList.remove("hidden");
  for (const r of modeRadios) r.disabled = false;
}

const RECIPE_CATEGORIES = ["全部", "實用物品", "鎬子類", "斧頭類", "劍類", "護甲類"];
let activeRecipeCategory = "全部";

// 合成系統配方
const RECIPES = [
  {
    id: "table",
    category: "實用物品",
    name: "工作檯",
    desc: "放置後右鍵使用可解鎖所有工具製作",
    requiresTable: false,
    costs: [{ id: 4, count: 2 }],
    craft: () => player.addItem(CRAFTING_TABLE_ID, 1)
  },
  {
    id: "door",
    category: "實用物品",
    name: "木門",
    desc: "放置後左鍵可開/關",
    requiresTable: false,
    costs: [{ id: 4, count: 4 }],
    craft: () => player.addItem(DOOR_CLOSED_ID, 1)
  },
  {
    id: "torch",
    category: "實用物品",
    name: "火把 ×4",
    desc: "16宮格內不生成怪物",
    requiresTable: false,
    costs: [{ id: 4, count: 1 }, { id: 3, count: 1 }],
    craft: () => player.addItem(TORCH_ID, 4)
  },
  {
    id: "wood_pickaxe",
    category: "鎬子類",
    name: "木鎬",
    desc: "挖掘石頭 / 發光石速度 2.1x",
    requiresTable: true,
    costs: [{ id: 4, count: 3 }],
    canUpgrade: () => player.tools.pickaxe < 1,
    craft: () => { player.tools.pickaxe = Math.max(player.tools.pickaxe, 1); }
  },
  {
    id: "stone_pickaxe",
    category: "鎬子類",
    name: "石鎬",
    desc: "可挖掘鐵礦，挖掘速度 3.6x",
    requiresTable: true,
    costs: [{ id: 4, count: 2 }, { id: 3, count: 3 }],
    canUpgrade: () => player.tools.pickaxe < 2,
    craft: () => { player.tools.pickaxe = 2; }
  },
  {
    id: "iron_pickaxe",
    category: "鎬子類",
    name: "鐵鎬",
    desc: "挖掘石頭 / 鐵礦 / 黑曜石速度 5.2x",
    requiresTable: true,
    costs: [{ id: 4, count: 2 }, { id: IRON_ORE_ID, count: 3 }],
    canUpgrade: () => player.tools.pickaxe < 3,
    craft: () => { player.tools.pickaxe = 3; }
  },
  {
    id: "wood_axe",
    category: "斧頭類",
    name: "木斧",
    desc: "砍伐原木 / 樹葉速度 2.1x",
    requiresTable: true,
    costs: [{ id: 4, count: 3 }],
    canUpgrade: () => player.tools.axe < 1,
    craft: () => { player.tools.axe = Math.max(player.tools.axe, 1); }
  },
  {
    id: "stone_axe",
    category: "斧頭類",
    name: "石斧",
    desc: "砍伐原木 / 樹葉速度 3.6x",
    requiresTable: true,
    costs: [{ id: 4, count: 2 }, { id: 3, count: 3 }],
    canUpgrade: () => player.tools.axe < 2,
    craft: () => { player.tools.axe = 2; }
  },
  {
    id: "iron_axe",
    category: "斧頭類",
    name: "鐵斧",
    desc: "砍伐原木 / 樹葉速度 5.2x",
    requiresTable: true,
    costs: [{ id: 4, count: 2 }, { id: IRON_ORE_ID, count: 3 }],
    canUpgrade: () => player.tools.axe < 3,
    craft: () => { player.tools.axe = 3; }
  },
  {
    id: "wood_sword",
    category: "劍類",
    name: "木劍",
    desc: "攻擊力提升至 8",
    requiresTable: true,
    costs: [{ id: 4, count: 2 }],
    canUpgrade: () => player.tools.sword < 1,
    craft: () => { player.tools.sword = Math.max(player.tools.sword, 1); }
  },
  {
    id: "stone_sword",
    category: "劍類",
    name: "石劍",
    desc: "攻擊力提升至 13",
    requiresTable: true,
    costs: [{ id: 4, count: 1 }, { id: 3, count: 2 }],
    canUpgrade: () => player.tools.sword < 2,
    craft: () => { player.tools.sword = 2; }
  },
  {
    id: "iron_sword",
    category: "劍類",
    name: "鐵劍",
    desc: "攻擊力提升至 18",
    requiresTable: true,
    costs: [{ id: 4, count: 1 }, { id: IRON_ORE_ID, count: 2 }],
    canUpgrade: () => player.tools.sword < 3,
    craft: () => { player.tools.sword = 3; }
  },
  {
    id: "iron_helmet",
    category: "護甲類",
    name: "鐵頭盔",
    desc: "裝備減傷 +12.5%",
    requiresTable: true,
    costs: [{ id: IRON_ORE_ID, count: 3 }],
    canUpgrade: () => !player.armor.helmet,
    craft: () => { player.armor.helmet = true; }
  },
  {
    id: "iron_chest",
    category: "護甲類",
    name: "鐵胸甲",
    desc: "裝備減傷 +12.5%",
    requiresTable: true,
    costs: [{ id: IRON_ORE_ID, count: 5 }],
    canUpgrade: () => !player.armor.chest,
    craft: () => { player.armor.chest = true; }
  },
  {
    id: "iron_legs",
    category: "護甲類",
    name: "鐵護腿",
    desc: "裝備減傷 +12.5%",
    requiresTable: true,
    costs: [{ id: IRON_ORE_ID, count: 4 }],
    canUpgrade: () => !player.armor.legs,
    craft: () => { player.armor.legs = true; }
  },
  {
    id: "iron_boots",
    category: "護甲類",
    name: "鐵戰靴",
    desc: "裝備減傷 +12.5%",
    requiresTable: true,
    costs: [{ id: IRON_ORE_ID, count: 2 }],
    canUpgrade: () => !player.armor.boots,
    craft: () => { player.armor.boots = true; }
  }
];

function updateToolsUI() {
  const tierName = (t, label) =>
    t === 3 ? `鐵${label}` : t === 2 ? `石${label}` : t === 1 ? `木${label}` : null;
  const owned = [
    tierName(player.tools.pickaxe, "鎬"),
    tierName(player.tools.axe, "斧"),
    tierName(player.tools.sword, "劍"),
    player.hasMace ? "重錘" : null
  ].filter(Boolean);
  const ironCount = player.getCount(IRON_ORE_ID);
  const armorPct = Math.round(player.getArmorReduction() * 100);
  const toolStr = owned.length > 0 ? owned.join("·") : "空手";
  const armorTag = player.diamondArmor ? `鑽石全套(${armorPct}%)` : `減傷 ${armorPct}%`;
  toolsDisplay.textContent = `裝備：${toolStr} · 鐵礦×${ironCount} · ${armorTag}`;

  const eggText = player.hasDragonEgg ? ` <kbd>Y</kbd>龍蛋` : "";
  const pearlText = player.pearls > 0 ? ` <kbd>T</kbd>珍珠×${player.pearls}` : "";
  foodDisplay.innerHTML = `<kbd>Z</kbd>豬排×${player.foods.pork} <kbd>X</kbd>羊排×${player.foods.mutton} <kbd>V</kbd>雞腿×${player.foods.chicken} <kbd>G</kbd>金蘋果×${player.goldenApples} · 圖騰×${player.totems}${pearlText}${eggText}`;
}

function updateBuffUI() {
  const list = [];
  if (player.buffs.invincible > 0) list.push(`無敵 ${Math.ceil(player.buffs.invincible)}s`);
  if (player.buffs.resistance > 0) list.push(`抗性 ${Math.ceil(player.buffs.resistance)}s`);
  if (player.buffs.speed > 0) list.push(`加速 ${Math.ceil(player.buffs.speed)}s`);
  if (player.buffs.strength > 0) list.push(`力量 ${Math.ceil(player.buffs.strength)}s`);
  if (list.length > 0) {
    buffDisplay.textContent = "狀態效果：" + list.join(" · ");
    buffDisplay.classList.remove("hidden");
  } else {
    buffDisplay.classList.add("hidden");
  }
}

function isNearCraftingTable() {
  const px = Math.floor(player.position.x);
  const py = Math.floor(player.position.y);
  const pz = Math.floor(player.position.z);
  for (let dx = -3; dx <= 3; dx++) {
    for (let dy = -2; dy <= 3; dy++) {
      for (let dz = -3; dz <= 3; dz++) {
        if (world.getBlock(px + dx, py + dy, pz + dz) === CRAFTING_TABLE_ID) {
          return true;
        }
      }
    }
  }
  return false;
}

function renderBackpack() {
  backpackGrid.innerHTML = "";
  for (const block of PLACEABLE_BLOCKS) {
    const count = player.getCount(block.id);
    const btn = document.createElement("button");
    btn.className = "backpack-item";
    const sw = document.createElement("span");
    sw.className = "backpack-swatch";
    sw.style.background = block.color;
    const lbl = document.createElement("span");
    lbl.textContent = `${block.name} ×${count}`;
    btn.append(sw, lbl);
    btn.addEventListener("click", () => {
      player.hotbarSlots[interaction.selectedIndex] = block.id;
      interaction.refreshHotbarCounts();
      showToast(`已將「${block.name}」放入快捷欄第 ${interaction.selectedIndex + 1} 格`);
    });
    backpackGrid.appendChild(btn);
  }
}

function renderRecipeTabs(hasWorkbench) {
  recipeTabs.innerHTML = "";
  for (const cat of RECIPE_CATEGORIES) {
    const tab = document.createElement("button");
    tab.className = "recipe-tab" + (activeRecipeCategory === cat ? " active" : "");
    tab.textContent = cat;
    tab.addEventListener("click", () => {
      activeRecipeCategory = cat;
      renderRecipes(hasWorkbench);
    });
    recipeTabs.appendChild(tab);
  }
}

function renderRecipes(hasWorkbench) {
  renderBackpack();
  renderRecipeTabs(hasWorkbench);
  craftingTitle.textContent = hasWorkbench ? "背包與工作檯合成" : "背包與隨身合成";
  craftingSubtitle.textContent = hasWorkbench
    ? "已連接工作檯！可製作各式鎬、斧、劍與護甲"
    : "目前僅可製作實用物品；放置工作檯並右鍵（或靠近按 C）可解鎖工具與護甲";

  recipeList.innerHTML = "";
  for (const r of RECIPES) {
    if (r.requiresTable && !hasWorkbench) continue;
    if (activeRecipeCategory !== "全部" && r.category !== activeRecipeCategory) continue;

    const item = document.createElement("div");
    item.className = "recipe-item";

    const info = document.createElement("div");
    info.className = "recipe-info";
    const nameEl = document.createElement("div");
    nameEl.className = "recipe-name";
    nameEl.textContent = `${r.name} — ${r.desc}`;

    const costText = r.costs
      .map((c) => `${getBlockDef(c.id)?.name ?? c.id} ×${c.count}（擁有 ${player.getCount(c.id)}）`)
      .join("、");
    const costEl = document.createElement("div");
    costEl.className = "recipe-cost";
    costEl.textContent = `材料：${costText}`;

    info.append(nameEl, costEl);

    const btn = document.createElement("button");
    btn.className = "recipe-btn";
    const alreadyOwned = r.canUpgrade && !r.canUpgrade();
    const hasMaterials = r.costs.every((c) => player.getCount(c.id) >= c.count);

    if (alreadyOwned) {
      btn.textContent = "已擁有";
      btn.disabled = true;
    } else {
      btn.textContent = "製作";
      btn.disabled = !hasMaterials;
      btn.addEventListener("click", () => {
        if (!r.costs.every((c) => player.getCount(c.id) >= c.count)) return;
        for (const c of r.costs) player.consumeItem(c.id, c.count);
        r.craft();
        audio.playPlace();
        updateToolsUI();
        interaction.refreshHotbarCounts();
        showToast(`成功製作「${r.name}」！`);
        renderRecipes(hasWorkbench);
      });
    }

    item.append(info, btn);
    recipeList.appendChild(item);
  }
}

function openCraftingModal(forceWorkbench = false) {
  const hasWorkbench = forceWorkbench || isNearCraftingTable();
  player.unlockForModal();
  renderRecipes(hasWorkbench);
  craftingModal.classList.remove("hidden");
}

function closeCraftingModal() {
  craftingModal.classList.add("hidden");
  player.lock();
}

closeCraftingBtn.addEventListener("click", closeCraftingModal);

// 4. 事件綁定
entities.onCoreCollected = (n) => addEnderCore(n);
entities.onLootMessage = (msg) => showToast(msg);
interaction.onGlowCoreDrop = (n) => addEnderCore(n);
interaction.onCraftingOpen = (hasWorkbench) => openCraftingModal(hasWorkbench);
interaction.onNotify = (msg) => showToast(msg);

player.onInventoryChange = () => {
  interaction.refreshHotbarCounts();
  updateToolsUI();
};
player.onBuffChange = () => updateBuffUI();
player.onFoodEffect = (msg) => showToast(msg);
player.onTotemTriggered = (isVoid) => {
  showToast(
    isVoid
      ? "不死圖騰觸發！已從虛空傳送至安全區域並回復滿血！"
      : "不死圖騰觸發！免除致命攻擊並立即回復滿血！"
  );
};

player.onUseDragonEgg = () => {
  if (!player.hasDragonEgg) return;
  if (world.dimension !== "overworld" || !world.cloudAltarPos) {
    showToast("龍蛋僅可在主世界定位伏首者傳送要塞！");
    return;
  }
  const pos = world.cloudAltarPos;
  const dist = Math.round(
    Math.hypot(pos.x - player.position.x, pos.z - player.position.z)
  );
  world.showFortressBeacon();
  showToast(`龍蛋共鳴：伏首者傳送要塞位於 (X:${pos.x}, Y:${pos.y}, Z:${pos.z})，距離約 ${dist} 格（已升起青色光柱）！`);
};

player.onThrowPearl = () => {
  if (player.pearls <= 0) return;
  player.pearls -= 1;
  updateToolsUI();
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const origin = camera.position.clone().addScaledVector(dir, 0.7);
  entities.spawnPearl(origin, dir);
};

player.onGlowTeleport = () => {
  if (!world.altarPos || world.dimension !== "overworld") return;
  player.position.set(world.altarPos.x + 0.5, world.altarPos.y + 1.5, world.altarPos.z + 0.5);
  player.velocity.set(0, 0, 0);
  player.peakY = player.position.y;
  player.syncCamera();
  showToast("螢光石共鳴！已傳送至終界祭壇！");
};

player.onNetherPortal = () => {
  if (world.dimension === "overworld") {
    enterNetherDimension();
  }
};

entities.onNetherKill = () => {
  updateQuestUI();
};

interaction.onNetherExitInteract = () => {
  returnFromNetherToOverworld();
};

entities.onWardenUpdate = (hp, maxHp) => {
  if (world.dimension !== "overworld") return;
  if (hp <= 0) {
    bossHud.classList.add("hidden");
    return;
  }
  if (hp < maxHp || player.position.y >= 88) {
    document.querySelector(".boss-name").textContent = "伏首者 · Sky Warden（攻擊 19）";
    bossBarFill.style.width = `${Math.max(0, (hp / maxHp) * 100)}%`;
    bossHud.classList.remove("hidden");
  }
};

interaction.onAltarInteract = () => {
  if (enderCores < REQUIRED_CORES || entities.netherKills < 5) {
    showToast(
      `啟動終界祭壇需要：終界核心 (${enderCores}/${REQUIRED_CORES}) 且擊敗地獄粉色怪物 (${entities.netherKills}/5)`
    );
    return;
  }
  enterEndDimension();
};

interaction.onReturnAltarInteract = () => {
  if (!dragonDefeated) {
    showToast("終界龍尚未被擊敗，無法啟動返程祭壇！");
    return;
  }
  returnFromEndToOverworld();
};

interaction.onCloudAltarInteract = () => {
  const cx = Math.floor(WORLD_WIDTH / 2);
  const cz = Math.floor(WORLD_DEPTH / 2);
  player.position.set(cx - 6.5, 100.5, cz - 6.5);
  player.velocity.set(0, 0, 0);
  player.peakY = 100.5;
  player.syncCamera();
  showToast("已透過地下祭壇傳送至高空白色平台（伏首者領域）！");
};

entities.onDragonUpdate = (hp, maxHp) => {
  const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
  bossBarFill.style.width = `${pct}%`;
};

function finishSpeedrun(title, subtitle) {
  speedrunFinished = true;
  const elapsed = formatSpeedrunTime(performance.now() - speedrunStartTime);
  speedrunTimerEl.textContent = `計時：${elapsed}`;
  overlayTitle.textContent = title;
  overlaySubtitle.textContent = `${subtitle} 成績：${elapsed}`;
  playBtn.textContent = "繼續探索";
  playBtn.classList.remove("hidden");
  player.setPlaying(false);
  if (document.pointerLockElement === renderer.domElement) {
    document.exitPointerLock?.();
  }
}

entities.onWardenDefeated = () => {
  wardenDefeatedOnce = true;
  if (gameMode === "double_speedrun" && !speedrunFinished) {
    if (dragonDefeatedOnce) {
      finishSpeedrun("雙重速通通關！", "你成功擊敗了終界龍與伏首者！");
    } else {
      showToast("已擊敗伏首者 (1/2)！還需擊敗「終界龍」才停止計時！");
    }
  }
};

entities.onDragonDefeated = (killCount) => {
  dragonDefeated = true;
  dragonDefeatedOnce = true;
  bossHud.classList.add("hidden");
  world.activateEndReturnBeacon();
  updateQuestUI();

  if (gameMode === "speedrun" && !speedrunFinished) {
    finishSpeedrun("速通通關！", "恭喜擊敗終界龍！");
    return;
  }

  if (gameMode === "double_speedrun" && !speedrunFinished) {
    if (wardenDefeatedOnce) {
      finishSpeedrun("雙重速通通關！", "你成功擊敗了終界龍與伏首者！");
      return;
    } else {
      showToast("已擊敗終界龍 (1/2)！右鍵返程祭壇回主世界擊敗「伏首者」才停止計時！");
      return;
    }
  }

  if (killCount === 10) {
    overlayTitle.textContent = "傳奇屠龍者 · 十勝慶典！";
    overlaySubtitle.textContent =
      "你已十度征服終界、斬斷終界龍的輪迴！天空與大地重歸和平，所有方塊世界都在為你的傳奇歡呼！";
    playBtn.textContent = "繼續自由探索";
    playBtn.classList.remove("hidden");
    player.setPlaying(false);
    if (document.pointerLockElement === renderer.domElement) {
      document.exitPointerLock?.();
    }
    return;
  }

  const eggMsg = killCount === 1 ? "並獲得無限道具「龍蛋」（按 Y 定位伏首者傳送要塞）" : "";
  showToast(`恭喜第 ${killCount} 次擊敗終界龍！獲得「不死圖騰 ×1」${eggMsg}，中央返程祭壇已亮起！`);
};

player.onHpChange = (hp, maxHp) => {
  hpBarFill.style.width = `${Math.max(0, (hp / maxHp) * 100)}%`;
  hpText.textContent = `${hp}/${maxHp}`;
};

player.onDamaged = () => {
  damageFlash.classList.add("active");
  setTimeout(() => damageFlash.classList.remove("active"), 180);
};

player.onDeath = (isVoid) => {
  if (player.hardcoreMode) {
    overlayTitle.textContent = "極限模式陣亡";
    overlaySubtitle.textContent = isVoid
      ? "你墜入了虛空！極限模式無法復活，請重新開局。"
      : "你已陣亡！極限模式無法復活，請重新開局。";
    playBtn.classList.add("hidden");
  } else {
    overlayTitle.textContent = isVoid ? "墜入虛空陣亡" : "你陣亡了";
    overlaySubtitle.textContent = "點擊重新復活繼續挑戰！";
    playBtn.textContent = "復活繼續";
    playBtn.classList.remove("hidden");
  }
};

player.onLockChange = (active) => {
  overlay.classList.toggle("hidden", active);
  crosshair.classList.toggle("hidden", !active);
  hudTopLeft.classList.toggle("hidden", !active);
  hudTopRight.classList.toggle("hidden", !active);
  hotbar.classList.toggle("hidden", !active);
  const mobileControls = document.getElementById("mobile-controls");
  if (mobileControls) {
    mobileControls.classList.toggle("hidden", !active || !player.isTouchDevice);
  }
};

player.onFallbackMode = () => {
  showToast("滑鼠鎖定受限，已啟用拖曳轉向（按住左鍵拖曳或用 Q/E 轉向）");
};

playBtn.addEventListener("click", () => {
  audio.ensureContext();
  const selected = document.querySelector('input[name="gamemode"]:checked')?.value || "normal";
  if (!modeRadios[0].disabled) {
    gameMode = selected;
    player.hardcoreMode = gameMode === "hardcore";
    for (const r of modeRadios) r.disabled = true;

    if (isSpeedrunActive()) {
      speedrunStartTime = performance.now();
      speedrunFinished = false;
      speedrunTimerEl.classList.remove("hidden");
      modeBadge.textContent = gameMode === "double_speedrun" ? "雙重速通" : "速通模式";
      modeBadge.className = "badge speedrun";
    } else if (gameMode === "hardcore") {
      speedrunTimerEl.classList.add("hidden");
      modeBadge.textContent = "極限模式";
      modeBadge.className = "badge hardcore";
    } else {
      speedrunTimerEl.classList.add("hidden");
      modeBadge.textContent = "生存模式";
      modeBadge.className = "badge";
    }
  }

  if (player.hp <= 0 && !player.hardcoreMode) {
    player.resetHp();
    player.spawnAtCenter();
    overlayTitle.textContent = "MiniVoxel";
    overlaySubtitle.textContent = "簡約極簡風 3D 生存冒險 · 終界龍主線";
    playBtn.textContent = "點擊進入世界";
  }
  player.lock();
});

resetBtn.addEventListener("click", () => {
  resetToOverworld();
  showToast("已重新生成多生態域新地形！");
});

window.addEventListener("keydown", (e) => {
  if (e.code === "KeyC" && !craftingModal.classList.contains("hidden")) {
    closeCraftingModal();
    return;
  }
  if (!player.isPlaying) return;
  if (e.code === "KeyC") {
    openCraftingModal(false);
  } else if (e.code === "KeyP") {
    const ok = world.saveToStorage();
    showToast(ok ? "主世界進度已儲存至瀏覽器！" : "僅支援於主世界存檔");
  } else if (e.code === "KeyR") {
    resetToOverworld();
    showToast("已重新生成新地形！");
  }
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

updateQuestUI();
updateToolsUI();
interaction.refreshHotbarCounts();
window.__minivoxelReady = true;

// 手機版虛擬搖桿與觸控按鈕綁定
(function setupMobileControls() {
  const joyZone = document.getElementById("joystick-zone");
  const joyKnob = document.getElementById("joystick-knob");
  let joyTouchId = null;
  const maxRadius = 38;

  if (joyZone && joyKnob) {
    const updateJoy = (clientX, clientY) => {
      const rect = joyZone.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }
      joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      player.touchMoveX = dx / maxRadius;
      player.touchMoveY = -dy / maxRadius;
    };

    joyZone.addEventListener("touchstart", (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      joyTouchId = t.identifier;
      updateJoy(t.clientX, t.clientY);
    }, { passive: false });

    joyZone.addEventListener("touchmove", (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === joyTouchId) {
          updateJoy(t.clientX, t.clientY);
          break;
        }
      }
    }, { passive: false });

    const resetJoy = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === joyTouchId) {
          joyTouchId = null;
          joyKnob.style.transform = "translate(-50%, -50%)";
          player.touchMoveX = 0;
          player.touchMoveY = 0;
        }
      }
    };
    joyZone.addEventListener("touchend", resetJoy);
    joyZone.addEventListener("touchcancel", resetJoy);
  }

  const bindHold = (id, onDown, onUp) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("touchstart", (e) => { e.preventDefault(); onDown(); }, { passive: false });
    el.addEventListener("touchend", (e) => { e.preventDefault(); onUp?.(); }, { passive: false });
    el.addEventListener("touchcancel", () => onUp?.());
  };

  bindHold("m-btn-mine", () => interaction.triggerPrimaryStart(), () => interaction.triggerPrimaryEnd());
  bindHold("m-btn-place", () => interaction.triggerSecondary());
  bindHold("m-btn-jump", () => { player.touchJump = true; }, () => { player.touchJump = false; });

  const crouchBtn = document.getElementById("m-btn-crouch");
  crouchBtn?.addEventListener("touchstart", (e) => {
    e.preventDefault();
    player.touchCrouch = !player.touchCrouch;
    crouchBtn.classList.toggle("active", player.touchCrouch);
  }, { passive: false });

  document.getElementById("m-btn-craft")?.addEventListener("click", () => openCraftingModal(false));
  document.getElementById("m-btn-pearl")?.addEventListener("click", () => player.onThrowPearl?.());
  document.getElementById("m-btn-egg")?.addEventListener("click", () => player.onUseDragonEgg?.());
  document.getElementById("m-btn-eat")?.addEventListener("click", () => {
    if (!player.eatGoldenApple() && !player.eatFood("pork") && !player.eatFood("mutton") && !player.eatFood("chicken")) {
      showToast("背包內目前沒有食物！");
    }
  });
})();

// 5. 主遊戲迴圈
let lastTime = performance.now();
let lastCoordStr = "";

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  player.update(dt);
  if (player.isPlaying) {
    entities.update(dt);
  }
  interaction.update(dt);

  if (player.isPlaying) {
    if (isSpeedrunActive() && !speedrunFinished) {
      speedrunTimerEl.textContent = `計時：${formatSpeedrunTime(performance.now() - speedrunStartTime)}`;
    }
    const px = Math.floor(player.position.x);
    const py = Math.floor(player.position.y);
    const pz = Math.floor(player.position.z);
    const coordStr = `X: ${px}  Y: ${py}  Z: ${pz}`;
    if (coordStr !== lastCoordStr) {
      lastCoordStr = coordStr;
      coordsDisplay.textContent = coordStr;
      if (world.dimension === "overworld" && entities.warden) {
        if (py >= 88 || entities.warden.hp < entities.warden.maxHp) {
          document.querySelector(".boss-name").textContent = "伏首者 · Sky Warden（攻擊 19）";
          bossBarFill.style.width = `${Math.max(0, (entities.warden.hp / entities.warden.maxHp) * 100)}%`;
          bossHud.classList.remove("hidden");
        } else {
          bossHud.classList.add("hidden");
        }
      }
    }
  }

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
