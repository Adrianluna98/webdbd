// Actualiza data/codes.json con los códigos de Dead by Daylight.
// Fuentes:
//   - nightlight.gg/codes: qué códigos están activos, cuándo vencen y cuáles ya vencieron.
//   - deadbydaylight.wiki.gg: nombre e imagen de cada recompensa (amuletos, insignias, estandartes) y fechas.
// Reglas:
//   - Agrega los códigos activos nuevos.
//   - Actualiza la fecha de vencimiento de los que ya están.
//   - Saca los vencidos (los que nightlight marca como vencidos o cuya fecha ya pasó).
//   - Los códigos cargados a mano se conservan con su texto e imagen.
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'data', 'codes.json');
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; webdbd-codes-bot/1.0; +https://github.com/Adrianluna98/webdbd)' };
const WIKI = 'https://deadbydaylight.wiki.gg';
const WIKI_PAGES = { Charms: 'Amuleto', Badges: 'Insignia', Banners: 'Estandarte' };
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const RARITY = /\s+(Common|Uncommon|Very Rare|Ultra Rare|Utra Rare|Rare|Legendary|Ascended|Event|Visceral)\b/;
const BP_IMG = 'img/currency/IconCurrency_bloodpoints.webp';
const GENERIC_IMG = 'img/help/IconHelp_cosmetic_sets.webp';

const ymd = d => d.toISOString().slice(0, 10);
const today = ymd(new Date());
const clean = h => h.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&')
  .replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

async function get(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.text();
}

// ---------- nightlight.gg ----------
// "1 January 27" / "6 December" -> "2027-01-01" / próxima fecha con ese día y mes
function nlDate(s, past = false) { // past: fecha de alta (nunca en el futuro)
  const m = s.trim().match(/^(\d{1,2}) ([A-Za-z]+)(?: (\d{2,4}))?$/);
  const mo = m && MONTHS.indexOf(m[2].toLowerCase());
  if (!m || mo < 0) return null;
  let y = m[3] ? +m[3] : new Date().getUTCFullYear();
  if (y < 100) y += 2000;
  let d = new Date(Date.UTC(y, mo, +m[1]));
  if (!m[3] && past && ymd(d) > ymd(new Date())) d = new Date(Date.UTC(y - 1, mo, +m[1]));
  if (!m[3] && !past && ymd(d) < ymd(new Date(Date.now() - 180 * 864e5))) d = new Date(Date.UTC(y + 1, mo, +m[1]));
  return ymd(d);
}
async function readNightlight() {
  // nightlight rechaza el fetch de Node (403) pero acepta curl con el mismo User-Agent
  const html = require('child_process').execFileSync('curl', ['-sfL', '--max-time', '30', '-A', UA['User-Agent'], 'https://nightlight.gg/codes'], { encoding: 'utf8', maxBuffer: 2e7 });
  const active = {}, expired = new Set();
  // Cada tarjeta: título, <div class="_code_... [_expired_...]">CODIGO</div>, y "Expires: 6 December" / "Expires: N/A" / "Expired 25 November"
  for (const m of html.matchAll(/_title_[^"]*">([\s\S]*?)<\/div>[\s\S]*?class="(_code_[^"]*)">([A-Z0-9]+)<([\s\S]*?)Added: (?:<!-- -->)?([^<]+)/g)) {
    const [, rawTitle, cls, code, rest, addedTxt] = m;
    if (/_expired/.test(cls) || /Expired/.test(rest)) { expired.add(code); continue; }
    const exp = rest.match(/Expires: (?:<!-- -->)?([^<]+)/)?.[1].trim();
    active[code] = { title: clean(rawTitle).replace(/^New:\s*/, ''), until: exp && exp !== 'N/A' ? nlDate(exp) : null, added: nlDate(addedTxt, true) };
  }
  if (Object.keys(active).length < 3) throw new Error('nightlight: no se encontraron códigos (¿cambió la página?)');
  return { active, expired };
}

