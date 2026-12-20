// What grows where. density = chance per tile (trees/blockers), cover = chance for small ground cover.
import { B } from "../defs.js";

const T = { tree: 1, block: 1 };
export const DECO = [
  // --- trees ---
  { sprite: "forest", biomes: [B.FOREST, B.JUNGLE], density: 0.2, cluster: 1, ...T },
  { sprite: "oak_big", biomes: [B.FOREST, B.PLAINS], density: 0.035, cluster: 1, ...T },
  { sprite: "oak_med", biomes: [B.PLAINS, B.MEADOW, B.FOREST, B.HILLS], density: 0.03, cluster: 1, ...T },
  { sprite: "oak_small", biomes: [B.PLAINS, B.MEADOW, B.HILLS], density: 0.018, cluster: 1, ...T },
  { sprite: "birch", biomes: [B.FOREST, B.HILLS, B.TUNDRA], density: 0.02, cluster: 1, ...T },
  { sprite: "pine", biomes: [B.MOUNTAIN, B.HILLS, B.TUNDRA], density: 0.09, cluster: 1, ...T },
  { sprite: "pine_snow", biomes: [B.SNOW, B.TUNDRA], density: 0.09, cluster: 1, ...T },
  { sprite: "palm", biomes: [B.BEACH], density: 0.03, ...T },
  { sprite: "palm_coconut", biomes: [B.BEACH, B.JUNGLE], density: 0.025, ...T },
  { sprite: "bamboo", biomes: [B.JUNGLE], density: 0.05, cluster: 1, ...T },
  { sprite: "mangrove", biomes: [B.SWAMP], density: 0.06, cluster: 1, ...T },
  { sprite: "willow", biomes: [B.SWAMP, B.PLAINS], density: 0.006, cluster: 1, ...T },
  { sprite: "baobab", biomes: [B.SAVANNA], density: 0.006, ...T },
  { sprite: "acacia", biomes: [B.SAVANNA], density: 0.02, ...T },
  { sprite: "cactus_saguaro", biomes: [B.DESERT], density: 0.012, ...T },
  { sprite: "cactus_pear", biomes: [B.DESERT, B.SAVANNA], density: 0.01, ...T },
  { sprite: "apple", biomes: [B.MEADOW, B.PLAINS], density: 0.004, ...T },
  { sprite: "orange_tree", biomes: [B.MEADOW, B.SAVANNA], density: 0.003, ...T },
  { sprite: "cherry", biomes: [B.MEADOW, B.HILLS], density: 0.005, cluster: 1, ...T },
  { sprite: "olive", biomes: [B.HILLS, B.SAVANNA], density: 0.006, ...T },
  { sprite: "dead_tree", biomes: [B.DESERT, B.TUNDRA, B.SWAMP], density: 0.003, ...T },
  // --- blockers ---
  { sprite: "boulder", biomes: [B.MOUNTAIN, B.HILLS, B.TUNDRA], density: 0.012, block: 1 },
  { sprite: "rock_mossy", biomes: [B.FOREST, B.JUNGLE], density: 0.004, block: 1 },
  { sprite: "bush", biomes: [B.PLAINS, B.FOREST, B.MEADOW, B.HILLS], density: 0.012, cluster: 1, block: 1 },
  { sprite: "bush_berry", biomes: [B.FOREST, B.MEADOW], density: 0.004, block: 1 },
  { sprite: "bush_hibiscus", biomes: [B.BEACH, B.JUNGLE], density: 0.008, block: 1 },
  { sprite: "rock_sand", biomes: [B.DESERT], density: 0.008, block: 1 },
  { sprite: "rock_snow", biomes: [B.SNOW], density: 0.01, block: 1 },
  { sprite: "crystal", biomes: [B.MOUNTAIN], density: 0.0015, block: 1 },
  { sprite: "stump", biomes: [B.FOREST], density: 0.004, block: 1 },
  { sprite: "log", biomes: [B.FOREST, B.JUNGLE], density: 0.003, block: 1 },
  { sprite: "snowman", biomes: [B.SNOW], density: 0.0004, block: 1 },
  // --- ground cover (walkable) ---
  { sprite: "grass_tall", biomes: [B.PLAINS, B.MEADOW, B.SAVANNA, B.FOREST, B.HILLS], cover: 0.07, cluster: 1 },
  { sprite: "flowers", biomes: [B.MEADOW], cover: 0.07, cluster: 1 },
  { sprite: "flowers", biomes: [B.PLAINS, B.HILLS], cover: 0.015 },
  { sprite: "sunflower", biomes: [B.MEADOW], cover: 0.004 },
  { sprite: "fern", biomes: [B.FOREST, B.JUNGLE], cover: 0.06, cluster: 1 },
  { sprite: "mushroom", biomes: [B.FOREST], cover: 0.008 },
  { sprite: "reeds", biomes: [B.SWAMP], cover: 0.12, cluster: 1 },
  { sprite: "rock_small", biomes: [B.PLAINS, B.HILLS, B.MOUNTAIN, B.TUNDRA, B.SAVANNA, B.DESERT], cover: 0.006 },
  { sprite: "shell", biomes: [B.BEACH], cover: 0.012 },
  { sprite: "driftwood", biomes: [B.BEACH], cover: 0.004 },
  { sprite: "ice", biomes: [B.TUNDRA], cover: 0.006 },
  // --- fresh-water edges and still water ---
  { sprite: "reeds", biomes: [B.PLAINS, B.MEADOW, B.FOREST, B.JUNGLE, B.SWAMP, B.SAVANNA], cover: 0.2, shore: 1 },
  { sprite: "lilypad", biomes: [B.LAKE, B.RIVER], cover: 0.16, water: 1 },
  { sprite: "lotus", biomes: [B.LAKE], cover: 0.035, water: 1 },
  // --- meadow drifts: patches of wildflowers in the open grass ---
  { sprite: "flowers", biomes: [B.PLAINS, B.SAVANNA], cover: 0.035, cluster: 1 },
];

// worker needs only plain data
export const decoForWorker = () => DECO.map((d) => ({ sprite: d.sprite, biomes: d.biomes, density: d.density || 0, cover: d.cover || 0, cluster: !!d.cluster, tree: !!d.tree, block: !!d.block, water: !!d.water, shore: !!d.shore }));
