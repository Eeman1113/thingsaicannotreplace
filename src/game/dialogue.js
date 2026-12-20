// Little conversational brain: picks what a villager says from who they are, what they do,
// what time it is, the weather, who their friends are, what those friends are up to right now
// and how well they know you. Nothing repeats within a sitting if it can be helped, and each
// villager remembers which stories they have already told you.
import { CATS, STATIONS } from "../defs.js";

// ---------------------------------------------------------------------------------------------
// world hooks (set by the NPC system so gossip can be true: where a friend is right now, etc.)
let WORLD = { statusOf: null, day: () => 1, playerName: () => "" };
export function setWorldInfo(info) { WORLD = Object.assign(WORLD, info); }

// ---------------------------------------------------------------------------------------------
// freshness: never say the same thing twice in one sitting if there is any alternative
const recent = new Map(); // text -> serial when last used
let serial = 0;
const FRESH = 70; // a line is "stale" for the next 70 lines spoken anywhere
function used(t) { recent.set(t, ++serial); if (recent.size > 400) { for (const [k, v] of recent) { if (serial - v > FRESH) recent.delete(k); } } }
const stale = (t) => recent.has(t) && serial - recent.get(t) < FRESH;
// pick a template, fill it, prefer one not said lately
export function pickLine(arr, r, fill) {
  const n = arr.length;
  if (!n) return "";
  const start = Math.floor(r * n) % n;
  let first = null;
  for (let k = 0; k < n; k++) {
    const raw = arr[(start + k) % n];
    const t = fill ? fill(raw) : raw;
    if (!t) continue;
    if (first === null) first = t;
    if (!stale(t)) { used(t); return t; }
  }
  if (first !== null) used(first);
  return first || "";
}
const pick = (arr, r) => arr[Math.floor(r * arr.length) % arr.length];

