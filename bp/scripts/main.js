import { world, system, BlockPermutation, ItemStack, EquipmentSlot, GameMode, CommandPermissionLevel, CustomCommandStatus, BlockVolume, EntityDamageCause, MolangVariableMap, InputButton, ButtonState } from "@minecraft/server";

import "./minimap.js";
import "./healthbar.js";
import "./features.js";
import "./v3.js";

const MAX_ORE = 64;
const MAX_LOG = 128;
const key = (p) => `${p.x},${p.y},${p.z}`;
const safeBlock = (dim, p) => { try { return dim.getBlock(p); } catch { return undefined; } };

/* ---------- VEIN MINER & TREE CAPITATOR ---------- */
const oreId = (id) => id.replace("lit_", "");
const isOre = (id) => id.endsWith("_ore") || id === "minecraft:ancient_debris";
const isLog = (id) => !id.includes("stripped_") && /(_log|:crimson_stem|:warped_stem)$/.test(id);
const isLeaf = (id) => id.includes("leaves") || id.endsWith("wart_block");

function findCluster(dim, start, id, max, tree) {
  const found = [];
  const queue = [start];
  const seen = new Set([key(start)]);
  let leaves = false;
  while (queue.length && found.length < max) {
    const c = queue.shift();
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (let z = -1; z <= 1; z++) {
          const p = { x: c.x + x, y: c.y + y, z: c.z + z };
          if (seen.has(key(p))) continue;
          seen.add(key(p));
          const b = safeBlock(dim, p);
          if (!b) continue;
          if (tree && isLeaf(b.typeId)) leaves = true;
          if (oreId(b.typeId) === id && found.length < max) { found.push(p); queue.push(p); }
        }
  }
  // Tanpa daun dianggap bangunan, jadi tidak ditebang
  return tree && !leaves ? [] : found;
}

/* ---------- TAMBANG BERSAMA (Vein Miner, Tree Capitator, ShapeMiner) ---------- */
const TIER = { wooden: 0, golden: 0, stone: 1, copper: 1, iron: 2, diamond: 3, netherite: 3 };
const tierOf = (tool) => TIER[tool.typeId.replace("minecraft:", "").split("_")[0]] ?? 3;
const needTier = (id) =>
  id.endsWith("ancient_debris") ? 3
  : /(diamond|emerald|redstone|gold)_ore$/.test(id) && !id.includes("nether_gold") ? 2
  : /(iron|copper|lapis)_ore$/.test(id) ? 1 : 0;
const XP = { coal_ore: [0, 2], diamond_ore: [3, 7], emerald_ore: [3, 7], lapis_ore: [2, 5], quartz_ore: [2, 5], redstone_ore: [1, 5], nether_gold_ore: [0, 1] };
const xpFor = (id) => {
  const r = XP[oreId(id).replace("minecraft:", "").replace("deepslate_", "")];
  return r ? r[0] + Math.floor(Math.random() * (r[1] - r[0] + 1)) : 0;
};

function mineBlocks(player, dim, positions, tool, dropAt, allow) {
  const inv = player.getComponent("minecraft:inventory").container;
  const slot = player.selectedSlotIndex;
  const held = inv.getItem(slot);
  if (!held || held.typeId !== tool.typeId) return;

  const durability = held.getComponent("minecraft:durability");
  const enchants = held.getComponent("minecraft:enchantable");
  const unbreaking = enchants?.getEnchantment("unbreaking")?.level ?? 0;
  const silk = !!enchants?.getEnchantment("silk_touch");
  const loot = world.getLootTableManager();
  let xp = 0, mined = 0;

  for (const p of positions) {
    // Berhenti sebelum alat hancur
    if (durability && durability.damage >= durability.maxDurability - 1) break;
    const b = safeBlock(dim, p);
    if (!b || b.isAir || (allow && !allow(b))) continue;
    const id = b.typeId;
    if (held.typeId.endsWith("_pickaxe") && tierOf(held) < needTier(oreId(id))) continue;
    const drops = loot.generateLootFromBlock(b, held);
    if (!drops) continue;
    b.setType("minecraft:air");
    mined++;
    for (const item of drops) dim.spawnItem(item, dropAt);
    if (!silk) xp += xpFor(id);
    if (durability && Math.random() < 1 / (unbreaking + 1)) durability.damage++;
  }
  inv.setItem(slot, held);
  if (xp) player.addExperience(xp);
  payHunger(player, mined);
}

// 1 poin lapar tiap 16 blok bonus (saturation dipakai dulu)
const BLOCKS_PER_FOOD = 16;
function payHunger(player, blocks) {
  let debt = (player.getDynamicProperty("srv:debt") ?? 0) + blocks / BLOCKS_PER_FOOD;
  const sat = player.getComponent("minecraft:player.saturation");
  const food = player.getComponent("minecraft:player.hunger");
  while (debt >= 1 && sat && food) {
    if (sat.currentValue >= 1) sat.setCurrentValue(sat.currentValue - 1);
    else if (food.currentValue >= 1) food.setCurrentValue(food.currentValue - 1);
    else break;
    debt--;
  }
  player.setDynamicProperty("srv:debt", Math.min(debt, 1));
}
const tooHungry = (player) => (player.getComponent("minecraft:player.hunger")?.currentValue ?? 20) <= 6;

