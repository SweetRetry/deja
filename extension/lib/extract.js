/**
 * Pure URL and metadata extraction rules for clipping images from Pinterest and
 * general web pages. Shared by the service worker and unit tests.
 */

const PINIMG_SIZE_RE = /(\/)(?:75x75_RS|136x136|170x|236x|474x|564x|600x315|736x|1200x)(\/)/i;
const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "fbclid",
  "gclid",
  "invite_code",
  "sfo",
]);

function dedupe(urls) {
  const seen = new Set();
  const out = [];
  for (const raw of urls) {
    if (!raw || typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!/^https?:\/\//i.test(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

/**
 * Parses an HTML srcset attribute and returns URLs ordered from largest
 * descriptor to smallest.
 */
export function parseSrcset(srcset, baseUrl) {
  if (!srcset || typeof srcset !== "string") return [];
  const entries = [];
  // Split on commas that separate srcset items rather than commas inside URLs.
  for (const part of srcset.split(/,(?=\s*[^\s,]+(?:\s+\d+(?:\.\d+)?[wx])?\s*$|\s*https?:\/\/|\s*\/)/)) {
    const tokens = part.trim().split(/\s+/);
    if (!tokens[0]) continue;
    let resolved = tokens[0];
    if (baseUrl) {
      try {
        resolved = new URL(tokens[0], baseUrl).href;
      } catch {
        continue;
      }
    }
    const descriptor = tokens[1] || "";
    let rank = 1;
    if (descriptor.endsWith("w")) {
      rank = Number.parseFloat(descriptor) || 1;
    } else if (descriptor.endsWith("x")) {
      rank = (Number.parseFloat(descriptor) || 1) * 1000;
    }
    entries.push({ url: resolved, rank });
  }
  entries.sort((a, b) => b.rank - a.rank);
  return dedupe(entries.map((entry) => entry.url));
}

/**
 * Upgrades known CDN image URLs (Pinterest, X/Twitter, Dribbble) to their
 * highest-resolution variants while keeping safe fallbacks.
 */
export function upgradeImageUrl(url) {
  if (!url || !/^https?:\/\//i.test(url)) return [];
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return [url];
  }
  const host = parsed.hostname.toLowerCase();

  // Pinterest CDN: try originals (same ext + jpg/png fallback) -> 736x -> original URL.
  if (host === "i.pinimg.com" || host.endsWith(".pinimg.com")) {
    const candidates = [];
    if (PINIMG_SIZE_RE.test(parsed.pathname)) {
      const origPath = parsed.pathname.replace(PINIMG_SIZE_RE, "$1originals$2");
      candidates.push(`${parsed.origin}${origPath}`);
      if (/\.(?:webp|jpg|jpeg)$/i.test(origPath)) {
        candidates.push(`${parsed.origin}${origPath.replace(/\.[^.]+$/, ".png")}`);
        candidates.push(`${parsed.origin}${origPath.replace(/\.[^.]+$/, ".jpg")}`);
      }
      const hdPath = parsed.pathname.replace(PINIMG_SIZE_RE, "$1736x$2");
      candidates.push(`${parsed.origin}${hdPath}`);
    }
    candidates.push(url);
    return dedupe(candidates);
  }

  // X / Twitter CDN: request name=orig.
  if (host === "pbs.twimg.com") {
    const orig = new URL(url);
    orig.searchParams.set("name", "orig");
    return dedupe([orig.href, url]);
  }

  // Dribbble CDN: strip resize parameters to fetch the uploaded asset.
  if (host === "cdn.dribbble.com" && parsed.searchParams.has("resize")) {
    const clean = new URL(url);
    clean.searchParams.delete("resize");
    clean.searchParams.delete("vertical");
    return dedupe([clean.href, url]);
  }

  return [url];
}

/**
 * Builds the ordered list of candidate image URLs for Déjà to try, highest
 * resolution first.
 */
export function buildCandidateUrls({ srcUrl, srcsetUrls = [], currentSrc }) {
  const expanded = [];
  for (const url of [...srcsetUrls, currentSrc, srcUrl]) {
    if (!url) continue;
    expanded.push(...upgradeImageUrl(url));
  }
  return dedupe(expanded);
}

/**
 * Strips common tracking parameters while keeping meaningful page identifiers.
 */
export function cleanSourceUrl(rawUrl) {
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return null;
  try {
    const url = new URL(rawUrl);
    if (url.hostname.toLowerCase().includes("pinterest.")) {
      const pinMatch = url.pathname.match(/\/pin\/(\d+)/);
      if (pinMatch) {
        return `${url.origin}/pin/${pinMatch[1]}/`;
      }
    }
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) {
        url.searchParams.delete(key);
      }
    }
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

/**
 * Picks the best source link for a clipped image: a Pinterest pin URL beats
 * a generic feed URL, and a page URL beats a raw CDN image URL.
 */
export function resolveSourceUrl({ pinUrl, linkUrl, pageUrl, srcUrl }) {
  if (pinUrl) {
    const cleaned = cleanSourceUrl(pinUrl);
    if (cleaned) return cleaned;
  }
  if (pageUrl && /pinterest\.[^/]+\/pin\/\d+/i.test(pageUrl)) {
    return cleanSourceUrl(pageUrl);
  }
  if (linkUrl && /pinterest\.[^/]+\/pin\/\d+/i.test(linkUrl)) {
    return cleanSourceUrl(linkUrl);
  }
  if (pageUrl && /^https?:\/\//i.test(pageUrl)) {
    return cleanSourceUrl(pageUrl);
  }
  if (linkUrl && /^https?:\/\//i.test(linkUrl)) {
    return cleanSourceUrl(linkUrl);
  }
  return cleanSourceUrl(srcUrl);
}

/**
 * Derives a short, readable filename stem when the page offers a good signal
 * (such as a Pinterest pin ID), otherwise returns null so Déjà falls back to
 * the URL filename.
 */
export function deriveFilename({ source, alt, pageTitle }) {
  if (source) {
    const pinMatch = source.match(/pinterest\.[^/]+\/pin\/(\d+)/i);
    if (pinMatch) {
      const snippet = cleanTitleSnippet(alt);
      return snippet ? `${snippet}-${pinMatch[1]}` : `pin-${pinMatch[1]}`;
    }
  }
  const snippet = cleanTitleSnippet(alt) || cleanTitleSnippet(pageTitle);
  return snippet || null;
}

function cleanTitleSnippet(raw) {
  if (!raw || typeof raw !== "string") return "";
  const cleaned = raw
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^(?:Image|Photo|Picture|This may contain:?)\s*/i, "")
    .trim();
  if (!cleaned || cleaned.length < 2) return "";
  // Keep file names concise in Finder; skip noisy long SEO sentences.
  if (cleaned.length > 48) {
    const cut = cleaned.slice(0, 48).replace(/\s+\S*$/, "").trim();
    return cut.length >= 6 ? cut : cleaned.slice(0, 40).trim();
  }
  return cleaned;
}
