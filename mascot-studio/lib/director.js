// Mise en scene automatique : texte libre -> script balise. Regles simples, aucun LLM.

const RULES = [
  ['tired', /\b(ugh|tired|exhausted|sleep|burn(ed|t)? ?out|again\?|3 ?am|all night|broke)\b/i],
  ['angry', /\b(hate|angry|annoy|stupid|scam|worst|sick of|never works?)\b/i],
  ['sad', /\b(sad|lost|fail(ed|ure)?|nothing|zero|nobody|quit|gave up)\b/i],
  ['surprised', /\b(wait|what\b|wow|whoa|no way|seriously|really\?|insane|crazy|suddenly)\b/i],
  ['happy', /\b(yes|love|finally|it works|done|i won|we won|ready|congrat|made \$|first sale)/i],
  ['thinking', /\b(maybe|what if|how|why|think|wonder|imagine|secret|truth)\b/i],
];

function emotionOf(s) {
  for (const [emo, re] of RULES) if (re.test(s)) return emo;
  if (/!\s*$/.test(s)) return 'happy';
  if (/\?\s*$/.test(s)) return 'thinking';
  return 'neutral';
}

function gestureOf(s, emo) {
  if (/\b(typ(ed|ing)|coding|writing|laptop|keyboard|prompt(ed)?)\b/i.test(s)) return 'typing';
  if (/\b(hi|hey|hello|welcome|bye)\b/i.test(s)) return 'wave';
  if (emo === 'happy' && /!/.test(s)) return 'cheer';
  if (/\b(i don'?t know|no idea|whatever|who knows)\b/i.test(s)) return 'shrug';
  if (/\b(listen|here'?s|look|secret|truth)\b/i.test(s)) return 'lean';
  return null;
}

function overlaysOf(s) {
  const out = [];
  const time = s.match(/\b(\d{1,2}:\d{2}\s?(AM|PM|am|pm)?)\b/);
  if (time) out.push(`badge ${time[1].toUpperCase()}`);
  const money = s.match(/\$\s?\d[\d,.]*\s?(k|K|m|M|million|thousand)?/);
  if (money) {
    let v = money[0].replace(/\s/g, '');
    v = v.replace(/million/i, 'M').replace(/thousand/i, 'K');
    out.push(`counter $0 -> ${v}`);
  } else if (/\b(grow|growth|revenue|sales|profit|views|followers|compound)\b/i.test(s)) out.push('chart');
  return out;
}

const STICK_RULES = [
  ['gap', /\b(boss|owner|ceo|employer|company|rich get|the rich|inequal|unfair|they profit|shareholder)/i],
  ['grind', /\b(work(ed|ing|s)? (hard|all|every)|grind|9 to 5|nine to five|your whole life|paycheck|salary|wage|job)\b/i],
  ['chains', /\b(debt|loan|rent|mortgage|bills|credit card|trapped|stuck|slave)\b/i],
  ['clock', /\b(time|hours?|years?|decades?|every day|retire|too late|life is short)\b/i],
  ['ladder', /\b(grow|level|step by step|skill|learn|climb|progress|promotion|build)\b/i],
  ['idea', /\b(what if|idea|think|realize|secret|truth|imagine|question)\b/i],
  ['crowd', /\b(everyone|most people|everybody|society|the system|they tell you|school)\b/i],
  ['cheer', /\b(free(dom)?|finally|win|won|made it|quit my job|success)\b/i],
  ['desk', /\b(office|desk|computer|laptop|email|meeting|cubicle)\b/i],
];

// Style stickman : une voix off, une scene allegorique par phrase.
function directStick(clean) {
  const out = [];
  const sentences = clean.replace(/\n+/g, ' ').match(/[^.!?]+[.!?]+["')]*|[^.!?]+$/g) || [clean];
  const units = [];
  let buf = '';
  for (const s of sentences.map((x) => x.trim()).filter(Boolean)) { buf = buf ? buf + ' ' + s : s; if (buf.split(/\s+/).length >= 5) { units.push(buf); buf = ''; } }
  if (buf) units.push(buf);
  out.push(`# title: ${(units[0] || 'Untitled').split(/[.!?]/)[0].slice(0, 60)}`, '# style: stick', '# voice: NARRATOR=brian', '');
  const idle = ['stand', 'walk', 'idea'];
  let last = '', n = 0;
  for (const u of units) {
    let scene = (STICK_RULES.find(([name, re]) => name !== last && re.test(u)) || [])[0];
    if (!scene) scene = idle.filter((x) => x !== last)[n % 2];
    last = scene;
    const head = [scene, n === 0 ? 'close' : n % 3 === 2 ? 'wide' : null, ...overlaysOf(u)].filter(Boolean).join(' | ');
    out.push(`[${head}]`, `NARRATOR: ${u}`, '');
    n++;
  }
  return out.join('\n').trim() + '\n';
}

const ICON_WORDS = { money: /\b(money|cash|dollars?|income|paid|salary|rich|wealth)\b/i, clock: /\b(time|hours?|minutes?|years?|days?|late|fast)\b/i, rocket: /\b(launch|start|grow|scale|fast|boost)\b/i, idea: /\b(idea|think|smart|learn|secret)\b/i, phone: /\b(phone|app|scroll|social|online|post)\b/i, chart: /\b(growth|sales|revenue|views|numbers|data)\b/i, target: /\b(goal|focus|target|plan|aim)\b/i, heart: /\b(love|health|family|life|happy)\b/i, lock: /\b(safe|secure|trap|stuck|lock)\b/i, user: /\b(people|client|customer|friend|you|everyone)\b/i, fire: /\b(hot|viral|burn|energy|motivat)/i, star: /\b(best|top|quality|great|win)\b/i };
const short = (s, n = 4) => s.replace(/[.!?]+$/, '').split(/\s+/).slice(0, n).join(' ');

// Style motion design : voix off, une carte animee par phrase.
function directMotion(clean) {
  const sentences = clean.replace(/\n+/g, ' ').match(/[^.!?]+[.!?]+["')]*|[^.!?]+$/g) || [clean];
  const units = []; let buf = '';
  for (const s of sentences.map((x) => x.trim()).filter(Boolean)) { buf = buf ? buf + ' ' + s : s; if (buf.split(/\s+/).length >= 5) { units.push(buf); buf = ''; } }
  if (buf) units.push(buf);
  const out = [`# title: ${short(units[0] || 'Untitled', 8)}`, '# style: motion', '# voice: NARRATOR=andrew', ''];
  let last = '', n = 0;
  for (const u of units) {
    const body = u.replace(/[.!?]+$/, '');
    const value = (u.match(/\$\s?\d[\d,.]*\s?(k|m|million|thousand)?|\d+(\.\d+)?\s?%|\b\d[\d,]{2,}\b/i) || [])[0];
    const vs = body.split(/\s+(?:vs\.?|versus|instead of|rather than|not)\s+/i);
    const items = body.split(/,\s*(?:and\s+)?|\s+and\s+/).map((x) => x.trim()).filter(Boolean);
    const icons = Object.entries(ICON_WORDS).filter(([, re]) => re.test(u)).map(([k]) => k).slice(0, 3);
    let head;
    if (n === 0) head = `big ${short(body, 5)}`;
    else if (value && /%/.test(value) && last !== 'ring') head = `ring ${value.replace(/\s/g, '')}; ${short(body.replace(value, '').trim(), 5)}`;
    else if (value && last !== 'stat') head = `stat ${value.replace(/\s/g, '')}; ${short(body.replace(value, '').trim(), 5)}`;
    else if (vs.length === 2 && last !== 'versus') head = `versus ${short(vs[0], 5)}; ${short(vs[1], 5)}`;
    else if (items.length >= 3 && items.length <= 5 && last !== 'list') head = `list ${items.map((x) => short(x, 4)).join('; ')}`;
    else if (/\b(grow|growth|increase|rise|compound|more and more)\b/i.test(u) && last !== 'grow') head = `grow ${short(body, 4)}`;
    else if (/\b(step|first|then|next|finally)\b/i.test(u) && items.length >= 2 && last !== 'flow') head = `flow ${items.slice(0, 4).map((x) => short(x, 3)).join('; ')}`;
    else if (icons.length >= 2 && last !== 'icons') head = `icons ${icons.join('; ')}`;
    else if (last !== 'quote' && body.split(/\s+/).length <= 14) head = `quote ${body}`;
    else head = `big ${short(body, 5)}`;
    last = head.split(' ')[0];
    out.push(`[${head}]`, `NARRATOR: ${u}`, '');
    n++;
  }
  return out.join('\n').trim() + '\n';
}

// Style tableau blanc : voix off, un dessin ou un texte ecrit par phrase.
const BOARD_FIG = { coin: /\b(money|cash|dollars?|income|paid|salary|rich|wealth|price)\b/i, clock: /\b(time|hours?|minutes?|years?|days?|late)\b/i, bulb: /\b(idea|think|smart|secret|realize)\b/i, arrow: /\b(grow|growth|increase|rise|compound|more and more)\b/i, down: /\b(lose|loss|drop|fall|decline|less and less)\b/i, target: /\b(goal|focus|target|plan|aim)\b/i, book: /\b(learn|study|read|skill|school)\b/i, people: /\b(people|everyone|friends|team|customers?|clients?)\b/i, house: /\b(home|house|rent|mortgage)\b/i, phone: /\b(phone|app|scroll|social|online)\b/i, heart: /\b(love|health|family|happy)\b/i, triangle: /\b(pythagor|triangle|theorem)\b/i };
function directBoard(clean) {
  const sentences = clean.replace(/\n+/g, ' ').match(/[^.!?]+[.!?]+["')]*|[^.!?]+$/g) || [clean];
  const units = []; let buf = '';
  for (const s of sentences.map((x) => x.trim()).filter(Boolean)) { buf = buf ? buf + ' ' + s : s; if (buf.split(/\s+/).length >= 5) { units.push(buf); buf = ''; } }
  if (buf) units.push(buf);
  const out = [`# title: ${short(units[0] || 'Untitled', 8)}`, '# style: board', '# voice: NARRATOR=andrew', ''];
  let last = '', n = 0;
  for (const u of units) {
    const body = u.replace(/[.!?]+$/, '');
    const value = (u.match(/\$\s?\d[\d,.]*\s?(k|m|million|thousand)?|\d+(\.\d+)?\s?%|\b\d[\d,]{2,}\b/i) || [])[0];
    const vs = body.split(/\s+(?:vs\.?|versus|instead of|rather than|not)\s+/i);
    const items = body.split(/,\s*(?:and\s+)?|\s+and\s+/).map((x) => x.trim()).filter(Boolean);
    const fig = (Object.entries(BOARD_FIG).find(([, re]) => re.test(u)) || [])[0];
    let head;
    if (n === 0) head = `write ${short(body, 5)}`;
    else if (value && last !== 'formula') head = `formula ${value.replace(/\s/g, '')}; ${short(body.replace(value, '').trim(), 5)}`;
    else if (vs.length === 2 && last !== 'versus') head = `versus ${short(vs[0], 4)}; ${short(vs[1], 4)}`;
    else if (items.length >= 3 && items.length <= 5 && last !== 'steps') head = `steps ${items.map((x) => short(x, 4)).join('; ')}`;
    else if (fig && last !== 'draw') head = `draw ${fig}; ${short(body, 5)}`;
    else head = `write ${short(body, 4)}; ${body.split(/\s+/).slice(4, 12).join(' ')}`.replace(/;\s*$/, '');
    last = head.split(' ')[0];
    out.push(`[${head}]`, `NARRATOR: ${u}`, '');
    n++;
  }
  return out.join('\n').trim() + '\n';
}

// Style cartoon : un personnage qui joue chaque phrase, avec des cartons de titre entre les paragraphes.
function directToon(clean, color) {
  const paragraphs = clean.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const first = (paragraphs[0] || 'Untitled').split(/[.!?\n]/)[0];
  const out = [`# title: ${first.slice(0, 60)}`, color ? '# style: toon color' : '# style: toon', '', `[card ${short(first, 6)}]`, ''];
  const backs = ['room', 'street', 'office', 'park'];
  let n = 0, last = '';
  paragraphs.forEach((para, pi) => {
    for (const row of para.split('\n').map((r) => r.trim()).filter(Boolean)) {
      const m = row.match(/^([A-Za-z][A-Za-z0-9_]{0,19})\s*:\s*(.+)$/);
      const speaker = m ? m[1].toUpperCase() : 'MAX', body = m ? m[2] : row;
      const sentences = body.match(/[^.!?]+[.!?]+["')]*|[^.!?]+$/g) || [body];
      let buf = '';
      const flush = () => {
        if (!buf) return;
        const emo = emotionOf(buf);
        let scene = /\$|\b(money|cash|rich|paid|salary|dollars?)\b/i.test(buf) ? 'money' : /\b(walk|went|go(es|ing)?|left|street|way)\b/i.test(buf) ? 'walk' : /\b(run|ran|fast|hurry|chase|escape)\b/i.test(buf) ? 'run' : emo === 'happy' ? 'jump' : emo === 'surprised' ? 'shock' : emo === 'thinking' ? 'think' : emo === 'tired' ? 'sleep' : 'talk';
        if (scene === last && scene !== 'talk') scene = 'talk';
        last = scene;
        out.push(`[${scene}${n === 0 || scene === 'walk' ? ' | ' + backs[(pi + (scene === 'walk' ? 1 : 0)) % backs.length] : ''}]`, `${speaker}${emo !== 'neutral' ? ` (${emo})` : ''}: ${buf}`, '');
        buf = ''; n++;
      };
      for (const s of sentences.map((x) => x.trim()).filter(Boolean)) { buf = buf ? buf + ' ' + s : s; if (buf.split(/\s+/).length >= 5) flush(); }
      flush();
    }
  });
  return out.join('\n').trim() + '\n';
}

// Style histoire illustree : voix off, une planche par phrase (date, vignette, chiffre, citation).
const STORY_VIG = { battle: /\b(war|battle|army|soldiers?|fought|siege|attack|conquer)/i, ship: /\b(sea|ships?|sail|fleet|ocean|navy|voyage)/i, castle: /\b(castle|walls?|fortress|king|queen|throne|palace)/i, desert: /\b(desert|caravan|sand|oasis)/i, pyramid: /\b(egypt|pyramid|pharaoh)/i, temple: /\b(rome|roman|greek|greece|temple|senate|empire)/i, crown: /\b(crown|emperor|sultan|ruler|dynasty|reign)/i, book: /\b(book|wrote|library|scholar|science|knowledge)/i, village: /\b(village|farm|people|peasants?|home)/i, city: /\b(city|capital|town|trade|market)/i };
function directStory(clean) {
  const sentences = clean.replace(/\n+/g, ' ').match(/[^.!?]+[.!?]+["')]*|[^.!?]+$/g) || [clean];
  const units = []; let buf = '';
  for (const s of sentences.map((x) => x.trim()).filter(Boolean)) { buf = buf ? buf + ' ' + s : s; if (buf.split(/\s+/).length >= 5) { units.push(buf); buf = ''; } }
  if (buf) units.push(buf);
  const out = [`# title: ${short(units[0] || 'Untitled', 8)}`, '# style: story', '# voice: NARRATOR=brian', ''];
  let last = '', n = 0;
  for (const u of units) {
    const body = u.replace(/[.!?]+$/, '');
    const year = (u.match(/\b(1[0-9]{3}|20[0-9]{2}|[1-9][0-9]{2})\b(\s?(BC|AD|CE|BCE))?/) || [])[0];
    const value = (u.match(/\b\d[\d,]{3,}\b|\b\d+\s?(thousand|million)\b/i) || [])[0];
    const vig = (Object.entries(STORY_VIG).find(([name, re]) => name !== last && re.test(u)) || [])[0];
    let head;
    if (n === 0) head = `title ${short(body, 6)}`;
    else if (year && last !== 'date') head = `date ${year}; ${short(body.replace(year, '').trim(), 6)}`;
    else if (value && value !== year && last !== 'number') head = `number ${value}; ${short(body.replace(value, '').trim(), 5)}`;
    else if (vig) head = `scene ${vig}; ${short(body, 6)}`;
    else if (last !== 'quote' && body.split(/\s+/).length <= 14) head = `quote ${body}`;
    else head = `scene city; ${short(body, 6)}`;
    last = head.startsWith('scene ') ? head.split(/[ ;]/)[1] : head.split(' ')[0];
    out.push(`[${head}]`, `NARRATOR: ${u}`, '');
    n++;
  }
  return out.join('\n').trim() + '\n';
}

// Style film muet : des silhouettes qui jouent chaque phrase, et un carton de texte de temps en temps.
function directSilent(clean) {
  const sentences = clean.replace(/\n+/g, ' ').match(/[^.!?]+[.!?]+["')]*|[^.!?]+$/g) || [clean];
  const units = []; let buf = '';
  for (const s of sentences.map((x) => x.trim()).filter(Boolean)) { buf = buf ? buf + ' ' + s : s; if (buf.split(/\s+/).length >= 5) { units.push(buf); buf = ''; } }
  if (buf) units.push(buf);
  const out = [`# title: ${short(units[0] || 'Untitled', 8)}`, '# style: silent', '# voice: NARRATOR=brian', '', `[title ${short(units[0] || 'Untitled', 6)}]`];
  const backs = ['street', 'park', 'room', 'station', 'factory', 'hill'];
  let last = '', n = 0;
  for (const u of units) {
    if (n > 0) {
      const emo = emotionOf(u);
      let scene = /\b(run|ran|hurry|chase|escape|fast)\b/i.test(u) ? 'chase' : /\b(met|meet|friend|together|hello|stranger)\b/i.test(u) ? 'meet' : /\b(fell|fall|lost|fail|broke)\b/i.test(u) ? 'fall' : /\b(carry|bag|left|travel|train|journey)\b/i.test(u) ? 'carry' : /\b(wait|sat|sit|rest|alone)\b/i.test(u) ? 'sit' : emo === 'happy' ? 'cheer' : emo === 'thinking' ? 'think' : 'walk';
      if (scene === last) scene = scene === 'walk' ? 'alone' : 'walk';
      last = scene;
      if (n % 3 === 0 && u.split(/\s+/).length <= 12) out.push(`[card ${u.replace(/[.!?]+$/, '')}]`);
      else out.push(`[${scene} | ${backs[Math.floor(n / 2) % backs.length]}]`);
    }
    out.push(`NARRATOR: ${u}`, '');
    n++;
  }
  return out.join('\n').trim() + '\n';
}

// Style pixel RPG : chaque phrase devient un ecran de jeu (route, combat, coffre, boutique, niveau gagne...).
function directPixel(clean) {
  const sentences = clean.replace(/\n+/g, ' ').match(/[^.!?]+[.!?]+["')]*|[^.!?]+$/g) || [clean];
  const units = []; let buf = '';
  for (const s of sentences.map((x) => x.trim()).filter(Boolean)) { buf = buf ? buf + ' ' + s : s; if (buf.split(/\s+/).length >= 5) { units.push(buf); buf = ''; } }
  if (buf) units.push(buf);
  const out = [`# title: ${short(units[0] || 'Untitled', 8)}`, '# style: pixel', '# voice: NARRATOR=andrew', ''];
  const idle = ['road', 'town', 'castle', 'cave'];
  let last = '', n = 0;
  units.forEach((u, i) => {
    const body = u.replace(/[.!?]+$/, '');
    const value = (u.match(/\$\s?\d[\d,.]*\s?(k|m|million|thousand)?/i) || [])[0];
    const foe = (u.match(/\b(debt|fear|doubt|inflation|bills?|boss|laziness|stress|taxes|rent)\b/i) || [])[0];
    let head;
    if (n === 0) head = `title ${short(body, 5)}`;
    else if (i === units.length - 1 && units.length > 3) head = `win ${short(body, 2)}`;
    else if (foe && last !== 'battle') head = `battle ${foe}`;
    else if (value && last !== 'chest') head = `chest +${value.replace(/\s/g, '')}`;
    else if (/\b(learn|skill|practice|grow|better|improve)\b/i.test(u) && last !== 'levelup') head = `levelup ${short(body, 3)}`;
    else if (/\b(buy|bought|price|spend|shop|cost)\b/i.test(u) && last !== 'shop') head = 'shop Want=$$$; Need=$; Save=0';
    else if (/\b(goal|plan|mission|must|should|start|rule)\b/i.test(u) && last !== 'quest') head = `quest ${short(body, 7)}`;
    else head = idle.filter((x) => x !== last)[n % 3];
    last = head.split(' ')[0];
    out.push(`[${head}]`, `NARRATOR: ${u}`, '');
    n++;
  });
  return out.join('\n').trim() + '\n';
}

// Style diorama : chaque phrase devient une petite scene 3D (banque, bureau, salon, rue, boutique, cafe, coffre, pluie).
function directDiorama(clean) {
  const sentences = clean.replace(/\n+/g, ' ').match(/[^.!?]+[.!?]+["')]*|[^.!?]+$/g) || [clean];
  const units = []; let buf = '';
  for (const s of sentences.map((x) => x.trim()).filter(Boolean)) { buf = buf ? buf + ' ' + s : s; if (buf.split(/\s+/).length >= 5) { units.push(buf); buf = ''; } }
  if (buf) units.push(buf);
  const out = [`# title: ${short(units[0] || 'Untitled', 8)}`, '# style: diorama', '# voice: NARRATOR=andrew', ''];
  const idle = ['home', 'street', 'cafe', 'office'];
  let last = '', n = 0;
  units.forEach((u, i) => {
    const body = u.replace(/[.!?]+$/, '');
    const value = (u.match(/\$\s?\d[\d,.]*\s?(k|m|million|thousand)?/i) || [])[0];
    let head;
    if (n === 0) head = `title ${short(body, 5)}`;
    else if (i === units.length - 1 && units.length > 3) head = `end ${short(body, 3)}`;
    else if (/\b(bank|loan|account|interest|credit|saving)\b/i.test(u) && last !== 'bank') head = 'bank';
    else if (value && last !== 'vault') head = `vault ${value.replace(/\s/g, '')}`;
    else if (/\b(work|job|boss|salary|paycheck|career|office)\b/i.test(u) && last !== 'office') head = 'office';
    else if (/\b(buy|bought|spend|shop|price|cost|sale)\b/i.test(u) && last !== 'shop') head = 'shop';
    else if (/\b(alone|lonely|lost|fear|stress|worry|debt|broke|crisis)\b/i.test(u) && last !== 'rain') head = 'rain';
    else if (/\b(friend|talk|ask|told|trust|partner|relationship|family)\b/i.test(u) && last !== 'cafe') head = 'cafe';
    else head = idle.filter((x) => x !== last)[n % 3];
    last = head.split(' ')[0];
    out.push(`[${head}]`, `NARRATOR: ${u}`, '');
    n++;
  });
  return out.join('\n').trim() + '\n';
}

// Style cinema : une phrase = un plan, decor et camera qui changent (voix off ; les personnages se placent a la main avec "do").
function directCinema(clean) {
  const sentences = clean.replace(/\n+/g, ' ').match(/[^.!?]+[.!?]+["')]*|[^.!?]+$/g) || [clean];
  const out = [`# title: ${short(sentences[0] || 'Untitled', 8)}`, '# style: cinema', '# voice: NARRATOR=kokoro-am_adam', ''];
  const cams = ['close', 'orbit', 'push', 'wide', 'low', 'track'], sets = ['street', 'room', 'desert'];
  sentences.map((x) => x.trim()).filter(Boolean).forEach((s, i) => { out.push(`[${sets[Math.floor(i / 2) % 3]} | ${cams[i % cams.length]} | do bot ${['wave', 'walk', 'idle', 'dance', 'yes'][i % 5]}]`, `NARRATOR: ${s}`, ''); });
  return out.join('\n').trim() + '\n';
}

export function direct(text, style = 'blocks') {
  if (style === 'cinema') return directCinema(text.replace(/\r/g, '').trim());
  if (style === 'diorama') return directDiorama(text.replace(/\r/g, '').trim());
  if (style === 'pixel') return directPixel(text.replace(/\r/g, '').trim());
  if (style === 'silent') return directSilent(text.replace(/\r/g, '').trim());
  if (style === 'story') return directStory(text.replace(/\r/g, '').trim());
  if (style === 'toon' || style === 'tooncolor') return directToon(text.replace(/\r/g, '').trim(), style === 'tooncolor');
  if (style === 'board') return directBoard(text.replace(/\r/g, '').trim());
  if (style === 'stick') return directStick(text.replace(/\r/g, '').trim());
  if (style === 'motion') return directMotion(text.replace(/\r/g, '').trim());
  const clean = text.replace(/\r/g, '').trim();
  const out = [];
  const paragraphs = clean.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  let title = paragraphs[0]?.split(/[.!?\n]/)[0].slice(0, 60) || 'Untitled';
  out.push(`# title: ${title}`, '');

  const cycle = ['medium', 'close', 'wide', 'side'];
  let n = 0;
  let hasNight = /\b(night|\d{1,2}:\d{2}\s?am|3 ?am|midnight|late)\b/i.test(clean);
  const decor = hasNight ? 'office-night' : 'office-day';

  for (const para of paragraphs) {
    // Une ligne "NOM: texte" garde son locuteur ; sinon c'est le personnage principal.
    const units = [];
    for (const row of para.split('\n').map((r) => r.trim()).filter(Boolean)) {
      const m = row.match(/^([A-Za-z][A-Za-z0-9_]{0,19})\s*:\s*(.+)$/);
      const speaker = m ? m[1].toUpperCase() : 'MAX';
      const body = m ? m[2] : row;
      const sentences = body.match(/[^.!?]+[.!?]+["')]*|[^.!?]+$/g) || [body];
      // Regroupe les phrases tres courtes pour eviter des plans d'une demi-seconde.
      let buf = '';
      for (const s of sentences.map((x) => x.trim()).filter(Boolean)) {
        buf = buf ? buf + ' ' + s : s;
        if (buf.split(/\s+/).length >= 5) { units.push({ speaker, text: buf }); buf = ''; }
      }
      if (buf) units.push({ speaker, text: buf });
    }

    for (const u of units) {
      const emo = emotionOf(u.text);
      const ges = gestureOf(u.text, emo);
      const shot = n === 0 ? 'close' : u.speaker !== 'MAX' && ['BOT', 'BUDDY', 'ROBOT', 'AI', 'CLAUDE'].includes(u.speaker) ? 'buddy' : cycle[n % cycle.length];
      const head = [n === 0 ? decor : null, shot, ...overlaysOf(u.text)].filter(Boolean).join(' | ');
      const tags = [emo !== 'neutral' ? emo : null, ges].filter(Boolean).join(', ');
      out.push(`[${head}]`);
      out.push(`${u.speaker}${tags ? ` (${tags})` : ''}: ${u.text}`);
      out.push('');
      n++;
    }
  }
  return out.join('\n').trim() + '\n';
}
