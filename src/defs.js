// Shared definitions between main thread and world worker.

export const ACTS = [
  "hammer", "chisel", "saw", "plane", "knead", "stir", "pour", "dig", "plant", "harvest", "chop", "weave",
  "spin", "sew", "paint", "write", "read", "play_string", "play_wind", "play_drum", "sing", "dance", "teach",
  "care", "examine", "carry", "sweep", "fish", "row", "pull", "wheel", "cook", "pray", "talk", "tend_animal",
  "polish", "measure", "lift", "juggle", "hug",
];

export const STATIONS = [
  "forge", "kiln", "brick_yard", "pottery_wheel", "loom", "spinning_wheel", "workbench", "sawhorse", "lathe",
  "easel", "desk", "lectern", "stage", "music_stand", "piano", "drums", "bread_oven", "cauldron", "kitchen",
  "market_stall", "garden_plot", "crop_field", "orchard", "vineyard", "beehive", "well", "dock", "net_rack",
  "boat", "animal_pen", "stable", "coop", "kennel", "care_bed", "massage_table", "barber_chair", "shrine",
  "campfire", "stone_block", "scaffold", "roof_frame", "dye_vats", "tanning_rack", "glass_furnace", "barrels",
  "bookshelf", "printing_press", "chalkboard", "bench", "cradle", "tent", "telescope", "dig_site", "watchtower",
  "fire_bell", "lifeguard_tower", "cheese_press", "butcher_block", "smokehouse", "tea_table", "jeweler_bench",
  "clock_bench", "cobbler_bench", "sewing_table", "dress_form", "rope_walk", "mill", "wagon", "sign_post",
  "fountain", "gym_mat", "playground", "well_pump", "tool_rack", "flower_bed", "statue",
];

// Biomes (per-tile)
export const B = {
  OCEAN: 0, BEACH: 1, PLAINS: 2, MEADOW: 3, FOREST: 4, JUNGLE: 5, HILLS: 6, MOUNTAIN: 7, SNOW: 8,
  DESERT: 9, SAVANNA: 10, SWAMP: 11, RIVER: 12, LAKE: 13, TUNDRA: 14,
};
export const BIOME_NAMES = ["Ocean", "Beach", "Plains", "Meadow", "Forest", "Jungle", "Hills", "Mountains",
  "Snowfields", "Desert", "Savanna", "Marsh", "River", "Lake", "Tundra"];

// Entry biome preference -> biome ids acceptable for a settlement
export const PREF = {
  plains: [B.PLAINS, B.MEADOW, B.SAVANNA],
  river: [B.PLAINS, B.MEADOW, B.FOREST, B.SWAMP],
  coast: [B.BEACH, B.PLAINS],
  forest: [B.FOREST, B.JUNGLE],
  mountain: [B.MOUNTAIN, B.HILLS, B.SNOW],
  hills: [B.HILLS, B.MEADOW],
  farmland: [B.PLAINS, B.MEADOW],
  town: [B.PLAINS, B.MEADOW, B.HILLS],
  desert: [B.DESERT, B.SAVANNA],
  snow: [B.SNOW, B.TUNDRA],
  meadow: [B.MEADOW, B.PLAINS],
  any: null,
};

