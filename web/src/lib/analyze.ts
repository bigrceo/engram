// Reads a ChatGPT or Claude export entirely in this browser and works out what the AI knows about you.
// Nothing here touches the network.
import { extractFacts } from "../../../core/core.js";

export type Report = {
  source: "ChatGPT" | "Claude" | "Your AI";
  convos: number; messages: number; words: number; since: number | null;
  peakHour: number | null; nightShare: number; busiestDay: string | null;
  themes: { name: string; share: number }[];
  title: string; line: string; quirk: string; thanks: number;
  facts: string[];
};
type Msg = { text: string; t: number | null; conv: number };

// ---------------------------------------------------------------- zip (store + deflate, zip64 sizes)
async function unzipEntry(file: File, want: RegExp): Promise<string | null> {
  const tailLen = Math.min(file.size, 70_000);
  const tail = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
  let eocd = -1;
  for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("This doesn't look like a zip file.");
  let cdCount = tail.getUint16(eocd + 10, true), cdSize = tail.getUint32(eocd + 12, true), cdOff = tail.getUint32(eocd + 16, true);
  if (cdOff === 0xffffffff || cdCount === 0xffff) {
    const loc = eocd - 20;
    if (loc >= 0 && tail.getUint32(loc, true) === 0x07064b50) {
      const z64 = Number(tail.getBigUint64(loc + 8, true));
      const r = new DataView(await file.slice(z64, z64 + 56).arrayBuffer());
      cdCount = Number(r.getBigUint64(32, true)); cdSize = Number(r.getBigUint64(40, true)); cdOff = Number(r.getBigUint64(48, true));
    }
  }
  const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
  const td = new TextDecoder();
  let p = 0;
  for (let n = 0; n < cdCount && p < cd.byteLength; n++) {
    if (cd.getUint32(p, true) !== 0x02014b50) break;
    const method = cd.getUint16(p + 10, true);
    let csize = cd.getUint32(p + 20, true), usize = cd.getUint32(p + 24, true);
    const nl = cd.getUint16(p + 28, true), xl = cd.getUint16(p + 30, true), cl = cd.getUint16(p + 32, true);
    let off = cd.getUint32(p + 42, true);
    const name = td.decode(new Uint8Array(cd.buffer, p + 46, nl));
    let x = p + 46 + nl;
    const xe = x + xl;
    while (x + 4 <= xe) {
      const id = cd.getUint16(x, true), sz = cd.getUint16(x + 2, true);
      if (id === 1) {
        let q = x + 4;
        if (usize === 0xffffffff) { usize = Number(cd.getBigUint64(q, true)); q += 8; }
        if (csize === 0xffffffff) { csize = Number(cd.getBigUint64(q, true)); q += 8; }
        if (off === 0xffffffff) { off = Number(cd.getBigUint64(q, true)); }
      }
      x += 4 + sz;
    }
    p = xe + cl;
    if (!want.test(name)) continue;
    const lh = new DataView(await file.slice(off, off + 30).arrayBuffer());
    const start = off + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
    const blob = file.slice(start, start + csize);
    if (method === 0) return await blob.text();
    if (method !== 8) throw new Error("Unsupported zip compression.");
    const stream = blob.stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return await new Response(stream).text();
  }
  return null;
}

export async function readExport(file: File, onStep: (s: string) => void): Promise<Report> {
  let text: string | null;
  if (/\.zip$/i.test(file.name) || file.type.includes("zip")) {
    onStep("Opening your export…");
    text = await unzipEntry(file, /(^|\/)conversations\.json$/);
    if (!text) throw new Error("No conversations.json inside this zip. Is it the ChatGPT or Claude export?");
  } else text = await file.text();
  onStep("Reading your conversations…");
  await new Promise((r) => setTimeout(r, 30));
  const data = JSON.parse(text);
  if (!Array.isArray(data)) throw new Error("Unexpected file format.");
  const msgs: Msg[] = [];
  let source: Report["source"] = "ChatGPT";
  data.forEach((c: Record<string, unknown>, ci: number) => {
    if (c.mapping && typeof c.mapping === "object") {
      for (const node of Object.values(c.mapping as Record<string, { message?: { author?: { role?: string }; content?: { parts?: unknown[] }; create_time?: number } }>)) {
        const m = node?.message;
        if (m?.author?.role !== "user") continue;
        const t = (m.content?.parts || []).filter((x) => typeof x === "string").join("\n");
        if (t.trim()) msgs.push({ text: t, t: m.create_time ? m.create_time * 1000 : (c.create_time as number) * 1000 || null, conv: ci });
      }
    } else if (Array.isArray(c.chat_messages)) {
      source = "Claude";
      for (const m of c.chat_messages as { sender?: string; text?: string; created_at?: string; content?: { text?: string }[] }[]) {
        if (m.sender !== "human") continue;
        const t = m.text || (m.content || []).map((x) => x.text || "").join("\n");
        if (t.trim()) msgs.push({ text: t, t: m.created_at ? Date.parse(m.created_at) : null, conv: ci });
      }
    }
  });
  if (!msgs.length) throw new Error("We couldn't find any of your messages in this file.");
  onStep(`Found ${msgs.length.toLocaleString()} messages. Working out who you are…`);
  await new Promise((r) => setTimeout(r, 30));
  return build(source, data.length, msgs);
}

