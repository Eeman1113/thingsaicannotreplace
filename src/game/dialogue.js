// Little conversational brain: picks what a villager says from who they are, what they do,
// what time it is, the weather, who their neighbours are and how well they know you.
import { CATS, STATIONS } from "../defs.js";

const pick = (arr, r) => arr[Math.floor(r * arr.length) % arr.length];

const GREET = {
  morning: ["Morning!", "Early start, friend?", "The light is best this early.", "Good morning to you.", "Kettle's barely boiled."],
  day: ["Hello there.", "Afternoon!", "Ah, a visitor.", "Mind the shavings.", "Good to see a new face."],
  evening: ["Evening.", "Long day, wasn't it?", "The sky's going gold.", "Done for the day, nearly.", "Lovely evening for a walk."],
  night: ["Up late?", "Shh, half the village is asleep.", "The stars are out properly tonight.", "Can't sleep either?"],
};
const RAIN = ["This rain will not stop me.", "Good weather for staying close to the fire.", "The rain gets into everything.", "Rain on the roof, best sound there is."];
const AMBIENT = [
  "Hm hm hmm...", "Nearly there.", "Steady now.", "That's the one.", "Again.", "Ah, lovely.", "Careful...",
  "Just like my teacher showed me.", "One more.", "Feel that?", "Not yet.", "There we go.",
];
const SOCIAL = [
  "Did you hear?", "Ha! No!", "How's your mother?", "Same as always.", "You should come by.", "I'll bring bread.",
  "Tell me everything.", "Really?", "The festival's soon.", "My hands ache today.", "It's going well.", "Hah, you're right.",
];

export function timeBand(h) {
  if (h < 5 || h >= 21) return "night";
  if (h < 11) return "morning";
  if (h < 17) return "day";
  return "evening";
}

export function ambientLine(npc, entry, ctx, r) {
  if (npc.mode === "talk") return pick(SOCIAL, r);
  if (ctx.raining && r < 0.3) return pick(RAIN, r * 3);
  if (r < 0.25 && entry) return entry.line;
  return pick(AMBIENT, r);
}

// Build a whole conversation (array of {text, kind}) for pressing E on an NPC.
export function converse(npc, entry, ctx) {
  const lines = [];
  const meet = npc.mem.met;
  const band = timeBand(ctx.hour);
  const r = ctx.rand;
  const cat = CATS[entry.cat];
  if (npc.companion) {
    const host = ctx.host;
    lines.push({ text: pick(GREET[band], r()), kind: "say" });
    lines.push({ text: `I'm ${npc.name}. I come here for ${host ? host.name : "them"}. ${companionWhy(entry)}`, kind: "say" });
    if (host) lines.push({ text: `You should talk to ${host.name}, the ${entry.who.toLowerCase()}. Nobody does it like them.`, kind: "say" });
    return lines;
  }
  if (!meet) {
    lines.push({ text: `${pick(GREET[band], r())} I'm ${npc.name}, ${article(entry.who)} ${entry.who.toLowerCase()}.`, kind: "say" });
    lines.push({ text: entry.desc, kind: "narrate" });
    lines.push({ text: entry.line, kind: "say" });
    lines.push({ text: entry.why, kind: "why" });
    if (entry.origin && entry.origin !== "Worldwide") lines.push({ text: `This practice comes from ${entry.origin}.`, kind: "narrate" });
    return lines;
  }
  const f = npc.mem.friend;
  lines.push({ text: f >= 3 ? `${npc.mem.playerName ? npc.mem.playerName + "!" : "Friend!"} ${pick(["You came back.", "Good to see you.", "I was hoping you'd stop by."], r())}` : pick(GREET[band], r()), kind: "say" });
  const opts = [];
  opts.push({ text: entry.line, kind: "say" });
  opts.push({ text: `People ask why a machine can't do this. ${entry.why}`, kind: "say" });
  if (ctx.neighbour) {
    const n = ctx.neighbour;
    opts.push({ text: `Have you met ${n.name}? ${n.who} over by the ${prettyStation(n.station)}. ${pick(["Lovely hands.", "Stubborn as a mule, but brilliant.", "We share bread most mornings.", "Taught me a thing or two."], r())}`, kind: "say" });
  }
  if (ctx.raining) opts.push({ text: pick(RAIN, r()), kind: "say" });
  if (ctx.villageName) opts.push({ text: `${ctx.villageName} is known for ${cat.name.toLowerCase()}. ${cat.blurb}`, kind: "say" });
  if (ctx.hour >= 17 && ctx.hour < 21) opts.push({ text: "After work everyone drifts to the square. Come along if you like.", kind: "say" });
  if (ctx.hour < 8) opts.push({ text: "I like the hour before everyone wakes. The work listens better.", kind: "say" });
  // pick two, varied by visit count
  const a = opts[(npc.mem.visits) % opts.length];
  const b = opts[(npc.mem.visits * 3 + 1) % opts.length];
  lines.push(a);
  if (b !== a) lines.push(b);
  if (f >= 2 && !npc.mem.practised) lines.push({ text: "You've been around enough. Want to try? I'll guide your hands.", kind: "offer" });
  return lines;
}

function companionWhy(entry) {
  const t = entry.act;
  if (t === "teach") return "I'm learning. You can't learn this from a screen, you have to be shown.";
  if (t === "care") return "They look after me. It matters that it's a person.";
  if (t === "hug" || t === "dance") return "Some things you only do with someone.";
  return "It's better with two.";
}

export const prettyStation = (i) => (STATIONS[i] || "workshop").replace(/_/g, " ");
export const article = (w) => (/^[aeiou]/i.test(w) ? "an" : "a");