// ---------- wiki ----------
function wikiWhen(text) { // texto después del código -> { start, end }
  const t = text.slice(0, 70);
  const dates = [...t.matchAll(/(\d{1,2})\s+([A-Za-z]+)\s?(\d{4})?/g)]
    .map(m => ({ d: +m[1], mo: MONTHS.indexOf(m[2].toLowerCase()), y: m[3] && +m[3] })).filter(x => x.mo >= 0);
  const mk = (x, y) => ymd(new Date(Date.UTC(x.y || y, x.mo, x.d)));
  const last = dates.at(-1);
  if (/^\s*starting/.test(t) && dates[0]?.y) return { start: mk(dates[0]) };
  if (last?.y) return { start: mk(dates[0], last.y), end: mk(last) };
  let m = t.match(/in ([A-Za-z]+) (\d{4})/);
  if (m && MONTHS.includes(m[1].toLowerCase())) return { end: ymd(new Date(Date.UTC(+m[2], MONTHS.indexOf(m[1].toLowerCase()) + 1, 0))) };
  if ((m = t.match(/\b(20\d\d)\b/))) return { end: `${m[1]}-12-31` };
  return {};
}
async function readWiki() {
  const found = {};
  for (const [page, type] of Object.entries(WIKI_PAGES)) {
    const json = JSON.parse(await get(`${WIKI}/api.php?` + new URLSearchParams({ action: 'parse', page, prop: 'text', format: 'json' })));
    for (const tr of json.parse.text['*'].match(/<tr[\s\S]*?<\/tr>/g) || []) {
      const text = clean(tr);
      const name = text.match(RARITY) ? text.slice(0, text.search(RARITY)) : '';
      const src = tr.match(/<img[^>]+src="([^"]+)"/)?.[1];
      for (const m of text.matchAll(/via code "([A-Z0-9]+)"([^.]*)/g)) {
        const c = found[m[1]] ||= { items: [] };
        Object.assign(c, wikiWhen(m[2]));
        if (name && !c.items.some(i => i.name === name))
          c.items.push({ type, name, img: src ? (src.startsWith('/') ? WIKI + src : src) : null });
      }
    }
  }
  return found;
}

// ---------- unir ----------
function newEntry(code, nl, w) {
  if (w?.items.length) return { code, reward: w.items.map(i => `${i.type} "${i.name}"`).join(' + '), img: w.items.find(i => i.img)?.img || GENERIC_IMG };
  const bp = nl?.title.match(/(\d+)k Bloodpoints/i);
  if (bp) return { code, reward: `${bp[1]}.000 puntos de sangre`, img: BP_IMG };
  const shards = nl?.title.match(/(\d+) Iridescent Shards/i);
  if (shards) return { code, reward: `${shards[1]} fragmentos iridiscentes`, img: GENERIC_IMG };
  return { code, reward: nl?.title || code, img: GENERIC_IMG };
}

async function main() {
  const codes = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const [nl, wiki] = await Promise.all([
    readNightlight().catch(e => (console.warn('[aviso]', e.message), null)),
    readWiki().catch(e => (console.warn('[aviso] wiki:', e.message), {})),
  ]);
  if (!nl && !Object.keys(wiki).length) throw new Error('No respondió ninguna fuente; no se toca nada.');

  const have = new Map(codes.map(c => [c.code, c]));
  const added = [];

  // Fechas de vencimiento: manda nightlight; si no la tiene, la wiki.
  for (const c of codes) {
    if (nl?.active[c.code]) c.until = nl.active[c.code].until; // nightlight lo da activo: su fecha (o null si no vence)
    else if (wiki[c.code]?.end) c.until = wiki[c.code].end;
    // Fecha de alta: la de nightlight o el inicio en la wiki (si no hay, el código se considera antiguo)
    c.added ||= nl?.active[c.code]?.added || wiki[c.code]?.start || undefined;
  }
  // Nuevos desde nightlight (activos)
  for (const [code, info] of Object.entries(nl?.active || {})) {
    if (have.has(code) || (info.until && info.until < today)) continue;
    const e = { ...newEntry(code, info, wiki[code]), until: info.until || null, added: info.added || today };
    codes.push(e); have.set(code, e); added.push(code);
  }
  // Nuevos que solo están en la wiki: solo si tienen fecha de fin clara y vigente
  for (const [code, w] of Object.entries(wiki)) {
    if (have.has(code) || nl?.expired.has(code) || !w.end || w.end < today || (w.start && w.start > today) || !w.items.length) continue;
    const e = { ...newEntry(code, null, w), until: w.end, added: w.start || today };
    codes.push(e); have.set(code, e); added.push(code);
  }
  // Vencidos
  const removed = [];
  const kept = codes.filter(c => {
    const gone = nl?.expired.has(c.code) || (c.until && c.until < today);
    if (gone) removed.push(c.code);
    return !gone;
  });

  const out = JSON.stringify(kept, null, 1) + '\n';
  if (out !== fs.readFileSync(FILE, 'utf8')) fs.writeFileSync(FILE, out);
  console.log(`nightlight: ${nl ? Object.keys(nl.active).length + ' activos' : 'sin datos'} · wiki: ${Object.keys(wiki).length}`);
  console.log(`nuevos: ${added.join(', ') || '—'}`);
  console.log(`vencidos: ${removed.join(', ') || '—'}`);
}

main().catch(e => { console.error(e.message); process.exit(1); });