// ---------------------------------------------------------------------------------------------
// helpers
export const prettyStation = (i) => (typeof i === "string" ? i : STATIONS[i] || "workshop").replace(/_/g, " ");
export const article = (w) => (/^[A-Z]{2}\b/.test(w) ? (/^[AEFHILMNORSX]/.test(w) ? "an" : "a") : /^[aeiou]/i.test(w) ? "an" : "a");
const lower = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const DASHES = new RegExp("\\s*[\\u2014\\u2013]\\s*", "g");
const clean = (s) => (s || "").replace(DASHES, ", ");
// a role name as it reads inside a sentence: "a brick moulder", but "a Kente weaver" and
// "an Ainu carver" keep the words that are names. A word is kept capitalised when the entry's
// own text writes it capitalised mid-sentence, or it is part of the practice's origin.
const roleCache = new Map();
export function roleOf(entry) {
  if (!entry) return "neighbour";
  let r = roleCache.get(entry);
  if (r) return r;
  const text = " " + [entry.desc, entry.why, entry.line].join(" ");
  const origin = (entry.origin || "").toLowerCase();
  const parts = entry.who.split(/(\s+|-)/);
  const keep = parts.map((w) => {
    if (!/^[A-Z]/.test(w)) return null; // not capitalised: written as is
    const bare = w.replace(/[^A-Za-z\u00C0-\u024F']/g, "");
    if (bare.length > 1 && bare === bare.toUpperCase()) return true; // acronyms
    if (origin && origin.includes(bare.toLowerCase())) return true;
    const mid = new RegExp("[a-z,;:] " + bare.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b");
    return mid.test(text);
  });
  // a name keeps the capitalised words that lead into it ("Dong Ho printer", "Tai Chi elder")
  for (let k = 0; k < parts.length; k++) {
    if (keep[k] !== true) continue;
    for (let j = k - 2; j >= 0 && keep[j] === false && parts[j + 1] === " "; j -= 2) keep[j] = true;
  }
  r = parts.map((w, k) => (keep[k] === false ? w.toLowerCase() : w)).join("");
  roleCache.set(entry, r);
  return r;
}
export const roleWithArticle = (entry) => { const r = roleOf(entry); return `${article(r)} ${r}`; };
const whoOf = (p) => (p && p.entry ? roleOf(p.entry) : "neighbour");
const stOf = (p) => (p && p.entry ? prettyStation(p.entry.station) : "workshop");
const youName = () => (WORLD.playerName && WORLD.playerName()) || "";

export function timeBand(h) {
  if (h < 5 || h >= 21) return "night";
  if (h < 11) return "morning";
  if (h < 17) return "day";
  return "evening";
}

// ---------------------------------------------------------------------------------------------
// greetings
const GREET = {
  morning: ["Morning!", "Early start, friend?", "The light is best this early.", "Good morning to you.", "Kettle's barely boiled.", "Up with the birds, are we?", "Morning. Mind the dew."],
  day: ["Hello there.", "Afternoon!", "Ah, a visitor.", "Good to see a new face.", "Well, hello.", "Come closer, I don't bite."],
  evening: ["Evening.", "Long day, wasn't it?", "The sky's going gold.", "Done for the day, nearly.", "Lovely evening for a walk.", "Evening, traveller."],
  night: ["Up late?", "Shh, half the village is asleep.", "The stars are out properly tonight.", "Can't sleep either?", "You walk quiet for this hour."],
};
// greeting someone who knows you, by friendship tier (1..5)
const GREET_KNOWN = [
  null,
  ["Oh, it's you again.", "Back, are you? Good.", "I remember you. The one who asks questions.", "Hello again."],
  ["Hello again, {P}!", "There's my visitor.", "Oh good, it's you. Come in, come in.", "{P}! I hoped you'd come back."],
  ["{P}! Good to see you.", "Ah, {P}. Pull up a crate.", "I was hoping you'd stop by, {P}.", "Look who it is!"],
  ["There you are, {P}. I was wondering when you'd turn up.", "{P}! I saved you the good spot.", "My friend {P}! Sit, sit."],
  ["{P}! My favourite visitor.", "{P}! I told the whole village about you.", "You know, {P}, the days you come by are the good ones."],
];
const AGAIN_TODAY = ["Back again already?", "Twice in one day! Careful, people will talk.", "Couldn't stay away, could you?", "Forgot something, {P}?"];
const LONG_GONE = ["Where have you been? It's been days!", "I thought you'd forgotten about us.", "Days and days! Tell me you've been somewhere wonderful."];
const FAREWELL = {
  morning: ["Go on, the day's young.", "Off you go. Don't waste the good light.", "Come back when the bread's out."],
  day: ["Mind how you go.", "Don't be a stranger.", "Go well."],
  evening: ["Get home before the lamps go out.", "Enjoy the last of the light.", "Come by the square later, if you like."],
  night: ["Mind the dark on the way.", "Sleep well, when you get there.", "Watch your step, the paths are black as ink."],
};

// what a villager calls out when they see a friend walking past
export function greetLine(npc, ctx) {
  const f = Math.max(1, Math.min(5, npc.mem.friend | 0));
  const nm = youName();
  const pool = f >= 3
    ? (nm ? [`${nm}!`, `Hello, ${nm}!`, `${nm}! Over here!`, `Morning, ${nm}!`, `Evening, ${nm}!`, `There's ${nm}!`] : ["Hello, friend!", "Friend! Over here!", "Hello again!", "There you are!"])
    : ["Oh, hello again!", "Hello!", "Ah, you're back.", "Nice to see you."];
  const band = timeBand(ctx.hour);
  return pickLine(pool, Math.random(), (t) => {
    if (band !== "morning" && /^Morning/.test(t)) return null;
    if (band !== "evening" && band !== "night" && /^Evening/.test(t)) return null;
    return t;
  });
}

// ---------------------------------------------------------------------------------------------
// ambient mutterings while working, one or two per act, plus the person's own line now and then
const MUTTER = {
  hammer: ["Hold... and strike.", "Ring true, now.", "Listen to it sing."],
  chisel: ["A hair more.", "Follow the grain.", "Gently, gently."],
  saw: ["Let the saw do the work.", "Straight and easy.", "Mind the kerf."],
  plane: ["Long strokes.", "Curls like butter today.", "Feel for the high spot."],
  knead: ["Fold, turn, push.", "Not sticky yet...", "It's coming alive."],
  stir: ["Round and round.", "Don't let it catch.", "Smells right."],
  pour: ["Slow... slow...", "Steady hands.", "Not a drop wasted."],
  dig: ["One more spit deep.", "Good soil, this.", "Oof. Rocks again."],
  plant: ["In you go.", "Grow well, little one.", "A finger deep, no more."],
  harvest: ["These are ready.", "Leave the green ones.", "What a crop."],
  chop: ["Mind your feet.", "Read the split.", "Hah! Clean."],
  weave: ["Over, under, beat.", "Keep the edges true.", "The pattern's showing."],
  spin: ["Draft and twist.", "Thin and even.", "Don't let it slub."],
  sew: ["Small stitches.", "Where's my thimble...", "Nearly closed."],
  paint: ["A touch warmer.", "The light keeps moving!", "Leave it. Leave it alone."],
  write: ["Hm, that's the word.", "Ink's too thick.", "Steady loops."],
  read: ["Listen to this bit...", "Hm. Interesting.", "Where was I?"],
  play_string: ["Bit flat, that.", "From the top.", "Hm, a new tune."],
  play_wind: ["Breathe from the belly.", "That note!", "Once more, softer."],
  play_drum: ["Feel the one.", "Keep the pulse.", "Ba-dum, ba-dum."],
  sing: ["La la laaa...", "From the chest.", "This one's for you."],
  dance: ["And turn!", "Five, six, seven, eight.", "Lighter on the toes."],
  teach: ["Watch my hands.", "Now you try.", "Good! Again."],
  care: ["There, there.", "Breathe with me.", "You're doing fine."],
  examine: ["Hmm. Let me see.", "Ah, there it is.", "Interesting..."],
  carry: ["Heavier than it looks.", "Nearly there.", "Lift with the legs."],
  sweep: ["Out you go, dust.", "Clean corners.", "There, tidy."],
  fish: ["Something's nibbling.", "Patience...", "The water's moody."],
  row: ["Pull, and pull.", "Easy on the turn.", "Current's strong."],
  pull: ["Heave!", "Nearly... there!", "Together now."],
  wheel: ["Centre it...", "Feel it rise.", "Wet hands, light touch."],
  cook: ["Pinch of salt.", "Don't rush the onions.", "Smell that?"],
  pray: ["...", "Mm.", "Peace on this place."],
  talk: ["And then what?", "I hear you.", "Go on, go on."],
  tend_animal: ["Easy, easy.", "Who's a good one?", "There you go."],
  polish: ["See it shine?", "Small circles.", "Almost a mirror."],
  measure: ["Twice, then cut.", "Hm, a hair over.", "Write that down."],
  lift: ["Brace... up!", "Breathe out.", "One more set."],
  juggle: ["Don't drop, don't drop.", "And a fourth!", "Eyes up."],
  hug: ["There you are.", "I've got you.", "All better."],
};
const WORK_GENERIC = ["Nearly there.", "Steady now.", "That's the one.", "Again.", "Careful...", "Just like my teacher showed me.", "One more.", "Not yet.", "There we go.", "Hm hm hmm..."];
const RAIN_WORK = ["This rain won't stop me.", "Wet hands, warm heart.", "Rain on the roof, best sound there is.", "The rain gets into everything."];
const RAIN_RUN = ["Oh, here it comes!", "Run for it!", "Ah, my good shirt!", "Inside, quick!", "Typical!"];
const RAIN_SHELTER = ["Under here, quick.", "It'll pass. Probably.", "Smell that rain.", "We'll wait it out.", "Look at it come down!"];
const WATCH = ["Bravo!", "Again!", "{F} is on form tonight.", "Oh, I love this one.", "Shh, this bit's my favourite.", "Hah! Wonderful.", "Play the old one, {F}!"];
const SIT = ["Ahh. That's better.", "My knees thank this bench.", "Lovely spot, this.", "I've watched this square for years.", "The world can wait a minute.", "Just resting my eyes."];
const ELDER_SIT = ["In my day we did it by hand. Well. We still do.", "My knees know the rain before the sky does.", "I taught half this village, you know.", "Young ones, always running."];
const PLAY = ["You're it!", "Can't catch me!", "Not fair!", "Again, again!", "Hide!", "I win!", "Wait for me!", "Ha! Missed!"];
const MORNING = ["Morning, sun.", "Another good one.", "Right. Coffee, then work.", "Mm. Smell the dew.", "Morning, all!"];
const NIGHT = ["Goodnight!", "Sleep well, all.", "My bed's calling.", "Night, then.", "See you at sunrise."];
const SHELTER_DRY = ["Nice to stand a while.", "Hm, quiet today."];
const BOW = ["Thank you, thank you!", "You're too kind!", "One more? Go on then.", "Thank you for listening."];
const LOOK = ["Hm?", "Oh! Hello.", "Mm.", "Lovely day."];

// npc: person, entry: their practice, ctx: { hour, raining, kind, friend, performer }
export function ambientLine(npc, entry, ctx, r) {
  const k = ctx.kind || npc.mode;
  const F = ctx.friend ? ctx.friend.name : "they";
  const fill = (t) => t.replace(/\{F\}/g, F);
  if (k === "run") return pickLine(RAIN_RUN, r);
  if (k === "shelter") return pickLine(ctx.raining ? RAIN_SHELTER : SHELTER_DRY, r);
  if (k === "watch") return ctx.performer ? pickLine(WATCH, r, (t) => t.replace(/\{F\}/g, ctx.performer.name)) : pickLine(WATCH.filter((t) => !t.includes("{F}")), r);
  if (k === "sit") return pickLine(npc.age === "elder" && r < 0.5 ? ELDER_SIT : SIT, r);
  if (k === "play") return pickLine(PLAY, r);
  if (k === "morning") return pickLine(MORNING, r);
  if (k === "night") return pickLine(NIGHT, r);
  if (k === "bow") return pickLine(BOW, r);
  if (k === "look") return pickLine(LOOK, r);
  if (k === "social" || k === "talk") return pickLine(SOLO_SOCIAL, r, fill);
  // working
  if (ctx.raining && r < 0.25) return pickLine(RAIN_WORK, r * 4);
  if (entry && r < 0.22 && !stale(entry.line)) { used(entry.line); return clean(entry.line); }
  const own = entry && MUTTER[entry.act];
  return pickLine(own && r < 0.75 ? own : WORK_GENERIC, Math.random());
}
const SOLO_SOCIAL = ["Did you hear?", "Ha! No!", "Same as always.", "You should come by.", "Tell me everything.", "Really?", "Hah, you're right."];

// ---------------------------------------------------------------------------------------------
// two-line exchanges for villagers chatting with each other. a speaks, b answers.
// {A} speaker, {B} listener, {F} a friend of the speaker who is not here, {V} village,
// {st} speaker's station, {bst} listener's station, {Fwho} friend's practice title
const CHAT = [
  ["How's the {bst} treating you, {B}?", "Stubborn today. Like me."],
  ["Did you see what {F} made this week?", "I did! I don't know how they do it."],
  ["{F} was up before the birds again.", "Ha! When does that one sleep?"],
  ["I'll bring bread round tomorrow.", "The good kind? With seeds?"],
  ["My hands ache today.", "Warm water and salt. Works every time."],
  ["Festival's soon, you know.", "Already? I haven't even mended my good shirt."],
  ["Have you eaten?", "Not since this morning. Is it that obvious?"],
  ["I'm teaching my niece the basics.", "Good. Somebody has to keep it going."],
  ["The light's lovely tonight.", "It always is, here. That's why I stayed."],
  ["You look tired, {B}.", "Long day at the {bst}. Good tired, though."],
  ["Did you hear about {F}?", "No! Tell me everything."],
  ["{F} burned a whole batch yesterday.", "Oh no. Did they laugh?"],
  ["Smells like rain.", "My knee said so this morning."],
  ["I got it right today. First try.", "Ha! Took you long enough."],
  ["A traveller came by asking about my work.", "Me too! Asked a hundred questions."],
  ["Remember when we were apprentices?", "Burned fingers and no sleep. Best years."],
  ["My teacher would have hated this.", "Your teacher hated everything. Lovingly."],
  ["Is it true {F} is a {Fwho} now?", "Has been for years! Where have you been?"],
  ["{V} is busy this season.", "Good. Busy is better than quiet."],
  ["What would you do, if not this?", "This. I'd still do this."],
  ["I swapped some honey for a new handle.", "Fair trade. Honey is half of happiness."],
  ["Look at the swallows!", "Low today. Rain later, mark my words."],
  ["You still owe me a song.", "After supper. Remind me."],
  ["Someone asked if a machine could do my job.", "What did you tell them?", "I said come and try."],
];
const NIGHT_CHAT = [
  ["Look at those stars.", "Makes you feel small, in a good way."],
  ["One more story, then bed.", "You said that an hour ago."],
  ["The lamps look nice tonight.", "{F} trimmed every wick this afternoon."],
  ["Can't sleep either?", "Never before midnight. My head is too full."],
];
const MORNING_CHAT = [
  ["Morning! Sleep well?", "Like a stone. You?"],
  ["Early start today?", "Always. The work listens better early."],
  ["Dew's heavy this morning.", "Good for the gardens."],
];
const RAIN_CHAT = [
  ["Look at it come down.", "The gardens will be happy, at least."],
  ["Think it'll stop?", "Not before supper."],
  ["I left my washing out!", "Oh no. Well, it's rinsed now."],
];
const VISIT_CHAT = [
  ["How's it going, {B}?", "Slowly. The good kind of slow."],
  ["Brought you some tea.", "You're a treasure. Set it there."],
  ["Mind if I watch?", "Stay as long as you like."],
  ["You make it look easy.", "Thirty years of making it look hard first."],
  ["Need a hand?", "Hold this. No, the other end."],
  ["Are you coming to the square later?", "If I finish this, yes."],
];

export function chatExchange(a, b, ctx, r) {
  let set = CHAT;
  if (ctx.visit) set = VISIT_CHAT;
  else if (ctx.raining && r < 0.6) set = RAIN_CHAT;
  else if (ctx.hour >= 21 || ctx.hour < 4) set = r < 0.6 ? NIGHT_CHAT : CHAT;
  else if (ctx.hour < 9 && r < 0.5) set = MORNING_CHAT;
  const F = (a.friends || []).find((f) => f !== b && f.entry) || null;
  const fill = (t) => {
    if (t.includes("{F") && !F) return null;
    return t.replace(/\{A\}/g, a.name).replace(/\{B\}/g, b.name).replace(/\{F\}/g, F ? F.name : "")
      .replace(/\{Fwho\}/g, F ? whoOf(F) : "").replace(/\{V\}/g, ctx.villageName || "The village")
      .replace(/\{st\}/g, stOf(a)).replace(/\{bst\}/g, stOf(b));
  };
  const n = set.length, start = Math.floor(r * n) % n;
  for (let k = 0; k < n; k++) {
    const ex = set[(start + k) % n];
    const q = fill(ex[0]);
    if (!q || stale(q)) continue;
    const ans = ex.slice(1).map(fill);
    if (ans.some((x) => !x)) continue;
    used(q);
    return [q, ...ans];
  }
  return [pickLine(SOLO_SOCIAL, r), pickLine(["Hah, you're right.", "Really?", "Same as always."], Math.random())];
}

// ---------------------------------------------------------------------------------------------
// player conversations
const CAT_TIPS = {
  earth: ["Feel the clay before you trust it. Too wet and it slumps by noon.", "A wall tells you where it wants to lean. You just have to listen."],
  fire: ["Colour tells you the heat. Cherry red, then orange, then the yellow that bites.", "Never quench in a hurry. Metal remembers being rushed."],
  wood: ["Every board has a story in the grain. Read it before you cut.", "Sharp tools are safe tools. Dull ones make you push."],
  fiber: ["Tension is everything. Too tight and it puckers, too loose and it sags.", "Count your threads, then count them again."],
  clay: ["Centre the clay and the rest follows. Centre yourself first.", "Glaze looks like nothing until the fire tells the truth."],
  food: ["Taste as you go. A recipe is a rumour until your tongue agrees.", "Good bread needs time more than it needs you."],
  land: ["Look at the weeds. They tell you what the soil is missing.", "Plant when the ground is warm to the back of your hand."],
  water: ["Watch the birds. They find the fish before you do.", "Respect the tide. It does not care how good you are."],
  care: ["Mostly it's listening. The rest is knowing when to be quiet.", "Warm hands first. Nobody trusts cold hands."],
  teach: ["Let them get it wrong once. They remember that better.", "Show, then do it together, then watch. Never skip the middle."],
  stage: ["The audience is half the song. Every night a different half.", "Breathe before the line, not during it."],
  art: ["Squint. If it works blurry, it works.", "Stop one stroke before you think you're done."],
  spirit: ["The words are old. The people saying them are new every time.", "Showing up is most of it."],
  guard: ["Check your knots, then let someone else check them.", "Calm is contagious. So is panic. Choose."],
  repair: ["Find out why it broke before you fix it.", "Keep every screw in a saucer. Every one."],
  beast: ["Move slow, speak low. They know your mood before you do.", "Every animal has a bad day. Give them room."],
  wild: ["Leave the place better than you found it.", "Tell someone where you're going. Always."],
  moment: ["Be there. That's most of it.", "Some things only count if a person does them."],
  body: ["Warm up. Even the old champions warm up.", "Breathe out on the effort."],
  heritage: ["We learned it from our grandmothers. They'd scold us for every shortcut.", "Change a little, keep the heart."],
  play: ["The best games have rules you make up halfway.", "Whoever's smallest gets a head start. That's the rule."],
  field: ["Write it down while it's fresh. Memory lies by supper.", "Look at the ground, then look again."],
  service: ["Notice the small thing. That's the whole job.", "Remember how they like it. People feel that."],
  sound: ["Tap it and listen. Wood tells you where it wants to be thin.", "An instrument isn't finished until someone plays it for a year."],
};
const LIFE = [
  "I keep a little garden behind the house. Mostly snails, honestly.",
  "My grandmother did this too. I still use her stool.",
  "I sing while I work when nobody's around. Badly.",
  "I've got a cat who thinks the workshop is hers. She's probably right.",
  "Some days I forget to eat. The work just takes me.",
  "I traded a week's work for my first good tools. Best trade I ever made.",
  "I once walked three days to learn one trick from an old master.",
  "When I can't sleep I come out here and just sit with it.",
  "My first piece was terrible. I keep it on the shelf to stay humble.",
  "There's a festival every autumn. I always say I won't dance. I always dance.",
  "My neighbours bring me soup when the work runs late. I don't deserve them.",
  "I wanted to be a sailor once. Then I tried this, and that was that.",
];
const RHYTHM = {
  lark: ["I'm up before the birds most days. The work listens better then.", "By the time the village wakes I've done half a day."],
  owl: ["Don't come too early. I'm no use to anyone before nine.", "I do my best thinking after the lamps are lit."],
  kid: ["I have to be in by dark. It's the rule. I hate the rule."],
  elder: ["I've been at this longer than most of this village has been alive.", "My knees retired years ago. My hands never will."],
  performer: ["Come back after dark. That's when we play properly, with the whole square listening."],
};

// gossip about a friend: true to their real habits and where they are right now
function gossipLines(npc) {
  const out = [];
  for (const F of npc.friends || []) {
    if (!F.entry) continue;
    const st = WORLD.statusOf ? WORLD.statusOf(F) : "";
    const who = whoOf(F), fst = stOf(F);
    const trait = F.chrono === "lark" ? `${F.name} is always the first one up. Already at it by dawn, every day.`
      : F.chrono === "owl" ? `${F.name} never sleeps before midnight. You'll see their lamp on.`
      : F.soc > 0.8 ? `${F.name} knows everyone's business. Ask them anything.`
      : F.soc < 0.4 ? `${F.name} keeps to themselves, but ask a question and you'll get an hour.`
      : F.dil > 0.85 ? `${F.name} works harder than anyone here. Somebody make them rest.`
      : `${F.name} is the kindest person in the village. Don't tell them I said so.`;
    out.push({ key: "g:" + F.i, text: `Have you met ${F.name}? The ${who}, by the ${fst}. ${trait}` });
    if (st) out.push({ key: "s:" + F.i, text: `If you want ${F.name}, they're ${st}. Tell them I sent you.` });
    out.push({ key: "q:" + F.i, text: `${F.name} always says, "${clean(F.entry.line)}" Every single time.` });
  }
  return out;
}

// Build a whole conversation (array of {text, kind}) for pressing E on an NPC.
export function converse(npc, entry, ctx) {
  const lines = [];
  const mem = npc.mem;
  const meet = mem.met;
  const band = timeBand(ctx.hour);
  const r = ctx.rand || Math.random;
  const cat = CATS[entry.cat] || CATS[0];
  const day = WORLD.day ? WORLD.day() : 1;
  const nm = ctx.playerName || youName() || "friend";
  const P = (t) => t.replace(/\{P\}/g, nm);
  if (!mem.said) mem.said = [];
  const said = new Set(mem.said);
  const remember = (k) => { if (!said.has(k)) { said.add(k); mem.said.push(k); if (mem.said.length > 24) mem.said.shift(); } };

  if (npc.companion) {
    const host = ctx.host || npc.host;
    const hn = host ? host.name : "them";
    lines.push({ text: pickLine(GREET[band], r()), kind: "say" });
    lines.push({ text: companionIntro(npc, entry, hn), kind: "say" });
    if (host) lines.push({ text: pickLine([`You should talk to ${hn}, the ${roleOf(entry)}. Nobody does it like them.`, `${hn} is the real expert. Go on, say hello.`, `Ask ${hn} about it. They light up.`], r()), kind: "say" });
    return lines;
  }

  if (!meet) {
    lines.push({ text: `${pickLine(GREET[band], r())} I'm ${npc.name}, ${roleWithArticle(entry)}.`, kind: "say" });
    lines.push({ text: clean(entry.desc), kind: "narrate" });
    lines.push({ text: clean(entry.line), kind: "say" });
    lines.push({ text: clean(entry.why), kind: "why" });
    if (entry.origin && entry.origin !== "Worldwide") lines.push({ text: `This practice comes from ${entry.origin}.`, kind: "narrate" });
    remember("line"); remember("desc"); remember("why0");
    mem.lastTalk = { day, h: ctx.hour | 0, rain: !!ctx.raining };
    return lines;
  }

  const f = Math.max(1, Math.min(5, mem.friend | 0));
  // situational narration: what they are doing as you walk up
  const doing = npc.chatPrev || npc.mode;
  if (doing === "sit" && r() < 0.7) lines.push({ text: `${npc.name} pats the bench beside them.`, kind: "narrate" });
  else if (doing === "work" && r() < 0.35) lines.push({ text: `${npc.name} sets the work down and wipes their hands.`, kind: "narrate" });
  else if (ctx.raining && r() < 0.5) lines.push({ text: `${npc.name} shakes the rain from their sleeves.`, kind: "narrate" });

  // greeting, aware of when you last talked
  const last = mem.lastTalk;
  let greet;
  if (last && last.day === day) greet = P(pickLine(AGAIN_TODAY, r()));
  else if (last && day - last.day >= 3) greet = P(pickLine(LONG_GONE, r()));
  else greet = P(pickLine(GREET_KNOWN[f], r()));
  lines.push({ text: greet, kind: "say" });

  // a memory callback
  const cb = [];
  if (last && last.rain && !ctx.raining && last.day !== day) cb.push({ key: "", text: "Last time you came by it was pouring. Nicer today, isn't it?" });
  if (mem.practised && !said.has("practised")) cb.push({ key: "practised", text: `I still think about you trying the ${prettyStation(entry.station)}. Your hands were getting it, you know.` });
  if (mem.visits === 4 && !said.has("v5")) cb.push({ key: "v5", text: "That's five visits now. I'm counting. You're practically family." });
  if (f >= 4 && !said.has("f4")) cb.push({ key: "f4", text: `I don't say this to many people, ${nm}, but I'm glad you found us.` });
  if (cb.length) { const c = cb[Math.floor(r() * cb.length)]; lines.push({ text: c.text, kind: "say" }); if (c.key) remember(c.key); }

  // topics they could talk about, each told once before any repeats
  const topics = [];
  topics.push({ key: "line", text: clean(entry.line) });
  topics.push({ key: "why1", text: `People ask why a machine can't do this. ${clean(entry.why)}` });
  topics.push({ key: "why2", text: `You want to know the secret? ${clean(entry.why)} That's it. That's the whole secret.` });
  const tips = CAT_TIPS[cat.id] || [];
  tips.forEach((t, k) => topics.push({ key: "tip" + k, text: t }));
  if (entry.origin && entry.origin !== "Worldwide") topics.push({ key: "origin", text: `It came to me hand to hand, the way it has always travelled from ${entry.origin}. Nobody ever wrote the important parts down.` });
  if (ctx.villageName) topics.push({ key: "village", text: `${ctx.villageName} is ${article(cat.name)} ${cat.name} village, through and through. ${cat.blurb}` });
  const rh = npc.performer ? RHYTHM.performer : npc.age === "elder" ? RHYTHM.elder : npc.age === "kid" ? RHYTHM.kid : RHYTHM[npc.chrono];
  if (rh) topics.push({ key: "rhythm", text: rh[npc.i % rh.length] });
  topics.push({ key: "life", text: LIFE[(npc.i * 7) % LIFE.length] });
  for (const g of gossipLines(npc)) topics.push(g);
  if (!npc.friends || !npc.friends.length) {
    if (ctx.neighbour) { const n = ctx.neighbour; topics.push({ key: "n:" + n.name, text: `Have you met ${n.name}? ${n.who} over by the ${prettyStation(n.station)}. Lovely hands.` }); }
  }
  // time and weather (not remembered, always fresh to the moment)
  const moment = [];
  if (ctx.raining) moment.push(pickLine(["Good weather for staying close to the fire.", "The rain gets into everything. Even the bread.", "Rain on the roof, best sound there is."], r()));
  else if (band === "evening") moment.push(pickLine(["After work everyone drifts to the square. Come along if you like.", "Watch the sky in a bit. It goes all peach and violet."], r()));
  else if (band === "morning" && ctx.hour < 8) moment.push("I like the hour before everyone wakes. The work listens better.");
  else if (band === "night") moment.push("You shouldn't be out this late. Then again, neither should I.");

  // choose: prefer untold stories; gossip and craft alternate
  const fresh = topics.filter((t) => !said.has(t.key));
  const pool = fresh.length >= 2 ? fresh : topics;
  const order = pool.slice().sort((a, b) => hashStr(a.key + mem.visits) - hashStr(b.key + mem.visits));
  let n = 0, aboutF = "";
  for (const t of order) {
    if (n >= 2) break;
    if (stale(t.text)) continue;
    const f2 = t.key.includes(":") ? t.key.slice(2) : "";
    if (f2 && f2 === aboutF) continue; // one story per friend per conversation
    if (f2) aboutF = f2;
    used(t.text); remember(t.key);
    lines.push({ text: t.text, kind: "say" }); n++;
  }
  if (moment.length && r() < 0.5) lines.push({ text: moment[0], kind: "say" });

  if (f >= 2 && !mem.practised) lines.push({ text: pickLine(["You've been around enough. Want to try? I'll guide your hands.", "Here, take this. Go on, I'll show you.", "Want a go? Nobody learns this by watching."], r()), kind: "offer" });
  else lines.push({ text: pickLine(FAREWELL[band], r()), kind: "say" });
  mem.lastTalk = { day, h: ctx.hour | 0, rain: !!ctx.raining };
  return lines;
}

function companionIntro(npc, entry, hn) {
  const t = entry.act;
  if (t === "teach") return pick([`I'm ${npc.name}. ${hn} is teaching me. You can't learn this from a screen, you have to be shown.`, `I'm ${npc.name}, ${hn}'s student. I got it right twice today!`], npc.i * 0.37 % 1);
  if (t === "care") return pick([`I'm ${npc.name}. ${hn} looks after me. It matters that it's a person.`, `I'm ${npc.name}. I come to ${hn} every week. I always feel lighter after.`], npc.i * 0.37 % 1);
  if (t === "hug" || t === "dance") return `I'm ${npc.name}. Some things you only do with someone, and ${hn} is my someone.`;
  if (t === "tend_animal") return `I'm ${npc.name}. I help ${hn} with the animals. They like ${hn} better, but they put up with me.`;
  if (t === "talk") return `I'm ${npc.name}. ${hn} and I talk every day. Best part of it.`;
  return `I'm ${npc.name}. I come here for ${hn}. It's better with two.`;
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}
