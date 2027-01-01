import { world, system, EquipmentSlot, CommandPermissionLevel, CustomCommandStatus } from "@minecraft/server";

const R = 16; // peta 33x33
const ZOOMS = [1, 2, 4, 0]; // blok per titik, 0 = mati
const ZOOM_NAME = ["Dekat (33 blok)", "Sedang (66 blok)", "Jauh (132 blok)", "Mati"];
const ARROWS = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"];
const glyph = (n) => String.fromCharCode(0xe700 + n);
const SIZE = R * 2 + 1;
const COLORS = 38; // tiap warna punya 5 tingkat terang
const MOB = 0xc0, PLAYER = 0xc1, DEATH = 0xc2, WAYPOINT = 0xc3, EDGE = 0xc4;
const VOID = 0, WALL = 1, OTHER = 37;

const RULES = [
  [/water|bubble|kelp|seagrass/, 2],
  [/lava|magma/, 3],
  [/cherry_leaves/, 4],
  [/spruce_leaves/, 5],
  [/birch_leaves/, 6],
  [/jungle_leaves|dark_oak_leaves|mangrove/, 7],
  [/leaves|vine/, 8],
  [/warped/, 9],
  [/crimson|nether_wart/, 10],
  [/snow|powder/, 11],
  [/ice/, 12],
  [/end_stone|end_brick/, 13],
  [/purpur|chorus/, 14],
  [/obsidian|portal/, 15],
  [/amethyst|mycelium/, 16],
  [/soul_/, 17],
  [/netherrack|nether_/, 18],
  [/basalt|blackstone/, 19],
  [/deepslate|bedrock/, 20],
  [/red_sand|terracotta/, 21],
  [/sandstone|sand$|:sand/, 22],
  [/gravel/, 23],
  [/clay/, 24],
  [/grass_block|:moss/, 25],
  [/short_grass|tall_grass|fern|sapling|flower|poppy|dandelion/, 26],
  [/pumpkin|melon/, 27],
  [/wheat|hay|carrot|potato|beetroot/, 28],
  [/farmland|path/, 29],
  [/dirt|podzol|mud/, 30],
  [/log|wood|stem/, 31],
  [/planks|fence|stairs|slab|door|chest|crafting|barrel/, 32],
  [/diorite|calcite|quartz/, 33],
  [/granite/, 34],
  [/andesite|tuff/, 35],
  [/stone|_ore|cobble/, 36],
];
const cache = new Map(); // typeId -> warna
function colorOf(id) {
  let c = cache.get(id);
  if (c === undefined) {
    c = RULES.find(([re]) => re.test(id))?.[1] ?? OTHER;
    cache.set(id, c);
  }
  return c;
}
const isEmpty = (b) => b.isAir || b.typeId.startsWith("minecraft:light_block");
const isWater = (b) => b.typeId.endsWith(":water") || b.typeId === "minecraft:flowing_water";
const get = (dim, p) => { try { return dim.getBlock(p); } catch { return undefined; } };
const top = (dim, x, z) => { try { return dim.getTopmostBlock({ x, z }); } catch { return undefined; } };
const DOWN = { x: 0, y: -1, z: 0 };
// Raycast ke bawah supaya air ikut terbaca (getTopmostBlock bisa melewati air)
function surface(dim, x, z) {
  const { min, max } = dim.heightRange;
  try {
    return dim.getBlockFromRay({ x: x + 0.5, y: max - 0.1, z: z + 0.5 }, DOWN,
      { maxDistance: max - min, includeLiquidBlocks: true, includePassableBlocks: true })?.block;
  } catch { return undefined; }
}

// Hasil: [warna, tinggi, kedalaman air]
function column(dim, x, z, py, slice) {
  const { min, max } = dim.heightRange;
  let b, y;
  if (slice) {
    const head = get(dim, { x, y: Math.min(max - 1, py + 1), z });
    if (!head) return [VOID];
    if (!isEmpty(head) && !head.isLiquid) return [WALL];
    y = Math.min(max - 1, py);
    for (let i = 0; i < 16 && y >= min; i++, y--) {
      const c = get(dim, { x, y, z });
      if (!c) return [VOID];
      if (!isEmpty(c)) { b = c; break; }
    }
  } else {
    b = surface(dim, x, z);
    if (b && b.typeId.startsWith("minecraft:light_block")) b = top(dim, x, z);
    y = b?.location.y;
  }
  if (!b) return [VOID];
  let depth = 0;
  if (isWater(b)) {
    depth = 1;
    while (depth < 8) {
      const under = get(dim, { x, y: y - depth, z });
      if (!under || !isWater(under)) break;
      depth++;
    }
  }
  return [colorOf(b.typeId), y, depth];
}