/* ---------- SHAPEMINER: jongkok ---------- */
const SHAPES = ["Terowongan 1x2", "Ruangan 3x3", "Tangga Turun", "Garis 8 Blok", "Tangga Naik", "Sumur 3x3", "Terowongan 3x3", "Dinding 5x3", "Mati"];
const shapeOf = (player) => player.getDynamicProperty("srv:shape") ?? 0;

const words = (str) => new Set(str.split(" ").map((n) => "minecraft:" + n));
const PICK_BLOCKS = words("stone deepslate granite diorite andesite tuff calcite dripstone_block netherrack basalt smooth_basalt blackstone end_stone sandstone red_sandstone magma hardened_clay terracotta white_terracotta orange_terracotta yellow_terracotta brown_terracotta red_terracotta light_gray_terracotta");
const SHOVEL_BLOCKS = words("dirt coarse_dirt dirt_with_roots grass_block podzol mycelium mud sand red_sand gravel clay soul_sand soul_soil snow");
const toolKind = (item) => item?.typeId.match(/_(pickaxe|shovel)$/)?.[1];
const fits = (kind, id) =>
  kind === "pickaxe" ? PICK_BLOCKS.has(id) || isOre(oreId(id)) : kind === "shovel" && SHOVEL_BLOCKS.has(id);

const nearLava = (dim, p) => SIDES.some(([a, b, c]) =>
  safeBlock(dim, { x: p.x + a, y: p.y + b, z: p.z + c })?.typeId.endsWith("lava"));

function shapeCells(player, origin, shape) {
  const v = player.getViewDirection();
  const f = Math.abs(v.x) > Math.abs(v.z) ? { x: Math.sign(v.x), z: 0 } : { x: 0, z: Math.sign(v.z) || 1 };
  const side = { x: -f.z, z: f.x };
  const feet = Math.floor(player.location.y + 0.2);
  const vertical = Math.abs(v.y) > 0.8;
  const out = [];
  const add = (x, y, z) => out.push({ x, y, z });
  const { x, y, z } = origin;

  if (shape === 0) {
    const other = y > feet ? y - 1 : y + 1;
    for (let i = 0; i < 3; i++) for (const h of [y, other]) add(x + f.x * i, h, z + f.z * i);
  } else if (shape === 1) {
    const cy = y === feet ? y + 1 : y;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        if (vertical) add(x + a, y, z + b);
        else add(x + side.x * a, cy + b, z + side.z * a);
  } else if (shape === 2) {
    for (let i = 0; i < 4; i++)
      for (let h = 1; h >= -1; h--) add(x + f.x * i, feet - i + h, z + f.z * i);
  } else if (shape === 3) {
    for (let i = 0; i < 8; i++) add(x + f.x * i, y, z + f.z * i);
  } else if (shape === 4) {
    // Tangga naik: pijakan disisakan, ruang kepala 3 blok
    for (let i = 0; i < 4; i++)
      for (let h = 1; h <= 3; h++) add(x + f.x * i, feet + i + h, z + f.z * i);
  } else if (shape === 5) {
    for (let d = 0; d < 3; d++)
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) add(x + a, y - d, z + b);
  } else if (shape === 6 || shape === 7) {
    const half = shape === 6 ? 1 : 2, depth = shape === 6 ? 4 : 1;
    for (let i = 0; i < depth; i++)
      for (let a = -half; a <= half; a++)
        for (let h = 0; h < 3; h++) add(x + f.x * i + side.x * a, feet + h, z + f.z * i + side.z * a);
  }
  return out;
}

world.afterEvents.playerBreakBlock.subscribe(({ player, block, brokenBlockPermutation, itemStackBeforeBreak: tool, dimension }) => {
  if (player.getGameMode() === GameMode.Creative || !tool || tooHungry(player)) return;
  const dropAt = { x: block.x + 0.5, y: block.y + 0.5, z: block.z + 0.5 };

  if (player.isSneaking) {
    const kind = toolKind(tool), shape = shapeOf(player);
    if (SHAPES[shape] === "Mati" || !fits(kind, brokenBlockPermutation.type.id)) return;
    // Blok yang menempel lava dibiarkan
    mineBlocks(player, dimension, shapeCells(player, block.location, shape), tool, dropAt,
      (b) => fits(kind, b.typeId) && !nearLava(dimension, b.location));
    return;
  }

  const id = oreId(brokenBlockPermutation.type.id);
  const ore = isOre(id) && tool.typeId.endsWith("_pickaxe");
  const tree = isLog(id) && tool.typeId.endsWith("_axe");
  if (!ore && !tree) return;
  if (ore && tierOf(tool) < needTier(id)) return;

  const cluster = findCluster(dimension, block.location, id, ore ? MAX_ORE : MAX_LOG, tree);
  if (!cluster.length) return;
  mineBlocks(player, dimension, cluster, tool, dropAt);
  if (tree) replant(player, dimension, [block.location, ...cluster], id);
});

/* ---------- REPLANT POHON ---------- */
const SOIL = /:(dirt|coarse_dirt|dirt_with_roots|grass_block|podzol|mycelium|mud|moss_block|pale_moss_block|muddy_mangrove_roots|farmland|crimson_nylium|warped_nylium)$/;
function replant(player, dim, cluster, logId) {
  const name = logId.replace("minecraft:", "").replace(/_(log|stem)$/, "");
  const sapling = "minecraft:" + (name === "mangrove" ? "mangrove_propagule"
    : name === "crimson" || name === "warped" ? name + "_fungus" : name + "_sapling");
  for (const p of cluster) {
    const b = safeBlock(dim, p);
    const under = safeBlock(dim, { x: p.x, y: p.y - 1, z: p.z });
    if (!b?.isAir || !under || !SOIL.test(under.typeId)) continue;
    // Hanya ditanam kalau ada bibit di inventory
    if (!takeOne(player, sapling)) break;
    try { b.setType(sapling); } catch { dim.spawnItem(new ItemStack(sapling, 1), p); }
  }
}

