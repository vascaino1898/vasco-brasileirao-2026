const RAW_DATA_URL = "https://raw.githubusercontent.com/vascaino1898/vasco-brasileirao-2026/main/data.json";
const LIVE = new Set(["live", "paused", "suspended", "interrupted"]);
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store, max-age=0"
};

function jsonResponse(value, status) {
  return new Response(JSON.stringify(value), {
    status: status || 200,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" }
  });
}

function normalize(value) {
  return String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function resolverFor(data) {
  const names = new Map();
  const table = data.rounds && data.rounds["36"] && data.rounds["36"].table || [];
  for (const item of table) names.set(normalize(item.team), item.team);
  const aliases = {
    vascodagama: "Vasco", vascodagamasaf: "Vasco",
    redbullbragantino: "Bragantino", rbbragantino: "Bragantino",
    atleticomineiro: "Atlético-MG", atleticomg: "Atlético-MG", clubatleticomineiro: "Atlético-MG",
    atleticopr: "Athletico-PR", athleticoparanaense: "Athletico-PR",
    botafogorj: "Botafogo", botafogofr: "Botafogo",
    gremioportoalegrense: "Grêmio", gremiofbpa: "Grêmio",
    santosfc: "Santos", esporteclubebahia: "Bahia", ecbahia: "Bahia",
    ecvitoria: "Vitória", clubedoremo: "Remo", mirassolfc: "Mirassol",
    associacaochapecoensedefutebol: "Chapecoense", fluminensefc: "Fluminense",
    cruzeiroec: "Cruzeiro", cruzeiroesporteclube: "Cruzeiro",
    crflamengo: "Flamengo", clubederegatasflamengo: "Flamengo",
    sepalmeiras: "Palmeiras", saopaulofc: "São Paulo", saopaulofutebolclube: "São Paulo",
    coritibasaf: "Coritiba", coritibafc: "Coritiba",
    sccorinthianspaulista: "Corinthians", corinthianspaulista: "Corinthians"
  };
  for (const [alias, canonical] of Object.entries(aliases)) names.set(alias, canonical);
  return function resolve(name) { return names.get(normalize(name)) || null; };
}

function dateParts(now) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(now);
  const values = {};
  for (const part of parts) values[part.type] = part.value;
  return values;
}