// null = chunk belum dimuat
function safeColumn(dim, x, z, py, slice) {
  try { return column(dim, x, z, py, slice); } catch { return null; }
}

const columns = new Map(); // hasil per kolom, dipakai ulang beberapa detik
function* scan(dim, zoom, px, py, pz, slice, out) {
  const grid = [];
  let fresh = 0;
  for (let j = -R - 1; j <= R; j++)
    for (let i = -R - 1; i <= R; i++) {
      const x = px + i * zoom, z = pz + j * zoom;
      const k = `${dim.id},${x},${z},${slice ? py : ""}`;
      let c = columns.get(k);
      if (!c || system.currentTick - c.t > 100) {
        const v = safeColumn(dim, x, z, py, slice);
        c = { v: v ?? [VOID], t: system.currentTick };
        if (columns.size > 20000) columns.clear();
        if (v) columns.set(k, c);
        if (++fresh % 60 === 0) yield;
      }
      grid.push(c.v);
    }
  const W = SIZE + 1;
  for (let j = 1; j < W; j++)
    for (let i = 1; i < W; i++) {
      const [color, y, depth] = grid[j * W + i];
      let shade = 2;
      if (depth) shade = depth <= 2 ? 3 : depth <= 5 ? 2 : 1;
      else if (y !== undefined) {
        const north = grid[(j - 1) * W + i][1] ?? y, west = grid[j * W + i - 1][1] ?? y;
        const slope = (y - north) + (y - west) * 0.5;
        shade = slope >= 2 ? 4 : slope > 0 ? 3 : slope <= -2 ? 0 : slope < 0 ? 1 : 2;
      }
      out.push(color === VOID ? VOID : shade * COLORS + color);
    }
}

const HOSTILE = /zombie|skeleton|creeper|spider|enderman|witch|blaze|ghast|slime|magma_cube|phantom|drowned|husk|stray|pillager|vindicator|evocation|ravager|vex|guardian|shulker|silverfish|endermite|hoglin|zoglin|piglin_brute|warden|wither|dragon|breeze|bogged|creaking/;
const SKIP = ["minecraft:item", "minecraft:xp_orb", "minecraft:armor_stand", "minecraft:arrow", "srv:grave"];

const readDeath = (player) => {
  try { return JSON.parse(player.getDynamicProperty("srv:death") ?? "null"); } catch { return null; }
};
// Sudut dunia (dx, dz) relatif arah hadap pemain -> panah
const arrowTo = (dx, dz, yaw) =>
  ARROWS[((Math.round((Math.atan2(-dx, dz) * 180 / Math.PI - yaw) / 45) % 8) + 8) % 8];
const readWp = (player) => {
  try { return JSON.parse(player.getDynamicProperty("srv:wp") ?? "[]"); } catch { return []; }
};
const pad = (n) => String(n).padStart(2, "0");

// Sisa & maksimum durability; null kalau slot kosong atau gagal dibaca
function durabilityOf(eq, slot) {
  try {
    const item = eq?.getEquipment(slot); // referensi item dipegang selama komponennya dibaca
    const d = item?.getComponent("minecraft:durability");
    if (!d) return null;
    const max = d.maxDurability;
    return { left: max - d.damage, max };
  } catch { return null; }
}