// ---------------------------------------------------------------- themes
const THEMES: [string, string, RegExp][] = [
  ["Code", "Builder", /\b(code|python|javascript|typescript|react|sql|api|bug|error|function|deploy|server|github|regex|css|html|script|database|docker|excel formula)\b/i],
  ["Work", "Hustler", /\b(resume|cv|cover letter|interview|boss|manager|salary|meeting|client|linkedin|job|promotion|coworker|colleague|presentation|slides|boulot|entretien|réunion)\b/i],
  ["Money", "Investor", /\b(budget|invest|stock|crypto|bitcoin|tax|taxes|loan|mortgage|savings|portfolio|etf|dividend|rent|debt|impôts|argent|bourse)\b/i],
  ["Health", "Athlete", /\b(workout|gym|run|running|marathon|protein|calories|diet|weight|sleep|doctor|symptom|pain|muscle|fitness|yoga|santé|sport|médecin)\b/i],
  ["Food", "Chef", /\b(recipe|cook|cooking|dinner|lunch|bake|baking|chicken|pasta|vegan|vegetarian|meal|kitchen|oven|recette|cuisine|dîner)\b/i],
  ["Love", "Romantic", /\b(girlfriend|boyfriend|wife|husband|partner|crush|date|dating|relationship|breakup|ex|text her|text him|anniversary|copine|copain|couple)\b/i],
  ["Family", "Parent", /\b(kid|kids|son|daughter|baby|toddler|mom|dad|mother|father|parents|family|pregnan|fils|fille|enfant|maman|papa)\b/i],
  ["Travel", "Explorer", /\b(trip|travel|flight|hotel|itinerary|visa|airport|vacation|holiday|tokyo|paris|london|beach|road trip|voyage|vacances)\b/i],
  ["Writing", "Wordsmith", /\b(rewrite|essay|story|poem|caption|tweet|blog|article|email|paragraph|proofread|tone|novel|lyrics|rédige|réécris)\b/i],
  ["Learning", "Scholar", /\b(explain|homework|exam|study|course|history|math|physics|chemistry|biology|philosophy|theorem|learn|lecture|devoir|examen|explique)\b/i],
  ["Art & design", "Artist", /\b(design|logo|drawing|art|music|song|guitar|piano|photo|video|edit|color palette|font|illustration|image)\b/i],
  ["Feelings", "Overthinker", /\b(anxious|anxiety|stress|stressed|sad|lonely|overthinking|motivation|therapy|feel like|depressed|confidence|burnout|angoisse|triste)\b/i],
  ["Home", "Homemaker", /\b(apartment|house|clean|cleaning|plant|plants|garden|furniture|repair|car|lease|landlord|moving|appartement|maison)\b/i],
  ["Fun", "Player", /\b(game|gaming|movie|film|series|netflix|anime|manga|joke|meme|book recommendation|playlist|pokemon|minecraft)\b/i],
];
const HOURS = (h: number) => (h < 5 ? "Night-Owl" : h < 9 ? "Early-Bird" : h < 12 ? "Morning" : h < 14 ? "Lunch-Break" : h < 18 ? "Afternoon" : h < 22 ? "Evening" : "Midnight");

