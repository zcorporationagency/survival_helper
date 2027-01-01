import { world, system } from "@minecraft/server";

const TAG = "srv:hpbar";
const SHOW = 100; // lama tampil (tick), 100 = 5 detik
const SKIP = new Set(["minecraft:player", "minecraft:armor_stand", "srv:grave", TAG]);
const bars = new Map(); // id mob -> { mob, tag, until, text }

const above = (mob) => { const h = mob.getHeadLocation(); return { x: h.x, y: h.y + 0.6, z: h.z }; };

function remove(id) {
  try { const b = bars.get(id); if (b?.tag.isValid) b.tag.remove(); } catch {}
  bars.delete(id);
}

// nama dari name tag kalau ada, kalau tidak dari jenis mob-nya
const mobName = (mob) => mob.nameTag || mob.typeId.split(":")[1]
  .replace(/_v\d+$/, "").split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

function update(b) {
  const name = mobName(b.mob);
  if (b.tag.nameTag !== name) b.tag.nameTag = name;
  const hp = b.mob.getComponent("minecraft:health");
  const cur = Math.min(9999, Math.max(0, Math.ceil(hp.currentValue)));
  const max = Math.min(9999, Math.max(1, Math.ceil(hp.effectiveMax)));
  const text = `${cur}/${max}`;
  if (text === b.text) return;
  const c = String(cur).split("").reverse(), m = String(max).split(""); // c0 = satuan
  b.tag.setProperty("srv:cl", c.length);
  b.tag.setProperty("srv:ml", m.length);
  b.tag.setProperty("srv:col", cur / max > 0.5 ? 0 : cur / max > 0.2 ? 1 : 2); // hijau, oranye, merah
  for (let i = 0; i < 4; i++) {
    b.tag.setProperty(`srv:c${i}`, Number(c[i] ?? 0));
    b.tag.setProperty(`srv:m${i}`, Number(m[i] ?? 0));
  }
  b.text = text;
}

world.afterEvents.entityHurt.subscribe(({ hurtEntity: mob, damageSource }) => {
  try {
    if (damageSource.damagingEntity?.typeId !== "minecraft:player") return;
    if (!mob.isValid || SKIP.has(mob.typeId) || !mob.getComponent("minecraft:health")) return;
    let b = bars.get(mob.id);
    if (!b?.tag.isValid) {
      b = { mob, tag: mob.dimension.spawnEntity(TAG, above(mob)) };
      bars.set(mob.id, b);
    }
    b.until = system.currentTick + SHOW;
    update(b);
  } catch (err) { console.warn("HealthBar: " + err); }
});

system.runInterval(() => {
  for (const [id, b] of bars) {
    try {
      if (b.mob.isValid && b.tag.isValid && system.currentTick < b.until &&
          b.mob.getComponent("minecraft:health").currentValue > 0) {
        b.tag.teleport(above(b.mob), { dimension: b.mob.dimension });
        update(b);
        continue;
      }
    } catch {}
    remove(id);
  }
}, 1);

// Bersihkan bar yang tertinggal
function clean(e) {
  try {
    if (e.typeId === TAG && ![...bars.values()].some((b) => b.tag.id === e.id)) e.remove();
  } catch {}
}
world.afterEvents.entityLoad.subscribe(({ entity }) => clean(entity));
system.run(() => {
  for (const d of ["overworld", "nether", "the_end"])
    for (const e of world.getDimension(d).getEntities({ type: TAG })) clean(e);
});