export const CATS = [
  { id: "earth", name: "Earth & Building", hue: 18, pref: ["plains", "river"], blurb: "Brick, earth, stone and roof: the shelter people raise with their hands." },
  { id: "fire", name: "Metal & Fire", hue: 8, pref: ["hills", "mountain"], blurb: "Forges, furnaces and the patience of hot metal." },
  { id: "wood", name: "Wood & Timber", hue: 30, pref: ["forest"], blurb: "Grain read by touch, joints that outlive their makers." },
  { id: "fiber", name: "Thread & Cloth", hue: 300, pref: ["meadow", "plains"], blurb: "Spinning, weaving, dyeing, stitching: the soft architecture of life." },
  { id: "clay", name: "Clay, Glass & Stone", hue: 25, pref: ["river", "hills"], blurb: "Mud and sand made into vessels and light." },
  { id: "food", name: "Hearth & Table", hue: 40, pref: ["town", "farmland"], blurb: "Food made by someone who knows who will eat it." },
  { id: "land", name: "Field & Pasture", hue: 85, pref: ["farmland", "meadow"], blurb: "Soil, seasons, seed and the slow wisdom of farming." },
  { id: "water", name: "Sea & River", hue: 195, pref: ["coast", "river"], blurb: "Tides, nets, boats and the people who read the water." },
  { id: "care", name: "Care & Healing", hue: 350, pref: ["town"], blurb: "The hand on the shoulder. The person who stays." },
  { id: "teach", name: "Teaching & Mentoring", hue: 210, pref: ["town"], blurb: "Knowledge passed person to person, watched and corrected." },
  { id: "stage", name: "Stage & Song", hue: 275, pref: ["town"], blurb: "Live, breathing performance: never the same twice." },
  { id: "art", name: "Hand & Eye", hue: 330, pref: ["town", "hills"], blurb: "Paint, ink, gold leaf and the mark of a human hand." },
  { id: "spirit", name: "Spirit & Community", hue: 50, pref: ["hills", "town"], blurb: "Rites, vigils and the ties that hold a village together." },
  { id: "guard", name: "Rescue & Protection", hue: 0, pref: ["coast", "mountain"], blurb: "People who run toward danger for strangers." },
  { id: "repair", name: "Repair & Trades", hue: 220, pref: ["town"], blurb: "Fixing what is broken, in the place where it broke." },
  { id: "beast", name: "Animals & Companions", hue: 95, pref: ["farmland", "forest"], blurb: "Trust built between species, one day at a time." },
  { id: "wild", name: "Wild & Outdoors", hue: 140, pref: ["mountain", "forest", "snow", "desert"], blurb: "Knowing the land with your feet." },
  { id: "moment", name: "Human Moments", hue: 345, pref: ["any"], blurb: "Not jobs. The things only being there can give." },
  { id: "body", name: "Body & Sport", hue: 15, pref: ["plains", "town"], blurb: "Sweat, breath, balance and a body that learned." },
  { id: "heritage", name: "Living Heritage", hue: 45, pref: ["any"], blurb: "Named traditions carried by communities across the world." },
  { id: "play", name: "Play & Childhood", hue: 60, pref: ["meadow", "town"], blurb: "Games made up on the spot and the joy of other kids." },
  { id: "field", name: "Field Science", hue: 170, pref: ["desert", "mountain", "coast"], blurb: "Discovery that starts with boots in the mud." },
  { id: "service", name: "Hands & Hospitality", hue: 25, pref: ["town"], blurb: "Being looked after by someone who notices." },
  { id: "sound", name: "Instrument Makers", hue: 255, pref: ["forest", "town"], blurb: "Wood and gut and brass coaxed into a voice." },
];
export const CAT_INDEX = Object.fromEntries(CATS.map((c, i) => [c.id, i]));

// Categories that live in small wilderness camps instead of villages.
export const CAMP_CATS = new Set(["wild", "field"]);

// Acts that bring a companion NPC (a partner, a child, a patient...).
export const COMPANION_ACTS = new Set(["hug", "dance", "teach", "care", "talk", "tend_animal"]);

export const WORLD_W = 1536;
export const WORLD_H = 1536;
export const CHUNK = 16;

// ground material ids (engine maps them to tile names)
export const G = {
  WATER: 0, DEEP: 1, SAND: 2, GRASS: 3, MEADOW: 4, FOREST: 5, DIRT: 6, PATH: 7, COBBLE: 8, PLAZA: 9,
  FARM: 10, SNOW: 11, ICE: 12, DESERT: 13, SAVANNA: 14, MUD: 15, CLAY: 16, ROCK: 17, SWAMP: 18,
  PLANK: 19, GRAVEL: 20, WETSAND: 21, FARMWET: 22, MOSS: 23,
};

// per-tile flag bits
export const F_BLOCK = 1, F_WATER = 2, F_ROAD = 4, F_TOWN = 8, F_BRIDGE = 16, F_BUILDING = 32, F_RESERVED = 64, F_NODECO = 128;
