import { localePath } from "./i18n/paths.ts";
/**
 * Normalises a site address from the environment: tolerates a missing
 * "https://", spaces and trailing slashes ("farmflows.app" → "https://farmflows.app").
 * Falls back when the value is empty or not a valid URL, so a typo can never
 * take the whole site down.
 */
export function normalizeSiteUrl(raw: string | undefined, fallback = "http://localhost:3000") {
  const v = (raw ?? "").trim().replace(/\/+$/, "");
  if (!v) return fallback;
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    return new URL(withScheme).origin;
  } catch {
    return fallback;
  }
}

/**
 * The host a visit belongs on when it isn't this one, or null to stay:
 * "www." and the bare name lead to whichever `siteUrl` uses, and so does the
 * production deployment's *.vercel.app address. Any other host stays.
 */
export function canonicalHost(host: string, siteUrl: string | undefined, vercelProduction: boolean): URL | null {
  if (!siteUrl) return null;
  const target = new URL(normalizeSiteUrl(siteUrl));
  if (!host || host === target.host) return null;
  const bare = (h: string) => h.replace(/^www\./, "");
  const twin = bare(host) === bare(target.host);
  return twin || (vercelProduction && host.endsWith(".vercel.app")) ? target : null;
}

/** Public site URL (set NEXT_PUBLIC_SITE_URL in production, e.g. https://www.farmflows.app). */
export const SITE_URL = normalizeSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);
export const SITE_NAME = "FarmFlows";

/**
 * The site's share image (src/app/opengraph-image.tsx). A page that sets its own
 * openGraph replaces the inherited one, image included, so it adds this back.
 */
/** Who runs FarmFlows, for the Organization structured data. */
export const ORGANIZATION = {
  sameAs: ["https://www.facebook.com/farmflows"],
  email: "support@farmflows.app",
  phone: "+880 1768-850989",
  locality: "Netrokona",
  country: "BD",
} as const;

export const DEFAULT_OG_IMAGE = { url: "/opengraph-image", width: 1200, height: 630, alt: "FarmFlows — dairy, cattle and layer farm management" };

/**
 * A meta description of 120–155 characters: `text` (one line), followed by
 * `extra` when it is too short, and cut at a word with "…" when too long.
 */
export function fitDescription(text: string, extra: string, min = 120, max = 155) {
  let s = text.replace(/\s+/g, " ").trim();
  if (s.length < min && extra) s = s ? `${/[.!?।…]$/.test(s) ? s : s + "."} ${extra}` : extra;
  if (s.length > max) {
    const cut = s.slice(0, max - 1);
    s = cut.slice(0, cut.lastIndexOf(" ") > min ? cut.lastIndexOf(" ") : cut.length).replace(/[\s,;:.\-–—]+$/, "") + "…";
  }
  return s;
}

/**
 * Canonical + hreflang for a public page. English lives at the plain path
 * (/blog), Bangla under /bn (/bn/blog); each version is its own canonical and
 * English is the default for other languages.
 */
export function langAlternates(path: string, locale: "en" | "bn") {
  const en = localePath(path, "en");
  const bn = localePath(path, "bn");
  return {
    canonical: locale === "bn" ? bn : en,
    languages: { en, bn, "x-default": en },
  };
}

/** Full address of a public page in a language (for JSON-LD and feeds). */
export function siteUrl(path: string, locale: "en" | "bn") {
  const p = localePath(path, locale);
  return `${SITE_URL}${p}`;
}

/**
 * Search Console / Bing give a whole `<meta name="…" content="TOKEN" />` tag, but only the
 * token belongs in the env var. Accept either, so a pasted tag still produces a valid one.
 */
export function verificationToken(raw: string | undefined) {
  if (!raw) return undefined;
  const fromTag = /content\s*=\s*["']?([^"'\s>]+)/i.exec(raw)?.[1];
  const token = (fromTag ?? raw).trim().replace(/^["']+|["']+$/g, "").replace(/^[\w.-]*verification=/i, "");
  return /^[\w-]{10,200}$/.test(token) ? token : undefined;
}