/* ---------- TAP: panen + tanam ulang, ganti bentuk ShapeMiner ---------- */
const CROPS = {
  "minecraft:wheat": { state: "growth", max: 7, seed: "minecraft:wheat_seeds" },
  "minecraft:carrots": { state: "growth", max: 7, seed: "minecraft:carrot" },
  "minecraft:potatoes": { state: "growth", max: 7, seed: "minecraft:potato" },
  "minecraft:beetroot": { state: "growth", max: 7, seed: "minecraft:beetroot_seeds" },
  "minecraft:nether_wart": { state: "age", max: 3, seed: "minecraft:nether_wart" },
};

function takeOne(player, id) {
  const inv = player.getComponent("minecraft:inventory").container;
  for (let i = 0; i < inv.size; i++) {
    const item = inv.getItem(i);
    if (item?.typeId !== id) continue;
    if (item.amount > 1) { item.amount--; inv.setItem(i, item); }
    else inv.setItem(i, undefined);
    return true;
  }
  return false;
}

const MAX_CROP = 128;

// Seperti Vein Miner: telusuri semua tanaman sejenis yang tersambung (termasuk yang belum matang)
function findField(dim, start, type) {
  const found = [start];
  const seen = new Set([key(start)]);
  for (let i = 0; i < found.length && found.length < MAX_CROP; i++) {
    const c = found[i];
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (let z = -1; z <= 1; z++) {
          const p = { x: c.x + x, y: c.y + y, z: c.z + z };
          if (seen.has(key(p)) || found.length >= MAX_CROP) continue;
          seen.add(key(p));
          if (safeBlock(dim, p)?.typeId === type) found.push(p);
        }
  }
  return found;
}

function harvest(player, dim, start) {
  const type = safeBlock(dim, start)?.typeId;
  const crop = CROPS[type];
  const inv = player.getComponent("minecraft:inventory").container;
  const slot = player.selectedSlotIndex;
  const held = inv.getItem(slot);
  if (!crop || !held?.typeId.endsWith("_hoe")) return;

  const creative = player.getGameMode() === GameMode.Creative;
  const durability = held.getComponent("minecraft:durability");
  const unbreaking = held.getComponent("minecraft:enchantable")?.getEnchantment("unbreaking")?.level ?? 0;
  const loot = world.getLootTableManager();
  const dropAt = { x: start.x + 0.5, y: start.y + 0.5, z: start.z + 0.5 };
  const totals = new Map(); // id -> jumlah, supaya drop digabung
  let count = 0;

  for (const pos of findField(dim, start, type)) {
    if (!creative && durability && durability.damage >= durability.maxDurability - 1) break;
    const b = safeBlock(dim, pos);
    if (!b || b.typeId !== type || b.permutation.getState(crop.state) !== crop.max) continue;
    const drops = loot.generateLootFromBlock(b, held);
    if (!drops) continue;
    for (const item of drops) totals.set(item.typeId, (totals.get(item.typeId) ?? 0) + item.amount);
    // 1 bibit dipakai untuk tanam ulang (dari hasil panen, kalau tidak ada dari inventory)
    let planted = false;
    if (totals.get(crop.seed) > 0) { totals.set(crop.seed, totals.get(crop.seed) - 1); planted = true; }
    else planted = takeOne(player, crop.seed);
    if (planted) b.setPermutation(b.permutation.withState(crop.state, 0));
    else b.setType("minecraft:air");
    count++;
    if (!creative && durability && Math.random() < 1 / (unbreaking + 1)) durability.damage++;
  }
  if (!count) return;
  // takeOne hanya mengubah slot bibit, jadi aman menulis ulang slot hoe
  inv.setItem(slot, held);
  for (const [id, total] of totals)
    for (let left = total; left > 0; left -= 64) dim.spawnItem(new ItemStack(id, Math.min(64, left)), dropAt);
  dim.playSound("dig.grass", start);
}

world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  const { player, block, itemStack, isFirstEvent } = ev;
  if (CROPS[block.typeId] && itemStack?.typeId.endsWith("_hoe")) {
    ev.cancel = true;
    const pos = block.location, dim = block.dimension;
    if (isFirstEvent) system.run(() => harvest(player, dim, pos));
    return;
  }
  if (!player.isSneaking || !toolKind(itemStack)) return;
  ev.cancel = true;
  if (!isFirstEvent) return;
  system.run(() => {
    const next = (shapeOf(player) + 1) % SHAPES.length;
    player.setDynamicProperty("srv:shape", next);
    player.playSound("random.click");
  });
});

