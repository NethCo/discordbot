const { CLASSIC_JOB_ALIASES, CLASSICRANK_URL } = require("./constants");

function normalizeClassicJob(job) {
  return CLASSIC_JOB_ALIASES[job] ?? job;
}

const CLASSICRANK_ORIGIN = new URL(CLASSICRANK_URL).origin;
const CLASSICRANK_API = `${CLASSICRANK_ORIGIN}/api/v1`;
const LOOKUP_FIELDS = "name,level,job,fame,photo,last_checked";

// ClassicRank requires a named User-Agent for scripted access. Browser UAs are treated as unidentified.
const HEADERS = {
  "User-Agent": "MSIsraelBot/1.0 (+https://msisrael.gg)",
  Accept: "application/json",
};

function worldSlug(world) {
  return String(world || "").trim().toLowerCase();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function photoUrl(photo) {
  if (!photo) return "";
  try {
    const url = new URL(photo, CLASSICRANK_ORIGIN);
    return `${url.origin}${url.pathname}`;
  } catch {
    return "";
  }
}

function parseLastChecked(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function mapCharacter(data) {
  if (!data?.name) return null;
  const lastCheckedAt = parseLastChecked(data.last_checked);
  return {
    name: data.name,
    lvl: Number(data.level) || 0,
    fame: data.fame == null ? 0 : Number(data.fame) || 0,
    img: photoUrl(data.photo),
    job: normalizeClassicJob(String(data.job || "").trim()),
    exp: 0,
    ...(lastCheckedAt ? { lastCheckedAt } : {}),
  };
}

async function classicRankGet(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(10_000) });
    if (res.status === 429 || res.status === 503) {
      const retryAfter = Number(res.headers.get("retry-after"));
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000 * (attempt + 1);
      await sleep(waitMs);
      continue;
    }
    return res;
  }
  throw new Error("ClassicRank responded 429");
}

/** Returns null when ClassicRank has no character with this exact name on the world. */
async function fetchClassicRankCharacter(characterName, world) {
  const name = String(characterName || "").trim();
  const slug = worldSlug(world);
  if (!name || !slug) return null;

  const url =
    `${CLASSICRANK_API}/characters/${encodeURIComponent(name)}` +
    `?world=${encodeURIComponent(slug)}` +
    `&fields=${LOOKUP_FIELDS}`;

  const res = await classicRankGet(url);
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) {
    throw new Error(`ClassicRank responded ${res.status}`);
  }

  const json = await res.json();
  const mapped = mapCharacter(json?.data);
  if (!mapped) return null;

  // Renames are returned under the current name; keep the lookup if the world matches.
  const resultWorld = worldSlug(json?.data?.world);
  if (resultWorld && resultWorld !== slug) return null;

  return mapped;
}

module.exports = { fetchClassicRankCharacter };
