import { world, system, EquipmentSlot, ItemLockMode, CommandPermissionLevel, CustomCommandStatus, CustomCommandParamType } from "@minecraft/server";

const MAX_WP = 10;
const invOf = (p) => p.getComponent("minecraft:inventory").container;
const readWp = (p) => { try { return JSON.parse(p.getDynamicProperty("srv:wp") ?? "[]"); } catch { return []; } };
const saveWp = (p, list) => p.setDynamicProperty("srv:wp", JSON.stringify(list));

/* ---------- WAYPOINT ---------- */
function addWp(player, name) {
  name = name.replace(/§./g, "").slice(0, 16);
  const list = readWp(player).filter((w) => w.n !== name);
  if (list.length >= MAX_WP) return player.sendMessage(`Maksimal ${MAX_WP} waypoint.`);
  const l = player.location;
  list.push({ n: name, x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z), dim: player.dimension.id });
  saveWp(player, list);
  player.sendMessage(`Waypoint "${name}" disimpan.`);
}
function delWp(player, name) {
  name = name.replace(/§./g, "").slice(0, 16);
  const list = readWp(player), rest = list.filter((w) => w.n !== name);
  saveWp(player, rest);
  player.sendMessage(list.length === rest.length ? `Waypoint "${name}" tidak ada.` : `Waypoint "${name}" dihapus.`);
}
function listWp(player) {
  const list = readWp(player);
  player.sendMessage(list.length
    ? list.map((w) => `${w.n}: ${w.x} ${w.y} ${w.z} (${w.dim.replace("minecraft:", "")})`).join("\n")
    : "Belum ada waypoint. Pakai /srv:wpadd <nama>");
}

/* ---------- SORT: chest yang dibidik, kalau tidak ada inventory (tanpa hotbar) ---------- */
function sort(player) {
  let box, start = 0;
  try { box = player.getBlockFromViewDirection({ maxDistance: 6 })?.block.getComponent("minecraft:inventory")?.container; } catch {}
  // Hanya wadah penyimpanan, furnace/brewing stand punya slot khusus
  const id = player.getBlockFromViewDirection({ maxDistance: 6 })?.block.typeId ?? "";
  const chest = box && /chest|barrel|shulker_box/.test(id);
  if (!chest) { box = invOf(player); start = 9; }

  const slots = [], items = [];
  for (let i = start; i < box.size; i++) {
    const item = box.getItem(i);
    if (item && item.lockMode !== ItemLockMode.none) continue; // item terkunci tetap di tempat
    slots.push(i);
    if (!item) continue;
    for (const other of items) {
      if (!item.amount) break;
      if (other.amount >= other.maxAmount || !other.isStackableWith(item)) continue;
      const moved = Math.min(other.maxAmount - other.amount, item.amount);
      other.amount += moved;
      if (moved === item.amount) { item.moved = true; break; }
      item.amount -= moved;
    }
    if (!item.moved) items.push(item);
  }
  items.sort((a, b) => a.typeId.localeCompare(b.typeId) || b.amount - a.amount);
  slots.forEach((slot, i) => box.setItem(slot, items[i]));
  player.sendMessage(chest ? "Chest dirapikan." : "Inventory dirapikan.");
  player.playSound("random.orb");
}

/* ---------- AUTO REFILL ---------- */
function refill(player, slot, typeId) {
  system.runTimeout(() => {
    if (!player.isValid || player.selectedSlotIndex !== slot) return;
    const inv = invOf(player);
    if (inv.getItem(slot)) return;
    const kind = typeId.match(/_(pickaxe|axe|shovel|hoe|sword)$/)?.[0];
    let found = -1;
    for (let i = 0; i < inv.size; i++) {
      const id = inv.getItem(i)?.typeId;
      if (id === typeId) { found = i; break; }
      if (found < 0 && kind && id?.endsWith(kind)) found = i;
    }
    if (found >= 0) inv.moveItem(found, slot, inv);
  }, 1);
}
const held = (p) => p.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand);

world.beforeEvents.playerInteractWithBlock.subscribe(({ player, itemStack }) => {
  if (itemStack) refill(player, player.selectedSlotIndex, itemStack.typeId);
});
world.afterEvents.itemCompleteUse.subscribe(({ source, itemStack }) => refill(source, source.selectedSlotIndex, itemStack.typeId));
world.afterEvents.playerBreakBlock.subscribe(({ player, itemStackBeforeBreak: before, itemStackAfterBreak: after }) => {
  if (before && !after) refill(player, player.selectedSlotIndex, before.typeId);
});
world.afterEvents.entityHitEntity.subscribe(({ damagingEntity: p }) => {
  if (p.typeId !== "minecraft:player") return;
  const item = held(p);
  if (item) refill(p, p.selectedSlotIndex, item.typeId);
});

/* ---------- MAGNET ITEM ---------- */
const born = new Map(); // id item -> tick muncul
world.afterEvents.entitySpawn.subscribe(({ entity }) => {
  if (entity.isValid && entity.typeId === "minecraft:item") born.set(entity.id, system.currentTick);
});
function toggleMagnet(player) {
  const on = !player.getDynamicProperty("srv:magnet");
  player.setDynamicProperty("srv:magnet", on);
  player.sendMessage(on ? "Magnet item: NYALA" : "Magnet item: MATI");
}
system.runInterval(() => {
  for (const [id, t] of born) if (system.currentTick - t > 60) born.delete(id);
  for (const player of world.getAllPlayers()) {
    try {
      if (!player.getDynamicProperty("srv:magnet") || player.isSneaking) continue;
      if (player.getComponent("minecraft:health")?.currentValue <= 0) continue;
      const inv = invOf(player);
      const full = !inv.emptySlotsCount;
      // Inventory penuh: kumpulkan stack yang masih bisa diisi
      const partial = [];
      if (full) for (let i = 0; i < inv.size; i++) {
        const s = inv.getItem(i);
        if (s && s.amount < s.maxAmount) partial.push(s);
      }
      if (full && !partial.length) continue;
      for (const e of player.dimension.getEntities({ type: "minecraft:item", location: player.location, maxDistance: 7 })) {
        if (system.currentTick - (born.get(e.id) ?? -999) < 40) continue; // baru dibuang/jatuh
        if (full) {
          const stack = e.getComponent("minecraft:item")?.itemStack;
          if (!stack || !partial.some((s) => s.isStackableWith(stack))) continue;
        }
        e.teleport(player.location);
      }
    } catch {}
  }
}, 5);

/* ---------- COMMAND ---------- */
system.beforeEvents.startup.subscribe(({ customCommandRegistry: reg }) => {
  const cmd = (name, description, run, param) => reg.registerCommand(
    {
      name, description, permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false,
      ...(param && { mandatoryParameters: [{ name: param, type: CustomCommandParamType.String }] }),
    },
    (origin, arg) => {
      const player = origin.sourceEntity;
      if (player?.typeId === "minecraft:player") system.run(() => run(player, arg));
      return { status: CustomCommandStatus.Success };
    }
  );
  cmd("srv:wpadd", "Simpan waypoint di posisimu", addWp, "nama");
  cmd("srv:wpdel", "Hapus waypoint", delWp, "nama");
  cmd("srv:wplist", "Daftar waypoint", listWp);
  cmd("srv:sort", "Rapikan chest yang dibidik / inventory", sort);
  cmd("srv:magnet", "Nyalakan/matikan magnet item", toggleMagnet);
});