const QUIRKS: [RegExp, (n: number) => string][] = [
  [/\b(shorter|more concise|make it short|too long|tl;?dr|plus court|résume)\b/i, (n) => `asked it to make things shorter ${n} times`],
  [/\b(fix|doesn'?t work|not working|error|bug|marche pas)\b/i, (n) => `said "it doesn't work" ${n} times`],
  [/\b(rewrite|rephrase|reword|reformule|réécris)\b/i, (n) => `asked for a rewrite ${n} times`],
  [/\b(explain like|eli5|simple terms|simply|simplement)\b/i, (n) => `asked for the simple version ${n} times`],
  [/\b(translate|in french|in english|traduis|en anglais)\b/i, (n) => `asked for a translation ${n} times`],
  [/\b(is it normal|should i be worried|is this bad|c'est normal)\b/i, (n) => `asked "is this normal?" ${n} times`],
  [/\b(sorry|my bad|désolé)\b/i, (n) => `apologised to it ${n} times`],
];

function build(source: Report["source"], convos: number, msgs: Msg[]): Report {
  const hours = new Array(24).fill(0), days = new Array(7).fill(0);
  const counts = new Map<string, number>();
  let words = 0, thanks = 0, since: number | null = null, timed = 0, night = 0;
  const quirk = new Array(QUIRKS.length).fill(0);
  const facts: string[] = [];
  for (const m of msgs) {
    words += m.text.split(/\s+/).filter(Boolean).length;
    if (/\b(thank you|thanks|thx|merci|ty)\b/i.test(m.text)) thanks++;
    if (m.t) {
      const d = new Date(m.t);
      hours[d.getHours()]++; days[d.getDay()]++; timed++;
      if (d.getHours() < 5) night++;
      if (!since || m.t < since) since = m.t;
    }
    const head = m.text.slice(0, 600);
    for (const [name, , re] of THEMES) if (re.test(head)) counts.set(name, (counts.get(name) || 0) + 1);
    QUIRKS.forEach(([re], i) => { if (re.test(head)) quirk[i]++; });
    if (m.text.length < 1200 && facts.length < 400) facts.push(...extractFacts(m.text));
  }
  return finish(source, convos, msgs.length, words, since, timed ? hours.indexOf(Math.max(...hours)) : null, timed ? night / timed : 0,
    timed ? ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"][days.indexOf(Math.max(...days))] : null, counts, quirk, thanks, facts);
}

function finish(source: Report["source"], convos: number, messages: number, words: number, since: number | null, peakHour: number | null, nightShare: number, busiestDay: string | null, counts: Map<string, number>, quirk: number[], thanks: number, facts: string[]): Report {
  const total = [...counts.values()].reduce((a, b) => a + b, 0) || 1;
  const themes = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, n]) => ({ name, share: n / total }));
  const top = THEMES.find((t) => t[0] === themes[0]?.name);
  const second = THEMES.find((t) => t[0] === themes[1]?.name);
  const noun = top ? top[1] : "Wanderer";
  const adj = peakHour == null ? (second ? second[0] + "-Loving" : "Curious") : HOURS(peakHour);
  const qi = quirk.indexOf(Math.max(...quirk));
  const q = quirk[qi] > 2 ? QUIRKS[qi][1](quirk[qi]) : thanks > 5 ? `said thank you ${thanks} times` : "keeps it short and to the point";
  const novels = words / 90_000;
  const line = [
    themes[0] && `Mostly ${themes[0].name.toLowerCase()}${themes[1] ? `, then ${themes[1].name.toLowerCase()}` : ""}.`,
    peakHour != null && `Peaks at ${fmtHour(peakHour)}${busiestDay ? ` on ${busiestDay}` : ""}.`,
    novels >= 0.5 && `Wrote ${novels >= 1.5 ? Math.round(novels) + " novels'" : "half a novel's"} worth of words to it.`,
  ].filter(Boolean).join(" ");
  const uniq = [...new Map(facts.map((f) => [f.toLowerCase(), f])).values()];
  return { source, convos, messages, words, since, peakHour, nightShare, busiestDay, themes, title: `The ${adj} ${noun}`, line, quirk: q, thanks, facts: uniq.slice(0, 200) };
}
export const fmtHour = (h: number) => (h === 0 ? "midnight" : h === 12 ? "noon" : h < 12 ? `${h} a.m.` : `${h - 12} p.m.`);

// ---------------------------------------------------------------- the 20-second version: paste what ChatGPT says about you
export const ASK_PROMPT = `Based on everything you know about me from our past chats and your memory, list the facts you know about me: my job, where I live, my habits, my interests, the people in my life, my goals, my quirks. One short fact per line, written as "I ..." or "My ...". No intro, no outro.`;

export function fromPaste(text: string): Report {
  const facts = extractFacts(text, { bullets: true }).map((f) => f.replace(/^(the user|user) (is|has|likes|works)/i, (_, __, v) => `I ${v === "is" ? "am" : v === "has" ? "have" : v.replace(/s$/, "")}`));
  if (facts.length < 2) throw new Error("Paste the list your AI wrote about you (at least a few lines).");
  const counts = new Map<string, number>();
  for (const f of facts) for (const [name, , re] of THEMES) if (re.test(f)) counts.set(name, (counts.get(name) || 0) + 1);
  if (!counts.size) counts.set("Learning", 1);
  return finish("Your AI", 0, 0, 0, null, null, 0, null, counts, new Array(QUIRKS.length).fill(0), 0, facts);
}

export const SAMPLE: Report = {
  source: "ChatGPT", convos: 1284, messages: 9312, words: 318_400, since: Date.parse("2023-03-14"), peakHour: 1, nightShare: 0.31, busiestDay: "Sundays",
  themes: [{ name: "Code", share: 0.34 }, { name: "Money", share: 0.21 }, { name: "Health", share: 0.17 }, { name: "Love", share: 0.15 }, { name: "Food", share: 0.13 }],
  title: "The Night-Owl Builder", line: "Mostly code, then money. Peaks at 1 a.m. on Sundays. Wrote 4 novels' worth of words to it.", quirk: `said "it doesn't work" 412 times`, thanks: 388,
  facts: ["I'm building a side project in Next.js", "I run 10k every Saturday morning", "My girlfriend is vegetarian", "I'm saving for an apartment in Lyon", "I hate long emails", "I take my coffee black", "My cat is called Miso", "I work night shifts twice a week"],
};
