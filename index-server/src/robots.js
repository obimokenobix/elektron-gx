'use strict';
/* robots.txt verstehen: Was darf der HyperSearchBot besuchen? */

function parseRobots(text, agent = 'hypersearchbot') {
  const groups = [];
  let cur = null, lastWasAgent = false;
  for (let line of String(text || '').split(/\r?\n/)) {
    line = line.replace(/#.*/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === 'user-agent') {
      if (!lastWasAgent || !cur) { cur = { agents: [], rules: [], delay: null }; groups.push(cur); }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!cur) continue;
    if (key === 'allow' || key === 'disallow') cur.rules.push({ allow: key === 'allow', path: val });
    if (key === 'crawl-delay') { const d = parseFloat(val); if (d > 0) cur.delay = Math.min(d, 60); }
  }
  const mine = groups.find(g => g.agents.some(a => a !== '*' && agent.includes(a))) || groups.find(g => g.agents.includes('*'));
  return mine ? { rules: mine.rules.filter(r => r.path), delay: mine.delay } : { rules: [], delay: null }; // „Disallow:“ ohne Pfad = alles erlaubt
}

function toRegex(p) {
  const esc = p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp('^' + (esc.endsWith('\\$') ? esc.slice(0, -2) + '$' : esc));
}

/** Darf diese Adresse besucht werden? Längste passende Regel gewinnt (wie bei Google). */
function allowed(robots, url) {
  if (!robots || !robots.rules.length) return true;
  let p;
  try { const u = new URL(url); p = u.pathname + u.search; } catch { return false; }
  let best = null;
  for (const r of robots.rules) {
    if (!r.path) continue;
    if (toRegex(r.path).test(p) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  }
  return !best || best.allow;
}

module.exports = { parseRobots, allowed };