// Garis preview di blok yang dibidik
system.runInterval(() => {
  for (const player of world.getAllPlayers()) {
    if (!player.isSneaking) continue;
    const held = player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand);
    const kind = toolKind(held), shape = shapeOf(player);
    if (!kind || SHAPES[shape] === "Mati") continue;
    try {
      const hit = player.getBlockFromViewDirection({ maxDistance: 6 })?.block;
      if (!hit || !fits(kind, hit.typeId)) continue;
      const dim = player.dimension;
      for (const p of shapeCells(player, hit.location, shape)) {
        const b = safeBlock(dim, p);
        if (!b || !fits(kind, b.typeId)) continue;
        for (const [x, y, z] of SIDES) {
          if (!safeBlock(dim, { x: p.x + x, y: p.y + y, z: p.z + z })?.isAir) continue;
          const vars = new MolangVariableMap();
          vars.setVector3("normal", { x, y, z });
          player.spawnParticle("srv:preview", { x: p.x + 0.5 + x * 0.51, y: p.y + 0.5 + y * 0.51, z: p.z + 0.5 + z * 0.51 }, vars);
        }
      }
    } catch {}
  }
}, 10);

/* ---------- TOTEM DARI INVENTORY ---------- */
const TOTEM = "minecraft:totem_of_undying";
const NO_SAVE = new Set(["void", "selfDestruct", "override"]);
const saving = new Set();

world.beforeEvents.entityHurt.subscribe((ev) => {
  boostAxe(ev); // harus sebelum hitungan totem
  const player = ev.hurtEntity;
  if (player.typeId !== "minecraft:player") return;
  if (saving.has(player.id)) { ev.cancel = true; return; }
  if (NO_SAVE.has(ev.damageSource.cause)) return;
  const health = player.getComponent("minecraft:health");
  const extra = (player.getEffect("absorption")?.amplifier ?? -1) + 1;
  if (!health || ev.damage < health.currentValue + extra * 4) return;
  // Totem di tangan ditangani game sendiri
  const eq = player.getComponent("minecraft:equippable");
  if ([EquipmentSlot.Mainhand, EquipmentSlot.Offhand].some((s) => eq?.getEquipment(s)?.typeId === TOTEM)) return;
  const inv = player.getComponent("minecraft:inventory").container;
  let has = false;
  for (let i = 0; i < inv.size && !has; i++) has = inv.getItem(i)?.typeId === TOTEM;
  if (!has) return;

  ev.cancel = true;
  saving.add(player.id);
  system.run(() => {
    saving.delete(player.id);
    if (!player.isValid || !takeOne(player, TOTEM)) return;
    for (const e of player.getEffects()) player.removeEffect(e.typeId);
    player.extinguishFire();
    player.getComponent("minecraft:health").setCurrentValue(1);
    player.addEffect("regeneration", 900, { amplifier: 1 });
    player.addEffect("absorption", 100, { amplifier: 1 });
    player.addEffect("fire_resistance", 800);
    const h = player.getHeadLocation();
    player.dimension.spawnParticle("minecraft:totem_particle", h);
    player.dimension.playSound("random.totem", h);
  });
});

/* ---------- REPAIR ANVIL: jongkok + pegang iron ingot + tap anvil rusak ---------- */
const REPAIR = { "minecraft:damaged_anvil": "minecraft:chipped_anvil", "minecraft:chipped_anvil": "minecraft:anvil" };

world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  const { player, block, itemStack, isFirstEvent } = ev;
  if (!player.isSneaking || itemStack?.typeId !== "minecraft:iron_ingot" || !REPAIR[block.typeId]) return;
  ev.cancel = true;
  if (!isFirstEvent) return;
  system.run(() => {
    const next = REPAIR[block.typeId];
    const inv = player.getComponent("minecraft:inventory").container;
    const held = inv.getItem(player.selectedSlotIndex);
    if (!next || held?.typeId !== "minecraft:iron_ingot") return;
    const facing = block.permutation.getState("minecraft:cardinal_direction");
    block.setPermutation(BlockPermutation.resolve(next, { "minecraft:cardinal_direction": facing }));
    if (player.getGameMode() !== GameMode.Creative) {
      if (held.amount > 1) { held.amount--; inv.setItem(player.selectedSlotIndex, held); }
      else inv.setItem(player.selectedSlotIndex, undefined);
    }
    player.dimension.playSound("random.anvil_use", block.location);
  });
});

/* ---------- DYNAMIC LIGHT ---------- */
const LIGHT = {
  torch: 14, soul_torch: 10, copper_torch: 14, redstone_torch: 7, lantern: 15, soul_lantern: 10,
  glowstone: 15, sea_lantern: 15, shroomlight: 15, lit_pumpkin: 15, lava_bucket: 15,
  end_rod: 14, campfire: 15, ochre_froglight: 15, verdant_froglight: 15, pearlescent_froglight: 15,
};
const PROP = "srv:lights";
const lights = new Map(); // key -> {dim, pos}

system.run(() => {
  try {
    for (const l of JSON.parse(world.getDynamicProperty(PROP) ?? "[]")) lights.set(l.dim + key(l.pos), l);
  } catch {}
});