function infoText(player, px, py, pz, slice, danger) {
  const dim = player.dimension.id;
  const yaw = player.getRotation().y;
  const lost = dim !== "minecraft:overworld";
  let clock, compass, dial, needle;
  if (lost) {
    // Seperti Minecraft: jam dan kompas berputar acak di Nether & The End
    const spin = Math.floor(system.currentTick / 5);
    dial = (spin * 5) % 16;
    needle = (spin * 7 + Math.floor(Math.random() * 5)) % 16;
    clock = `§c${pad((spin * 7) % 24)}:${pad((spin * 13) % 60)} ???§r`;
    compass = "§c???§r";
  } else {
    const t = world.getTimeOfDay();
    dial = Math.floor(((t + 18000) % 24000) / 1500);
    const night = t >= 13000 && t < 23000;
    clock = `${night ? "§9" : "§e"}${pad(Math.floor(t / 1000 + 6) % 24)}:${pad(Math.floor((t % 1000) * 0.06))} ${night ? "Malam" : "Siang"}§r H${world.getDay()}`;
    const s = world.getDefaultSpawnLocation();
    const dx = s.x - px, dz = s.z - pz;
    compass = `Spawn ${Math.round(Math.hypot(dx, dz))}`;
    const rel = Math.atan2(-dx, dz) * 180 / Math.PI - yaw;
    needle = ((Math.round(rel / 22.5) % 16) + 16) % 16;
  }
  const facing = ["Selatan", "Barat", "Utara", "Timur"][((Math.round(yaw / 90) % 4) + 4) % 4];
  const lines = [clock, compass, `${px} ${py} ${pz} ${facing}`];
  if (dim === "minecraft:overworld") lines.push(`§7Nether: ${Math.floor(px / 8)} ${Math.floor(pz / 8)}§r`);
  if (dim === "minecraft:nether") lines.push(`§7Overworld: ${px * 8} ${pz * 8}§r`);
  if (slice && dim === "minecraft:overworld") lines.push("§7Mode gua§r");
  if (danger) lines.push(`§cMusuh dekat: ${danger}§r`);
  const eq = player.getComponent("minecraft:equippable");
  const tool = durabilityOf(eq, EquipmentSlot.Mainhand);
  if (tool && tool.left <= tool.max * 0.1) lines.push(`§6Alat hampir rusak: ${tool.left}§r`);
  let near;
  for (const w of readWp(player)) {
    if (w.dim !== dim) continue;
    const d = Math.hypot(w.x - px, w.z - pz);
    if (!near || d < near.d) near = { ...w, d };
  }
  if (near) lines.push(`§a${arrowTo(near.x - px, near.z - pz, yaw)} ${near.n} ${Math.round(near.d)}§r`);
  return { icons: `@k${needle}.@j${dial}.`, text: lines.join("\n") };
}

// Armor (kiri; angka muncul saat jongkok)
const ARMOR_SLOTS = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet];
function hudText(player) {
  const eq = player.getComponent("minecraft:equippable");
  const rows = [];
  let marks = "";
  ARMOR_SLOTS.forEach((slot, i) => {
    const id = eq?.getEquipment(slot)?.typeId.replace("minecraft:", "");
    const d = durabilityOf(eq, slot);
    if (!id || !d) return rows.push(" ");
    const mat = id === "elytra" ? id : id.split("_")[0].replace("golden", "gold");
    marks += `@${i}${mat}.`;
    const ratio = d.left / d.max;
    const color = ratio > 0.5 ? "§a" : ratio > 0.2 ? "§e" : "§c";
    const n = Math.ceil(ratio * 5);
    rows.push(player.isSneaking ? `${color}${d.left}/${d.max}§r` : `${color}${"|".repeat(n)}§8${"|".repeat(5 - n)}§r`);
  });
  return { armor: rows.join("\n"), marks };
}

function compose(player, zoom, px, py, pz, slice, cells) {
  const l = player.location, dim = player.dimension;
  const mark = (x, z, g, big, clamp) => {
    let i = Math.round((x - px - 0.5) / zoom), j = Math.round((z - pz - 0.5) / zoom);
    if (clamp) { i = Math.max(-R, Math.min(R - 1, i)); j = Math.max(-R, Math.min(R - 1, j)); }
    const n = big ? 2 : 1;
    for (let a = 0; a < n; a++)
      for (let b = 0; b < n; b++)
        if (Math.abs(i + a) <= R && Math.abs(j + b) <= R) cells[(j + b + R) * SIZE + i + a + R] = g;
  };

  let danger = 0;
  for (const e of dim.getEntities({ location: l, maxDistance: R * zoom * 1.5 + 16, excludeTypes: SKIP })) {
    try {
      if (e.id === player.id || !e.getComponent("minecraft:health")) continue;
      const p = e.location, dy = Math.abs(p.y - l.y);
      if (dy > 32) continue;
      mark(p.x, p.z, e.typeId === "minecraft:player" ? PLAYER : MOB, true);
      if (dy < 8 && Math.hypot(p.x - l.x, p.z - l.z) < 16 && HOSTILE.test(e.typeId)) danger++;
    } catch {}
  }
  for (const w of readWp(player)) if (w.dim === dim.id) mark(w.x + 0.5, w.z + 0.5, WAYPOINT, true, true);
  const death = readDeath(player);
  if (death?.dim === dim.id) mark(death.x + 0.5, death.z + 0.5, DEATH, true, true);

  const heading = ((Math.round((player.getRotation().y + 180) / 45) % 8) + 8) % 8;
  const rows = [];
  for (let j = 0; j < SIZE; j++) rows.push(cells.slice(j * SIZE, (j + 1) * SIZE).map(glyph).join(""));
  const info = infoText(player, px, py, pz, slice, danger);
  info.icons += `@a${heading}.`;
  return { map: rows.join("\n"), info };
}

