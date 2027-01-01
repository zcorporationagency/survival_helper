import { world, system } from "@minecraft/server";

const get = (dim, p) => { try { return dim.getBlock(p); } catch { return undefined; } };
const SIDE4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/* ---------- DOUBLE DOOR ---------- */
const isDoor = (b) => !!b && /_door$/.test(b.typeId) && !/trapdoor|iron_door/.test(b.typeId);
function halves(b) {
  const upper = b.permutation.getState("upper_block_bit");
  const other = get(b.dimension, { x: b.x, y: b.y + (upper ? -1 : 1), z: b.z });
  if (!isDoor(other)) return;
  return upper ? [other, b] : [b, other]; // [bawah, atas]
}
function syncDoor(dim, pos) {
  const b = get(dim, pos);
  const a = isDoor(b) && halves(b);
  if (!a) return;
  const open = a[0].permutation.getState("open_bit");
  const facing = a[0].permutation.getState("minecraft:cardinal_direction");
  const hinge = a[1].permutation.getState("door_hinge_bit");
  for (const [x, z] of SIDE4) {
    const n = get(dim, { x: a[0].x + x, y: a[0].y, z: a[0].z + z });
    const o = isDoor(n) && halves(n);
    if (!o || o[0].permutation.getState("minecraft:cardinal_direction") !== facing) continue;
    if (o[1].permutation.getState("door_hinge_bit") === hinge) continue;
    for (const half of o) half.setPermutation(half.permutation.withState("open_bit", open));
    return;
  }
}

/* ---------- GABUNG STACK DI CHEST ---------- */
function mergeChest(dim, pos) {
  const box = get(dim, pos)?.getComponent("minecraft:inventory")?.container;
  if (!box) return;
  for (let i = 0; i < box.size; i++) {
    const a = box.getItem(i);
    if (!a || a.amount >= a.maxAmount) continue;
    let changed = false;
    for (let j = i + 1; j < box.size && a.amount < a.maxAmount; j++) {
      const b = box.getItem(j);
      if (!b || !a.isStackableWith(b)) continue;
      const n = Math.min(a.maxAmount - a.amount, b.amount);
      a.amount += n;
      changed = true;
      if (n === b.amount) box.setItem(j, undefined);
      else { b.amount -= n; box.setItem(j, b); }
    }
    if (changed) box.setItem(i, a);
  }
}

world.beforeEvents.playerInteractWithBlock.subscribe(({ player, block, itemStack, isFirstEvent }) => {
  if (!isFirstEvent || (player.isSneaking && itemStack)) return;
  const dim = block.dimension, pos = block.location;
  if (isDoor(block)) system.runTimeout(() => syncDoor(dim, pos), 1);
  else if (/chest|barrel|shulker_box/.test(block.typeId) && !block.typeId.includes("ender"))
    system.runTimeout(() => { try { mergeChest(dim, pos); } catch {} }, 2); // tunggu loot struktur terisi
});