system.runInterval(() => {
  const wanted = new Map();
  for (const player of world.getAllPlayers()) {
    const eq = player.getComponent("minecraft:equippable");
    let level = 0;
    for (const s of [EquipmentSlot.Mainhand, EquipmentSlot.Offhand]) {
      const id = eq?.getEquipment(s)?.typeId.replace("minecraft:", "").replace("srv:off_", "");
      level = Math.max(level, LIGHT[id] ?? 0);
    }
    if (!level) continue;
    const h = player.getHeadLocation(), v = player.getVelocity();
    const dim = player.dimension.id;
    // Coba posisi 3 tick ke depan dulu, kalau terhalang pakai posisi kepala
    for (const t of [3, 0]) {
      const pos = { x: Math.floor(h.x + v.x * t), y: Math.floor(h.y + (t ? Math.max(-1, Math.min(1, v.y * t)) : 0)), z: Math.floor(h.z + v.z * t) };
      const k = dim + key(pos);
      const b = safeBlock(player.dimension, pos);
      if (b && (b.isAir || (lights.has(k) && b.typeId.startsWith("minecraft:light_block")))) { wanted.set(k, { dim, pos, level }); break; }
    }
  }
  let changed = false;
  // Pasang cahaya baru dulu supaya tidak ada jeda gelap
  for (const [k, l] of wanted) {
    const b = safeBlock(world.getDimension(l.dim), l.pos);
    const type = `minecraft:light_block_${l.level}`;
    if (b && b.typeId !== type) b.setType(type);
    if (!lights.has(k)) changed = true;
    lights.set(k, l);
  }
  for (const [k, l] of lights) {
    if (wanted.has(k)) continue;
    const b = safeBlock(world.getDimension(l.dim), l.pos);
    if (!b) continue; // chunk belum dimuat, coba lagi nanti
    if (b.typeId.startsWith("minecraft:light_block")) b.setType("minecraft:air");
    lights.delete(k);
    changed = true;
  }
  if (changed) world.setDynamicProperty(PROP, JSON.stringify([...lights.values()]));
}, 1);

/* ---------- OFF-HAND: /srv:offhand menukar tangan utama <-> off-hand ---------- */
const toOff = (item) => {
  const id = item?.typeId.replace("minecraft:", "");
  return item && item.typeId.startsWith("minecraft:") && LIGHT[id] ? new ItemStack(`srv:off_${id}`, item.amount) : item;
};
const toVanilla = (item) =>
  item?.typeId.startsWith("srv:off_") ? new ItemStack(item.typeId.replace("srv:off_", "minecraft:"), item.amount) : item;

function swapHands(player, silent) {
  const eq = player.getComponent("minecraft:equippable");
  const main = eq.getEquipment(EquipmentSlot.Mainhand);
  const off = eq.getEquipment(EquipmentSlot.Offhand);
  const next = toOff(main);
  try {
    eq.setEquipment(EquipmentSlot.Offhand, next);
    if (eq.getEquipment(EquipmentSlot.Offhand)?.typeId !== next?.typeId) throw new Error("ditolak");
    eq.setEquipment(EquipmentSlot.Mainhand, toVanilla(off));
  } catch {
    eq.setEquipment(EquipmentSlot.Offhand, off);
    if (!silent) player.sendMessage("Item ini tidak diizinkan game untuk masuk off-hand.");
  }
}

// Jongkok 2x cepat = tukar off-hand
const DOUBLE_SNEAK = 8; // tick
const lastSneak = new Map(); // player.id -> tick
world.afterEvents.playerButtonInput.subscribe(({ player }) => {
  const now = system.currentTick, prev = lastSneak.get(player.id);
  if (prev !== undefined && now - prev <= DOUBLE_SNEAK) {
    lastSneak.delete(player.id);
    swapHands(player, true);
  } else lastSneak.set(player.id, now);
}, { buttons: [InputButton.Sneak], state: ButtonState.Pressed });
world.afterEvents.playerLeave.subscribe(({ playerId }) => lastSneak.delete(playerId));

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
  const cmd = (name, description, run) => customCommandRegistry.registerCommand(
    { name, description, permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false },
    (origin) => {
      const player = origin.sourceEntity;
      if (player?.typeId === "minecraft:player") system.run(() => run(player));
      return { status: CustomCommandStatus.Success };
    }
  );
  cmd("srv:death", "Lihat lokasi kematian terakhir", showDeath);
  cmd("srv:glow", "Nyalakan/matikan glow ore", toggleGlow);
  customCommandRegistry.registerCommand(
    { name: "srv:offhand", description: "Tukar item ke off-hand", permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false },
    (origin) => {
      const player = origin.sourceEntity;
      if (player?.typeId === "minecraft:player") system.run(() => swapHands(player));
      return { status: CustomCommandStatus.Success };
    }
  );
});


/* ---------- GLOW ORE (partikel, tanpa Vibrant Visuals) ---------- */
const GLOW_NAMES = ["coal", "iron", "copper", "gold", "redstone", "lapis", "diamond", "emerald", "quartz", "nether_gold", "debris"];
const GLOW_RADIUS = 8;
const GLOW_MAX = 48; // turunkan kalau HP lag
const oreIndex = new Map();
GLOW_NAMES.forEach((n, i) => {
  const ids = n === "debris" ? ["ancient_debris"]
    : n === "quartz" ? ["quartz_ore"]
    : n === "nether_gold" ? ["nether_gold_ore"]
    : [`${n}_ore`, `deepslate_${n}_ore`];
  if (n === "redstone") ids.push("lit_redstone_ore", "lit_deepslate_redstone_ore");
  for (const id of ids) oreIndex.set("minecraft:" + id, i);
});
const ORE_TYPES = [...oreIndex.keys()];
const SIDES = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];

function toggleGlow(player) {
  const off = !player.getDynamicProperty("srv:noglow");
  player.setDynamicProperty("srv:noglow", off);
  player.sendMessage(off ? "Glow ore: MATI" : "Glow ore: NYALA");
}

