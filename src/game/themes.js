import { B } from "../defs.js";

// Every region has its own light: tint, haze, god-ray strength, saturation, shimmer and particles.
const TH = (tint, haze, hazeAmt, rays, sat, extra = {}) => ({ tint, haze, hazeAmt, rays, sat, shimmer: 0, ...extra });
export const THEMES = {
  [B.PLAINS]: TH([1.0, 1.0, 0.98], [0.78, 0.88, 0.97], 0.12, 0.45, 1.06, { motes: 0.5 }),
  [B.MEADOW]: TH([1.03, 1.02, 0.95], [0.92, 0.94, 0.86], 0.1, 0.5, 1.1, { motes: 0.7, petals: 1 }),
  [B.FOREST]: TH([0.95, 1.02, 0.93], [0.52, 0.72, 0.56], 0.2, 1.0, 1.0, { motes: 1.4 }),
  [B.JUNGLE]: TH([0.94, 1.03, 0.9], [0.5, 0.74, 0.5], 0.26, 1.0, 1.04, { motes: 1.2 }),
  [B.BEACH]: TH([1.04, 1.03, 1.0], [0.82, 0.95, 1.0], 0.12, 0.3, 1.14, { motes: 0.2 }),
  [B.OCEAN]: TH([1.0, 1.03, 1.06], [0.8, 0.94, 1.0], 0.14, 0.25, 1.12, {}),
  [B.DESERT]: TH([0.97, 0.93, 0.84], [0.96, 0.82, 0.62], 0.12, 0.3, 1.0, { shimmer: 1, sand: 1 }),
  [B.SAVANNA]: TH([1.0, 0.97, 0.88], [0.96, 0.86, 0.66], 0.12, 0.38, 1.0, { shimmer: 0.45, sand: 0.3, motes: 0.3 }),
  [B.SNOW]: TH([0.9, 0.95, 1.04], [0.84, 0.9, 1.0], 0.16, 0.5, 0.9, { snow: 1 }),
  [B.TUNDRA]: TH([0.95, 0.99, 1.05], [0.82, 0.88, 0.96], 0.22, 0.4, 0.92, { snow: 0.5 }),
  [B.MOUNTAIN]: TH([0.96, 0.99, 1.05], [0.74, 0.82, 0.96], 0.22, 0.6, 0.98, { snow: 0.15 }),
  [B.HILLS]: TH([1.0, 1.0, 1.0], [0.8, 0.88, 0.96], 0.14, 0.55, 1.06, { motes: 0.5 }),
  [B.SWAMP]: TH([0.9, 1.0, 0.86], [0.46, 0.6, 0.42], 0.32, 0.65, 0.9, { motes: 1, dayFireflies: 1 }),
  [B.RIVER]: TH([0.98, 1.01, 1.02], [0.78, 0.9, 0.96], 0.12, 0.45, 1.06, { motes: 0.5 }),
  [B.LAKE]: TH([0.98, 1.01, 1.03], [0.78, 0.9, 0.98], 0.12, 0.4, 1.06, {}),
};
export const THEME_KEYS = ["tint", "haze", "hazeAmt", "rays", "sat", "shimmer", "motes", "petals", "snow", "sand", "dayFireflies"];
export const blankTheme = () => ({ tint: [1, 1, 1], haze: [0.8, 0.9, 1], hazeAmt: 0.12, rays: 0.4, sat: 1.06, shimmer: 0, motes: 0, petals: 0, snow: 0, sand: 0, dayFireflies: 0 });