const busy = new Set();
function* render(player, zoom) {
  try {
    const l = player.location, dim = player.dimension;
    const px = Math.floor(l.x), py = Math.floor(l.y + 0.2), pz = Math.floor(l.z);
    // Nether selalu mode irisan; Overworld jadi mode gua kalau tertutup jauh di atas
    const slice = dim.id === "minecraft:nether" ||
      (dim.id === "minecraft:overworld" && (top(dim, px, pz)?.location.y ?? py) > py + 8);
    const cells = [];
    yield* scan(dim, zoom, px, py, pz, slice, cells);
    if (!player.isValid || ZOOMS[zoomOf(player)] !== zoom || player.dimension.id !== dim.id) return;
    const { map, info } = compose(player, zoom, px, py, pz, slice, cells);
    const later = (delay, key, text) => system.runTimeout(() => {
      if (player.isValid && ZOOMS[zoomOf(player)]) show(player, key, text);
    }, delay);
    show(player, "srvmap:", map);
    later(2, "srvinf:", info.text);
    const hud = hudText(player);
    later(4, "srvico:", info.icons + hud.marks);
    system.runTimeout(() => { if (player.isValid) show(player, "srvarm:", hud.armor); }, 8);
  } catch (err) {
    console.warn("Minimap: " + err);
    if (!reported.has(player.id)) { reported.add(player.id); player.sendMessage("§cMinimap error: " + err); }
  } finally {
    busy.delete(player.id);
  }
}

const show = (player, key, text) =>
  player.onScreenDisplay.setTitle(key + text, { fadeInDuration: 0, stayDuration: 0, fadeOutDuration: 0 });
const zoomOf = (player) => player.getDynamicProperty("srv:mapzoom") ?? 0;

const reported = new Set();

function showHudOnly(player) {
  const l = player.location;
  const info = infoText(player, Math.floor(l.x), Math.floor(l.y), Math.floor(l.z), false, 0);
  const hud = hudText(player);
  show(player, "srvico:", info.icons + hud.marks);
  system.runTimeout(() => { if (player.isValid) show(player, "srvarm:", hud.armor); }, 4);
}
system.runInterval(() => {
  for (const player of world.getAllPlayers()) {
    const zoom = ZOOMS[zoomOf(player)];
    if (busy.has(player.id)) continue;
    if (!zoom) { try { showHudOnly(player); } catch {} continue; } // minimap mati: HUD tetap jalan
    busy.add(player.id);
    system.runJob(render(player, zoom));
  }
}, 12);

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
  customCommandRegistry.registerCommand(
    { name: "srv:map", description: "Ganti zoom / matikan minimap", permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false },
    (origin) => {
      const player = origin.sourceEntity;
      if (player?.typeId === "minecraft:player") system.run(() => {
        const next = (zoomOf(player) + 1) % ZOOMS.length;
        player.setDynamicProperty("srv:mapzoom", next);
        columns.clear();
        if (!ZOOMS[next]) {
          show(player, "srvmap:", "");
          system.runTimeout(() => show(player, "srvinf:", ""), 2);
        }
        player.sendMessage(`Minimap: ${ZOOM_NAME[next]}`);
      });
      return { status: CustomCommandStatus.Success };
    }
  );
});

// Koordinat & hari di atas hotbar dibaca HUD langsung dari game, jadi dua aturan ini harus aktif
// Cukup sekali per world, supaya pilihan pemilik world tidak ditimpa
system.run(() => {
  if (world.getDynamicProperty("srv:rules")) return;
  world.setDynamicProperty("srv:rules", true);
  for (const rule of ["showCoordinates", "showDaysPlayed"])
    try { world.gameRules[rule] = true; } catch (err) { console.warn(rule + ": " + err); }
});