// Hasil scan disimpan; scan ulang hanya kalau pindah, ada blok dihancurkan, atau sudah 4 detik
const RESCAN_MOVE = 2;
const RESCAN_TICKS = 80;
const glowCache = new Map(); // player.id -> { dim, x, y, z, tick, ores }

function exposedOres(player) {
  const dim = player.dimension, c = player.location, r = GLOW_RADIUS;
  const { min, max } = dim.heightRange;
  const clampY = (y) => Math.max(min, Math.min(max - 1, y));
  const x = Math.floor(c.x), y = Math.floor(c.y), z = Math.floor(c.z);
  const volume = new BlockVolume({ x: x - r, y: clampY(y - r), z: z - r }, { x: x + r, y: clampY(y + r), z: z + r });
  const found = [];
  for (const p of dim.getBlocks(volume, { includeTypes: ORE_TYPES }, true).getBlockLocationIterator())
    found.push({ p, d: (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 });
  found.sort((a, b) => a.d - b.d);

  // Cek sisi terbuka mulai dari yang terdekat, berhenti setelah GLOW_MAX
  const out = [];
  for (const { p } of found) {
    if (out.length >= GLOW_MAX) break;
    const name = GLOW_NAMES[oreIndex.get(safeBlock(dim, p)?.typeId)];
    if (!name) continue;
    const faces = [];
    for (const [a, b, d] of SIDES) {
      const n = safeBlock(dim, { x: p.x + a, y: p.y + b, z: p.z + d });
      if (!n || !(n.isAir || n.isLiquid || n.typeId.startsWith("minecraft:light_block"))) continue;
      const vars = new MolangVariableMap();
      // sedikit miring: arah tegak lurus persis tidak tergambar
      vars.setVector3("normal", { x: a + (b ? 0.001 : 0), y: b, z: d });
      faces.push({ vars, at: { x: p.x + 0.5 + a * 0.51, y: p.y + 0.5 + b * 0.51, z: p.z + 0.5 + d * 0.51 } });
    }
    if (faces.length) out.push({ particle: `srv:ore_${name}`, faces });
  }
  return out;
}

world.afterEvents.playerBreakBlock.subscribe(() => glowCache.clear());
world.afterEvents.playerLeave.subscribe(({ playerId }) => glowCache.delete(playerId));

system.runInterval(() => {
  const now = system.currentTick;
  for (const player of world.getAllPlayers()) {
    if (player.getDynamicProperty("srv:noglow")) continue;
    try {
      const { x, y, z } = player.location, dim = player.dimension.id;
      let c = glowCache.get(player.id);
      if (!c || c.dim !== dim || now - c.tick >= RESCAN_TICKS ||
          Math.abs(x - c.x) + Math.abs(y - c.y) + Math.abs(z - c.z) >= RESCAN_MOVE) {
        c = { dim, x, y, z, tick: now, ores: exposedOres(player) };
        glowCache.set(player.id, c);
      }
      for (const { particle, faces } of c.ores)
        for (const { at, vars } of faces) player.spawnParticle(particle, at, vars);
    } catch {}
  }
}, 20);

/* ---------- JAVA COMBAT: serangan area ---------- */
const DAMAGE = { wooden: 2, golden: 2, stone: 3, copper: 3, iron: 4, diamond: 4, netherite: 5 };
const SKIP = new Set(["minecraft:item", "minecraft:xp_orb", "minecraft:armor_stand", "minecraft:villager_v2", "minecraft:wandering_trader", "minecraft:player", "srv:grave"]);
// Jeda serang ala Java (tick; 20 tick = 1 detik)
const COOLDOWN = { sword: 12, axe: 20, mace: 33, trident: 18, spear: 20 };
const REACH = { sword: 3, axe: 2.5, mace: 2.5, trident: 3, spear: 3.5 };
const lastHit = new Map(); // player.id -> { tick, cd }

const weaponOf = (player) => {
  const item = player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand);
  const type = item?.typeId.match(/[:_](sword|axe|mace|trident|spear)$/)?.[1];
  return type ? { item, type } : undefined;
};

function chargeBar(player) {
  const h = lastHit.get(player.id);
  if (!h) return "";
  const ratio = (system.currentTick - h.tick) / h.cd;
  if (ratio >= 1.4) return ""; // hilang sebentar setelah penuh
  const n = Math.min(10, Math.floor(ratio * 10));
  return ratio >= 1 ? "§a⚔ ▮▮▮▮▮▮▮▮▮▮§r" : `§7⚔ ${"▮".repeat(n)}§8${"▮".repeat(10 - n)}§r`;
}