function shiftDate(isoDate, days) {
  const date = new Date(isoDate + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function kickoffMillis(value) {
  const match = String(value || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (!match) return null;
  const day = Number(match[1]), month = Number(match[2]), year = Number(match[3]);
  const hour = Number(match[4] || 20), minute = Number(match[5] || 0);
  // Horário oficial do calendário: Brasília (UTC-3).
  return Date.UTC(year, month - 1, day, hour + 3, minute);
}

function hasMatchWindow(data, now) {
  const current = now.getTime();
  for (const round of Object.values(data.rounds || {})) {
    for (const match of round.matches || []) {
      const kickoff = kickoffMillis(match.date);
      if (kickoff && current >= kickoff - 90 * 60000 && current <= kickoff + 180 * 60000) return true;
      if (LIVE.has(match.status) && match.lastSeenAt) {
        const age = current - Date.parse(match.lastSeenAt);
        if (Number.isFinite(age) && age >= 0 && age < 6 * 60 * 60000) return true;
      }
    }
  }
  return false;
}

function key(home, away) { return home + "|" + away; }

async function getJson(url, headers) {
  const response = await fetch(url, {
    headers: headers || {},
    cache: "no-store",
    cf: { cacheTtl: 0 }
  });
  if (!response.ok) throw new Error("HTTP " + response.status + " em " + url);
  return await response.json();
}

async function readEspn(resolve, now) {
  const local = dateParts(now).year + "-" + dateParts(now).month + "-" + dateParts(now).day;
  const utc = now.toISOString().slice(0, 10);
  const dates = Array.from(new Set([local, utc])).map(value => value.replace(/-/g, ""));
  const found = new Map();
  const issues = [];
  let successful = 0;

  for (const date of dates) {
    const url = "https://site.api.espn.com/apis/site/v2/sports/soccer/bra.1/scoreboard?dates=" + date;
    try {
      const feed = await getJson(url, { "Accept": "application/json" });
      successful++;
      for (const event of feed.events || []) {
        for (const competition of event.competitions || []) {
          const status = competition.status || event.status || {};
          const type = status.type || {};
          const state = type.state;
          const completed = type.completed === true || state === "post";
          const inProgress = state === "in" && !completed;
          if (!completed && !inProgress) continue;

          const detail = String(type.shortDetail || type.detail || status.displayClock || "");
          const paused = inProgress && /half|interval|halftime/i.test(detail);
          const sides = {};
          for (const competitor of competition.competitors || []) {
            const object = competitor.team || {};
            const name = resolve(object.displayName || object.shortDisplayName || object.name || object.location || "");
            const score = String(competitor.score == null ? "" : competitor.score);
            if (name && /^\d+$/.test(score)) sides[competitor.homeAway] = { team: name, score: Number(score) };
          }
          if (!sides.home || !sides.away) continue;

          const home = sides.home.team, away = sides.away.team;
          const clock = paused ? "INTERVALO" : String(status.displayClock || type.shortDetail || type.detail || "");
          found.set(key(home, away), {
            home, away, h: sides.home.score, a: sides.away.score,
            status: completed ? "complete" : paused ? "paused" : "live",
            minute: clock.slice(0, 40), source: "ESPN"
          });
        }
      }
    } catch (error) {
      issues.push(String(error.message || error).slice(0, 130));
    }
  }

  return {
    matches: found,
    health: {
      configured: true,
      ok: successful > 0,
      matches: found.size,
      message: successful > 0 ? "Consulta pública concluída" : (issues.join("; ") || "ESPN indisponível")
    }
  };
}

async function readFootballData(resolve, token, now) {
  if (!token) {
    return {
      matches: new Map(),
      health: { configured: false, ok: false, matches: 0, message: "Token FOOTBALL_DATA_TOKEN não configurado no Cloudflare" }
    };
  }

  const today = dateParts(now);
  const localDate = today.year + "-" + today.month + "-" + today.day;
  const from = shiftDate(localDate, -1);
  const to = shiftDate(localDate, 1);
  const url = "https://api.football-data.org/v4/competitions/BSA/matches?season=2026&dateFrom=" + from + "&dateTo=" + to + "&limit=500";
  const payload = await getJson(url, { "X-Auth-Token": token, "X-Unfold-Goals": "true" });
  if (payload.message) throw new Error(String(payload.message).slice(0, 150));

  const found = new Map();
  for (const item of payload.matches || []) {
    const home = resolve((item.homeTeam || {}).name || (item.homeTeam || {}).shortName || "");
    const away = resolve((item.awayTeam || {}).name || (item.awayTeam || {}).shortName || "");
    if (!home || !away) continue;

    const rawStatus = item.status || "";
    const status = {
      FINISHED: "complete", IN_PLAY: "live", LIVE: "live", PAUSED: "paused",
      SUSPENDED: "suspended", POSTPONED: "postponed", CANCELLED: "cancelled"
    }[rawStatus] || "scheduled";

    const score = item.score || {};
    let homeGoals = null, awayGoals = null;
    if (status === "complete") {
      const full = score.fullTime || score.regularTime || {};
      homeGoals = full.homeTeam;
      awayGoals = full.awayTeam;
    } else if (LIVE.has(status)) {
      if (Array.isArray(item.goals)) {
        homeGoals = item.goals.filter(goal => resolve((goal.team || {}).name || "") === home).length;
        awayGoals = item.goals.filter(goal => resolve((goal.team || {}).name || "") === away).length;
      } else {
        const full = score.fullTime || {};
        homeGoals = full.homeTeam;
        awayGoals = full.awayTeam;
      }
    }
    if (status === "scheduled" || status === "postponed" || status === "cancelled") continue;

    const minute = item.minute;
    const injury = item.injuryTime;
    const clock = status === "paused" ? "INTERVALO" :
      (minute != null && injury != null ? String(minute) + "+" + String(injury) + "'" :
      minute != null ? String(minute) + "'" : "");

    found.set(key(home, away), {
      home, away, h: homeGoals, a: awayGoals, status,
      minute: clock, source: "football-data.org"
    });
  }

  return {
    matches: found,
    health: {
      configured: true, ok: true, matches: found.size,
      message: found.size ? "Consulta documentada concluída" : "Nenhuma partida retornada no intervalo"
    }
  };
}

function unique(values) { return Array.from(new Set(values.filter(Boolean))); }
function hasScore(match) { return Number.isInteger(match.h) && Number.isInteger(match.a); }

function reconcile(base, observations, nowIso) {
  const finals = observations.filter(item => item.status === "complete" && hasScore(item));
  const active = observations.filter(item => LIVE.has(item.status));

  if (base.status === "complete" && hasScore(base) && active.length) {
    const wrong = active.filter(item => hasScore(item) && (item.h !== base.h || item.a !== base.a));
    if (wrong.length) return { ...base, conflict: true, conflictingSources: unique(wrong.map(item => item.source)) };
    return base;
  }

  if (finals.length) {
    const groups = new Map();
    for (const item of finals) {
      const score = item.h + "-" + item.a;
      if (!groups.has(score)) groups.set(score, []);
      groups.get(score).push(item);
    }
    const ranked = Array.from(groups.entries()).sort((a, b) => b[1].length - a[1].length);
    if (ranked.length === 1) {
      const score = ranked[0][0].split("-").map(Number);
      const items = ranked[0][1];
      const existingFinal = base.status === "complete" && hasScore(base);
      if (existingFinal && (base.h !== score[0] || base.a !== score[1]) && items.length < 2) {
        return { ...base, conflict: true, conflictingSources: unique(items.map(item => item.source)) };
      }
      const previousSources = existingFinal && base.h === score[0] && base.a === score[1]
        ? (Array.isArray(base.sources) ? base.sources : ["Rodada a Rodada"]) : [];
      const sources = unique(previousSources.concat(items.map(item => item.source)));
      const chosen = items[0];
      if (!existingFinal && sources.length < 2) {
        return {
          ...base, ...chosen, h: score[0], a: score[1],
          status: "awaiting_confirmation", sources, consensus: sources.length,
          unconfirmed: true, conflict: false, lastSeenAt: nowIso
        };
      }
      return {
        ...base, ...chosen, h: score[0], a: score[1],
        status: "complete", sources, consensus: sources.length,
        unconfirmed: sources.length < 2, conflict: false, lastSeenAt: nowIso
      };
    }

    const winner = ranked[0];
    if (winner[1].length >= 2) {
      const score = winner[0].split("-").map(Number);
      const losing = ranked.slice(1).flatMap(group => group[1].map(item => item.source));
      return {
        ...base, ...winner[1][0], h: score[0], a: score[1],
        status: "complete", sources: unique(winner[1].map(item => item.source)),
        consensus: unique(winner[1].map(item => item.source)).length,
        conflict: true, conflictingSources: unique(losing), lastSeenAt: nowIso
      };
    }
    return {
      ...base, status: "conflict", h: null, a: null, conflict: true,
      sources: unique(finals.map(item => item.source)),
      conflictingSources: unique(finals.map(item => item.source)), lastSeenAt: nowIso
    };
  }

  if (active.length) {
    const state = active.some(item => item.status === "live") ? "live" :
      active.some(item => item.status === "paused") ? "paused" :
      active.some(item => item.status === "suspended") ? "suspended" : "interrupted";
    const groups = new Map();
    for (const item of active) {
      if (!hasScore(item)) continue;
      const score = item.h + "-" + item.a;
      if (!groups.has(score)) groups.set(score, []);
      groups.get(score).push(item);
    }
    const allSources = unique(active.map(item => item.source));
    if (!groups.size) {
      return { ...base, ...active[0], h: null, a: null, status: state, sources: allSources, consensus: 0, unconfirmed: true, lastSeenAt: nowIso };
    }
    const ranked = Array.from(groups.entries()).sort((a, b) => b[1].length - a[1].length);
    if (ranked.length > 1 && ranked[0][1].length < 2) {
      return {
        ...base, status: state, h: null, a: null, conflict: true,
        sources: allSources, conflictingSources: allSources, minute: "PLACAR EM CONFERÊNCIA",
        lastSeenAt: nowIso
      };
    }
    const score = ranked[0][0].split("-").map(Number);
    const chosen = ranked[0][1];
    const sources = unique(chosen.map(item => item.source));
    const losing = ranked.slice(1).flatMap(group => group[1].map(item => item.source));
    return {
      ...base, ...chosen[0], h: score[0], a: score[1], status: state,
      sources, consensus: sources.length, unconfirmed: sources.length < 2,
      conflict: ranked.length > 1, conflictingSources: unique(losing), lastSeenAt: nowIso
    };
  }

  return base;
}

function preserveRecentLive(cached, base, now) {
  for (const [roundNumber, cachedRound] of Object.entries(cached.rounds || {})) {
    const targetRound = base.rounds && base.rounds[roundNumber];
    if (!targetRound) continue;
    for (const oldMatch of cachedRound.matches || []) {
      if (!oldMatch.lastSeenAt) continue;
      const age = now.getTime() - Date.parse(oldMatch.lastSeenAt);
      if (!Number.isFinite(age) || age > 10 * 60000 || age < 0) continue;
      const keep = LIVE.has(oldMatch.status) || oldMatch.status === "awaiting_confirmation" ||
        oldMatch.status === "conflict" || (oldMatch.status === "complete" && oldMatch.consensus >= 2);
      if (!keep) continue;
      const target = (targetRound.matches || []).find(item => item.home === oldMatch.home && item.away === oldMatch.away);
      if (!target) continue;
      if (target.status === "complete" && hasScore(target) && target.consensus >= 2) continue;
      Object.assign(target, oldMatch);
    }
  }
  return base;
}

async function refresh(env) {
  const now = new Date();
  const nowIso = now.toISOString();
  const baseResponse = await fetch(RAW_DATA_URL + "?v=" + now.getTime(), {
    headers: { "Accept": "application/json" },
    cache: "no-store",
    cf: { cacheTtl: 0 }
  });
  if (!baseResponse.ok) throw new Error("Não foi possível ler data.json: HTTP " + baseResponse.status);
  const baseData = await baseResponse.json();

  const cachedText = await env.LIVE_CACHE.get("data.json");
  const cachedData = cachedText ? JSON.parse(cachedText) : null;
  let data = baseData;
  if (cachedData) {
    if (Date.parse(cachedData.updated || "1970-01-01") > Date.parse(baseData.updated || "1970-01-01")) {
      data = cachedData;
    } else {
      data = preserveRecentLive(cachedData, baseData, now);
    }
  }

  let changed = false;
  const resolve = resolverFor(data);
  const inWindow = hasMatchWindow(data, now);
  let espnHealth = data.providers && data.providers.espn || { configured: true, ok: null, matches: 0, message: "Fora da janela de partidas" };
  let footballHealth = data.providers && data.providers.football_data || { configured: false, ok: false, matches: 0, message: "Token não configurado" };

  if (inWindow) {
    let espn = { matches: new Map(), health: { configured: true, ok: false, matches: 0, message: "ESPN indisponível" } };
    let football = { matches: new Map(), health: footballHealth };
    try { espn = await readEspn(resolve, now); } catch (error) {
      espn.health = { configured: true, ok: false, matches: 0, message: String(error.message || error).slice(0, 140) };
    }
    try { football = await readFootballData(resolve, env.FOOTBALL_DATA_TOKEN || "", now); } catch (error) {
      football.health = { configured: true, ok: false, matches: 0, message: String(error.message || error).slice(0, 140) };
    }
    espnHealth = espn.health;
    footballHealth = football.health;

    for (const round of Object.values(data.rounds || {})) {
      for (const match of round.matches || []) {
        const observations = [];
        const matchKey = key(match.home, match.away);
        if (espn.matches.has(matchKey)) observations.push(espn.matches.get(matchKey));
        if (football.matches.has(matchKey)) observations.push(football.matches.get(matchKey));

        if (observations.length) {
          const next = reconcile(match, observations, nowIso);
          if (JSON.stringify(next) !== JSON.stringify(match)) {
            Object.assign(match, next);
            changed = true;
          }
        } else if (LIVE.has(match.status) && match.lastSeenAt) {
          const age = now.getTime() - Date.parse(match.lastSeenAt);
          if (Number.isFinite(age) && age > 5 * 60000 && match.status !== "stale") {
            match.status = "stale";
            match.stale = true;
            match.minute = "Sem atualização há mais de 5 min";
            changed = true;
          }
        }
      }
    }

    data.providers = data.providers || {};
    data.providers.espn = espnHealth;
    data.providers.football_data = footballHealth;
    data.providers.liveMode = {
      configured: true, ok: espnHealth.ok === true || footballHealth.ok === true,
      matches: (espnHealth.matches || 0) + (footballHealth.matches || 0),
      message: "Consulta ao vivo programada a cada 1 minuto"
    };
    data.providers.activeCount = ["archive", "espn", "football_data", "api_football"].filter(name => data.providers[name] && data.providers[name].ok === true).length;

    const activeMatches = Object.values(data.rounds || {}).flatMap(round => round.matches || []).filter(match => LIVE.has(match.status)).length;
    data.liveSync = {
      provider: "Cloudflare Workers Cron",
      intervalSeconds: 60,
      checkedAt: nowIso,
      activeMatches: activeMatches,
      espn: espnHealth,
      footballData: footballHealth
    };
    changed = true;
  } else {
    for (const round of Object.values(data.rounds || {})) {
      for (const match of round.matches || []) {
        if (LIVE.has(match.status) && match.lastSeenAt) {
          const age = now.getTime() - Date.parse(match.lastSeenAt);
          if (Number.isFinite(age) && age > 5 * 60000) {
            match.status = "stale";
            match.stale = true;
            match.minute = "Sem atualização há mais de 5 min";
            changed = true;
          }
        }
      }
    }
  }

  if (changed) {
    data.updated = nowIso;
    data.checked = nowIso;
    data.lastVerified = nowIso;
  }

  const serialized = JSON.stringify(data);
  if (serialized !== cachedText) {
    await env.LIVE_CACHE.put("data.json", serialized, { expirationTtl: 60 * 60 * 24 * 30 });
  }
  console.log("Vascaíno 1898 live refresh", { inWindow, changed, updated: data.updated });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

    if (url.pathname === "/health") {
      try {
        const cached = await env.LIVE_CACHE.get("data.json");
        if (!cached) return jsonResponse({ ok: true, cache: "empty", message: "Aguardando a primeira execução do agendador" });
        const data = JSON.parse(cached);
        return jsonResponse({ ok: true, updated: data.updated || null, liveSync: data.liveSync || null });
      } catch (error) {
        return jsonResponse({ ok: false, error: String(error.message || error) }, 500);
      }
    }

    if (url.pathname === "/data.json" || url.pathname === "/") {
      try {
        let cached = await env.LIVE_CACHE.get("data.json");
        if (!cached) {
          const response = await fetch(RAW_DATA_URL + "?v=" + Date.now(), { cache: "no-store", cf: { cacheTtl: 0 } });
          if (!response.ok) return jsonResponse({ ok: false, error: "Base de dados indisponível" }, 502);
          cached = await response.text();
        }
        return new Response(cached, {
          headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" }
        });
      } catch (error) {
        return jsonResponse({ ok: false, error: String(error.message || error) }, 500);
      }
    }

    return new Response("Not found", { status: 404, headers: CORS });
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(refresh(env));
  }
};
