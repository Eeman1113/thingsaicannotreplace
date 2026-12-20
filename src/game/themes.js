import { B } from "../defs.js";

// Every region has its own light: tint, haze, god-ray strength, saturation, shimmer and particles.
//   tint: display-space colour multiply (keep within a few percent of 1: mood, not a filter)
//   haze: aerial haze colour (linear; blended with the time-of-day fog), hazeAmt: its strength
//   rays: god-ray strength (scaled by sun height and weather), sat: saturation multiplier
const TH = (tint, haze, hazeAmt, rays, sat, extra = {}) => ({ tint, haze, hazeAmt, rays, sat, shimmer: 0, ...extra });
export const THEMES = {
  // open, clean country light
  [B.PLAINS]: TH([1.0, 1.0, 0.98], [0.74, 0.86, 0.96], 0.1, 0.55, 1.04, { motes: 0.5 }),
  // warm, pastel and a little dreamy
  [B.MEADOW]: TH([1.03, 1.01, 0.95], [0.92, 0.88, 0.74], 0.12, 0.65, 1.05, { motes: 0.8, petals: 1 }),
  // cool green shade cut by warm shafts of sun
  [B.FOREST]: TH([1.05, 1.03, 1.0], [0.46, 0.66, 0.6], 0.16, 1.3, 0.95, { motes: 1.4 }),
  // humid and misty, warm teal
  [B.JUNGLE]: TH([1.05, 1.04, 0.97], [0.56, 0.76, 0.6], 0.2, 1.2, 0.98, { motes: 1.2 }),
  // bright, airy, turquoise
  [B.BEACH]: TH([1.03, 1.02, 1.0], [0.76, 0.92, 1.0], 0.12, 0.32, 1.06, { motes: 0.2 }),
  [B.OCEAN]: TH([1.0, 1.02, 1.05], [0.74, 0.9, 1.0], 0.14, 0.25, 1.06, {}),
  // hot and bleached under an ochre haze
  [B.DESERT]: TH([1.02, 0.98, 0.91], [1.0, 0.8, 0.56], 0.12, 0.28, 0.95, { shimmer: 1, sand: 1 }),
  // golden, dusty grassland
  [B.SAVANNA]: TH([1.03, 0.99, 0.9], [0.98, 0.84, 0.6], 0.14, 0.5, 0.97, { shimmer: 0.45, sand: 0.3, motes: 0.3 }),
  // crisp cold blue, low saturation
  [B.SNOW]: TH([0.95, 0.98, 1.04], [0.8, 0.88, 1.0], 0.16, 0.5, 0.88, { snow: 1 }),
  // bleak grey-teal flats
  [B.TUNDRA]: TH([0.96, 0.99, 1.02], [0.74, 0.84, 0.9], 0.22, 0.38, 0.86, { snow: 0.5 }),
  // thin cool air and blue distance
  [B.MOUNTAIN]: TH([0.98, 1.0, 1.03], [0.66, 0.78, 0.98], 0.24, 0.75, 0.95, { snow: 0.15 }),
  // breezy, fresh, warm green
  [B.HILLS]: TH([1.01, 1.0, 0.97], [0.8, 0.88, 0.94], 0.13, 0.65, 1.03, { motes: 0.5 }),
  // murky olive-teal fog, mysterious
  [B.SWAMP]: TH([1.05, 1.06, 0.98], [0.56, 0.64, 0.5], 0.22, 0.85, 0.88, { motes: 1, dayFireflies: 1 }),
  // fresh and cool by running water
  [B.RIVER]: TH([0.99, 1.01, 1.02], [0.72, 0.88, 0.96], 0.12, 0.55, 1.03, { motes: 0.5 }),
  // calm, serene, a touch of lavender in the distance
  [B.LAKE]: TH([0.99, 1.0, 1.03], [0.78, 0.84, 1.0], 0.14, 0.45, 1.02, {}),
};
export const THEME_KEYS = ["tint", "haze", "hazeAmt", "rays", "sat", "shimmer", "motes", "petals", "snow", "sand", "dayFireflies"];
export const blankTheme = () => ({ tint: [1, 1, 1], haze: [0.74, 0.86, 0.96], hazeAmt: 0.1, rays: 0.5, sat: 1.04, shimmer: 0, motes: 0, petals: 0, snow: 0, sand: 0, dayFireflies: 0 });