world.afterEvents.entityHitEntity.subscribe(({ damagingEntity: player, hitEntity: target }) => {
  if (player.typeId !== "minecraft:player" || !target?.isValid || SKIP.has(target.typeId) && target.typeId !== "minecraft:player") return;
  const weapon = weaponOf(player);
  if (!weapon) return;
  const { item, type } = weapon;
  const prev = lastHit.get(player.id);
  const now = system.currentTick;
  const charged = !prev || now - prev.tick >= prev.cd * 0.9;
  lastHit.set(player.id, { tick: now, cd: COOLDOWN[type] });
  if (!charged) return; // spam klik = tidak ada serangan area

  const center = target.location;
  const dim = player.dimension;
  const view = player.getViewDirection();

  // Lari + bar penuh = knockback ekstra, tanpa sapuan (seperti Java)
  if (player.isSprinting) {
    try { target.applyKnockback({ x: view.x * 1.2, z: view.z * 1.2 }, 0.35); } catch {}
    dim.playSound("item.trident.hit", center, { pitch: 0.8 });
    return;
  }
  // Lompat lalu jatuh = critical, tanpa sapuan
  if (!player.isOnGround && player.getVelocity().y < 0) {
    dim.spawnParticle("minecraft:critical_hit_emitter", { x: center.x, y: center.y + 1, z: center.z });
    return;
  }

  if (type === "axe") return; // di Java, axe tidak punya sapuan
  const material = item.typeId.replace("minecraft:", "").split("_")[0];
  const sharp = item.getComponent("minecraft:enchantable")?.getEnchantment("sharpness")?.level ?? 0;
  const damage = (DAMAGE[material] ?? 4) + Math.floor(sharp / 2);
  for (const e of dim.getEntities({ location: center, maxDistance: REACH[type] })) {
    if (e.id === target.id || e.id === player.id || SKIP.has(e.typeId)) continue;
    if (!e.getComponent("minecraft:health") || e.getComponent("minecraft:is_tamed")) continue;
    const dx = e.location.x - player.location.x, dz = e.location.z - player.location.z;
    const len = Math.hypot(dx, dz) || 1;
    if ((dx * view.x + dz * view.z) / len < 0) continue; // hanya yang di depan
    e.applyDamage(damage, { cause: EntityDamageCause.entityAttack, damagingEntity: player });
    try { e.applyKnockback({ x: (dx / len) * 0.4, z: (dz / len) * 0.4 }, 0.2); } catch {}
  }
  dim.spawnParticle("minecraft:critical_hit_emitter", { x: center.x, y: center.y + 1, z: center.z });
  dim.playSound("item.trident.throw", center, { pitch: 1.4 });
});

/* ---------- AXE ALA JAVA ---------- */
// Selisih damage axe Java - Bedrock
const AXE_BONUS = { wooden: 3, golden: 3, stone: 4, copper: 4, iron: 3, diamond: 2, netherite: 2 };

function boostAxe(ev) {
  const player = ev.damageSource.damagingEntity;
  if (ev.damageSource.cause !== "entityAttack" || player?.typeId !== "minecraft:player") return;
  const weapon = weaponOf(player);
  if (weapon?.type !== "axe") return;
  const prev = lastHit.get(player.id);
  if (prev && system.currentTick - prev.tick < prev.cd * 0.9) return; // spam = damage biasa
  const bonus = AXE_BONUS[weapon.item.typeId.replace("minecraft:", "").split("_")[0]] ?? 0;
  const crit = !player.isOnGround && !player.isSprinting && player.getVelocity().y < 0;
  ev.damage += bonus * (crit ? 1.5 : 1);
}

/* ---------- SATURATION ALA JAVA: regen cepat saat lapar penuh ---------- */
system.runInterval(() => {
  if (!world.gameRules.naturalRegeneration) return;
  for (const player of world.getAllPlayers()) {
    const health = player.getComponent("minecraft:health");
    const hunger = player.getComponent("minecraft:player.hunger");
    const saturation = player.getComponent("minecraft:player.saturation");
    if (!health || !hunger || !saturation) continue;
    const hp = health.currentValue, sat = saturation.currentValue;
    if (hp <= 0 || hp >= health.effectiveMax || hunger.currentValue < 20 || sat <= 0) continue;
    // Sama seperti Java: tiap 0,5 detik, maksimal 1 HP seharga 1,5 saturation
    const used = Math.min(sat, 1.5);
    health.setCurrentValue(Math.min(health.effectiveMax, hp + used / 1.5));
    saturation.setCurrentValue(sat - used);
  }
}, 10);

/* ---------- GRAVE + KOORDINAT KEMATIAN ---------- */
const newItems = new Map(); // id item -> tick muncul
world.afterEvents.entitySpawn.subscribe(({ entity }) => {
  if (entity.isValid && entity.typeId === "minecraft:item") newItems.set(entity.id, system.currentTick);
});
system.runInterval(() => {
  for (const [id, t] of newItems) if (system.currentTick - t > 40) newItems.delete(id);
}, 40);

const DIM_NAME = { "minecraft:overworld": "Overworld", "minecraft:nether": "Nether", "minecraft:the_end": "The End" };
const readDeath = (player) => {
  try { return JSON.parse(player.getDynamicProperty("srv:death") ?? "null"); } catch { return null; }
};
const deathText = (d) => `X ${d.x}  Y ${d.y}  Z ${d.z} (${DIM_NAME[d.dim]})`;

function showDeath(player) {
  const d = readDeath(player);
  if (d) deathUntil.set(player.id, system.currentTick + DEATH_SHOW_TICKS);
  player.sendMessage(d ? `Kematian terakhir: ${deathText(d)}` : "Belum ada data kematian.");
}

