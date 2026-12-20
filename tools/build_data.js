// Merges data/raw/*.json into assets/data/entries.json (compact arrays).
// Dedupes ids and names across categories and removes every em/en dash from text.
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const RAW = path.join(ROOT, "data", "raw");
const OUT = path.join(ROOT, "assets", "data");
fs.mkdirSync(OUT, { recursive: true });

const ACTS = ["hammer", "chisel", "saw", "plane", "knead", "stir", "pour", "dig", "plant", "harvest", "chop", "weave", "spin", "sew", "paint", "write", "read", "play_string", "play_wind", "play_drum", "sing", "dance", "teach", "care", "examine", "carry", "sweep", "fish", "row", "pull", "wheel", "cook", "pray", "talk", "tend_animal", "polish", "measure", "lift", "juggle", "hug"];
const STATIONS = ["forge", "kiln", "brick_yard", "pottery_wheel", "loom", "spinning_wheel", "workbench", "sawhorse", "lathe", "easel", "desk", "lectern", "stage", "music_stand", "piano", "drums", "bread_oven", "cauldron", "kitchen", "market_stall", "garden_plot", "crop_field", "orchard", "vineyard", "beehive", "well", "dock", "net_rack", "boat", "animal_pen", "stable", "coop", "kennel", "care_bed", "massage_table", "barber_chair", "shrine", "campfire", "stone_block", "scaffold", "roof_frame", "dye_vats", "tanning_rack", "glass_furnace", "barrels", "bookshelf", "printing_press", "chalkboard", "bench", "cradle", "tent", "telescope", "dig_site", "watchtower", "fire_bell", "lifeguard_tower", "cheese_press", "butcher_block", "smokehouse", "tea_table", "jeweler_bench", "clock_bench", "cobbler_bench", "sewing_table", "dress_form", "rope_walk", "mill", "wagon", "sign_post", "fountain", "gym_mat", "playground", "well_pump", "tool_rack", "flower_bed", "statue"];
const CATS = ["earth", "fire", "wood", "fiber", "clay", "food", "land", "water", "care", "teach", "stage", "art", "spirit", "guard", "repair", "beast", "wild", "moment", "body", "heritage", "play", "field", "service", "sound"];
const BIOMES = ["plains", "river", "coast", "forest", "mountain", "hills", "farmland", "town", "desert", "snow", "meadow", "any"];

// em dash / en dash / horizontal bar -> natural punctuation
function clean(s) {
  if (typeof s !== "string") return "";
  return s
    .replace(/\s*[—―]\s*/g, ", ")
    .replace(/(\d)\s*–\s*(\d)/g, "$1 to $2")
    .replace(/\s*–\s*/g, ", ")
    .replace(/,\s*,/g, ",")
    .replace(/\s+/g, " ")
    .replace(/^,\s*/, "")
    .trim();
}

const files = fs.readdirSync(RAW).filter((f) => f.endsWith(".json")).sort();
const seenId = new Map(), seenName = new Map();
const out = [];
let dupId = 0, dupName = 0, fixed = 0;
for (const f of files) {
  let arr;
  try { arr = JSON.parse(fs.readFileSync(path.join(RAW, f), "utf8")); } catch (e) { console.warn("skip", f, e.message); continue; }
  for (const e of arr) {
    if (!e || !e.id || !e.name) continue;
    const cat = CATS.includes(e.cat) ? e.cat : f.replace(".json", "");
    if (!CATS.includes(cat)) continue;
    const nameKey = clean(e.name).toLowerCase().replace(/[^a-z0-9]/g, "");
    if (seenName.has(nameKey)) { dupName++; continue; }
    let id = String(e.id).toLowerCase().replace(/[^a-z0-9-]/g, "-");
    if (seenId.has(id)) { dupId++; id = cat + "-" + id; if (seenId.has(id)) continue; }
    let act = ACTS.indexOf(e.act); if (act < 0) { act = ACTS.indexOf("examine"); fixed++; }
    let st = STATIONS.indexOf(e.station); if (st < 0) { st = STATIONS.indexOf("workbench"); fixed++; }
    const biome = BIOMES.includes(e.biome) ? e.biome : "any";
    seenId.set(id, 1); seenName.set(nameKey, 1);
    out.push([id, clean(e.name), clean(e.who || e.name), CATS.indexOf(cat), clean(e.desc), clean(e.why), clean(e.line), act, st, biome, clean(e.origin || "Worldwide")]);
  }
}
const json = JSON.stringify({ v: 1, fields: ["id", "name", "who", "cat", "desc", "why", "line", "act", "station", "biome", "origin"], e: out });
if (/[—―]/.test(json)) throw new Error("em dash survived cleaning");
fs.writeFileSync(path.join(OUT, "entries.json"), json);
const perCat = {};
out.forEach((e) => (perCat[CATS[e[3]]] = (perCat[CATS[e[3]]] || 0) + 1));
console.log(`entries: ${out.length} (dup ids renamed ${dupId}, dup names dropped ${dupName}, fixed fields ${fixed}), ${(json.length / 1024) | 0} KB`);
console.log(perCat);