world.afterEvents.entityDie.subscribe(({ deadEntity }) => {
  if (deadEntity.typeId !== "minecraft:player") return;
  const player = deadEntity, dim = player.dimension, l = { ...player.location };
  const tick = system.currentTick;
  const y = Math.max(dim.heightRange.min + 1, Math.floor(l.y));
  const death = { x: Math.floor(l.x), y, z: Math.floor(l.z), dim: dim.id };
  player.setDynamicProperty("srv:death", JSON.stringify(death));
  player.sendMessage(`Kamu mati di ${deathText(death)}`);

  system.run(() => {
    const drops = dim.getEntities({ type: "minecraft:item", location: l, maxDistance: 8 })
      .filter((e) => (newItems.get(e.id) ?? -99) >= tick - 1);
    if (!drops.length) return;
    try {
      const grave = dim.spawnEntity("srv:grave", { x: death.x + 0.5, y, z: death.z + 0.5 });
      grave.nameTag = `Makam ${player.name}`;
      grave.setDynamicProperty("srv:owner", player.id);
      grave.setDynamicProperty("srv:death", JSON.stringify(death));
      const box = grave.getComponent("minecraft:inventory").container;
      for (const e of drops) {
        const item = e.getComponent("minecraft:item").itemStack;
        if (box.emptySlotsCount === 0) break;
        box.addItem(item);
        e.remove();
      }
    } catch (err) {
      console.warn("Grave gagal: " + err);
    }
  });
});

const ARMOR = { _helmet: EquipmentSlot.Head, _chestplate: EquipmentSlot.Chest, _leggings: EquipmentSlot.Legs, _boots: EquipmentSlot.Feet };

function openGrave(player, grave) {
  if (!grave.isValid) return;
  if (grave.getDynamicProperty("srv:owner") !== player.id) return player.sendMessage("Ini bukan makammu.");
  const box = grave.getComponent("minecraft:inventory").container;
  const inv = player.getComponent("minecraft:inventory").container;
  const eq = player.getComponent("minecraft:equippable");
  let left = 0;
  for (let i = 0; i < box.size; i++) {
    const item = box.getItem(i);
    if (!item) continue;
    const armor = Object.keys(ARMOR).find((s) => item.typeId.endsWith(s));
    if (armor && !eq.getEquipment(ARMOR[armor])) {
      eq.setEquipment(ARMOR[armor], item);
      box.setItem(i, undefined);
      continue;
    }
    const rest = inv.addItem(item);
    box.setItem(i, rest);
    if (rest) left++;
  }
  if (left) return player.sendMessage("Inventory penuh, sisanya masih di makam.");
  // Hapus penunjuk hanya kalau ini makam terbaru
  if (grave.getDynamicProperty("srv:death") === player.getDynamicProperty("srv:death"))
    player.setDynamicProperty("srv:death", undefined);
  grave.remove();
  player.sendMessage("Semua barang sudah diambil.");
}

world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
  if (ev.target.typeId !== "srv:grave") return;
  ev.cancel = true;
  const { player, target } = ev;
  system.run(() => openGrave(player, target));
});
world.afterEvents.entityHitEntity.subscribe(({ damagingEntity, hitEntity }) => {
  if (damagingEntity.typeId === "minecraft:player" && hitEntity?.isValid && hitEntity.typeId === "srv:grave")
    openGrave(damagingEntity, hitEntity);
});

const GROW = {
  ...CROPS,
  "minecraft:melon_stem": { state: "growth", max: 7 },
  "minecraft:pumpkin_stem": { state: "growth", max: 7 },
  "minecraft:sweet_berry_bush": { state: "growth", max: 3 },
  "minecraft:cocoa": { state: "age", max: 2 },
};
function cropInfo(player) {
  try {
    const b = player.getBlockFromViewDirection({ maxDistance: 6, includePassableBlocks: true })?.block;
    const c = b && GROW[b.typeId];
    if (!c) return "";
    const pct = Math.min(100, Math.round(b.permutation.getState(c.state) / c.max * 100));
    const name = b.typeId.replace("minecraft:", "").replace(/_/g, " ");
    return pct >= 100 ? `§a${name}: siap panen§r` : `§e${name}: ${pct}%§r`;
  } catch { return ""; }
}

// Penunjuk arah makam: hanya beberapa detik setelah respawn
const DEATH_SHOW_TICKS = 10 * 20;
const deathUntil = new Map(); // player.id -> tick berakhir
world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
  if (!initialSpawn) deathUntil.set(player.id, system.currentTick + DEATH_SHOW_TICKS);
});
const ARROWS = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"];
system.runInterval(() => {
  for (const player of world.getAllPlayers()) {
    if (player.getComponent("minecraft:health")?.currentValue <= 0) continue;
    let bar = chargeBar(player);
    const held = player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand);
    if (player.isSneaking && toolKind(held))
      bar = `${bar ? bar + "\n" : ""}§bShapeMiner: ${SHAPES[shapeOf(player)]} §7(tap blok = ganti)§r`;
    if (player.isSneaking) {
      const info = cropInfo(player);
      if (info) bar = `${bar ? bar + "\n" : ""}${info}`;
    }
    const d = system.currentTick < (deathUntil.get(player.id) ?? 0) ? readDeath(player) : null;
    if (!d) {
      if (bar) player.onScreenDisplay.setActionBar(bar);
      continue;
    }
    let hint = "";
    if (d.dim === player.dimension.id) {
      const dx = d.x + 0.5 - player.location.x, dz = d.z + 0.5 - player.location.z;
      const angle = Math.atan2(-dx, dz) * 180 / Math.PI - player.getRotation().y;
      hint = `  ${ARROWS[((Math.round(angle / 45) % 8) + 8) % 8]} ${Math.round(Math.hypot(dx, dz))} blok`;
    }
    player.onScreenDisplay.setActionBar(`${bar ? bar + "\n" : ""}Makam: ${deathText(d)}${hint}`);
  }
}, 2);
