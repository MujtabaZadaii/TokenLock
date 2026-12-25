import type { DesignToken, LabColor, NearestColorMatch, RgbaColor } from "./types.js";

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

const STRICT_NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

function parseStrictNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!STRICT_NUMBER_RE.test(trimmed)) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

function parseAlpha(raw: string | undefined): number {
  if (raw === undefined || raw === "") return 1;
  const trimmed = raw.trim();
  if (trimmed.endsWith("%")) {
    const pct = parseStrictNumber(trimmed.slice(0, -1));
    return pct !== null ? clamp01(pct / 100) : Number.NaN;
  }
  const num = parseStrictNumber(trimmed);
  return num !== null ? clamp01(num) : Number.NaN;
}

function parseRgbChannel(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.endsWith("%")) {
    const pct = parseStrictNumber(trimmed.slice(0, -1));
    if (pct === null) return null;
    return clampByte((pct / 100) * 255);
  }
  const num = parseStrictNumber(trimmed);
  if (num === null) return null;
  return clampByte(num);
}

function parseHueDegrees(raw: string): number | null {
  const trimmed = raw.trim().toLowerCase();
  let deg: number | null;
  if (trimmed.endsWith("deg")) {
    deg = parseStrictNumber(trimmed.slice(0, -3));
  } else if (trimmed.endsWith("grad")) {
    const v = parseStrictNumber(trimmed.slice(0, -4));
    deg = v !== null ? v * 0.9 : null;
  } else if (trimmed.endsWith("rad")) {
    const v = parseStrictNumber(trimmed.slice(0, -3));
    deg = v !== null ? (v * 180) / Math.PI : null;
  } else if (trimmed.endsWith("turn")) {
    const v = parseStrictNumber(trimmed.slice(0, -4));
    deg = v !== null ? v * 360 : null;
  } else {
    deg = parseStrictNumber(trimmed);
  }
  if (deg === null) return null;
  return ((deg % 360) + 360) % 360;
}

function parseUnitOrPercent(raw: string, percentScale = 1): number | null {
  const trimmed = raw.trim();
  if (trimmed.endsWith("%")) {
    const pct = parseStrictNumber(trimmed.slice(0, -1));
    return pct !== null ? (pct / 100) * percentScale : null;
  }
  return parseStrictNumber(trimmed);
}

function splitCssColorArgs(body: string): { channels: string[]; alpha?: string } | null {
  const trimmed = body.trim();
  if (trimmed.length === 0) return null;

  // Modern slash syntax: "c1 c2 c3 / a"
  const slashIdx = trimmed.indexOf("/");
  if (slashIdx !== -1) {
    const left = trimmed.slice(0, slashIdx).trim();
    const right = trimmed.slice(slashIdx + 1).trim();
    if (right.length === 0 || right.includes("/")) return null;
    const channels = left.split(/[\s,]+/).filter(Boolean);
    if (channels.length !== 3) return null;
    return { channels, alpha: right };
  }

  // Legacy comma syntax: "c1, c2, c3" or "c1, c2, c3, a"
  if (trimmed.includes(",")) {
    const parts = trimmed.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length === 3) {
      return { channels: parts };
    }
    if (parts.length === 4) {
      return { channels: parts.slice(0, 3), alpha: parts[3] };
    }
    return null;
  }

  // Space-separated syntax: "c1 c2 c3"
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 3) {
    return { channels: parts };
  }
  return null;
}

function srgbToLinear(channel01: number): number {
  const c = clamp01(channel01);
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(linear: number): number {
  const c = clamp01(linear);
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

function hslToRgb(hDeg: number, s: number, l: number): [number, number, number] {
  const sat = clamp01(s);
  const lig = clamp01(l);
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const hp = hDeg / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (hp >= 0 && hp < 1) {
    r1 = c;
    g1 = x;
  } else if (hp >= 1 && hp < 2) {
    r1 = x;
    g1 = c;
  } else if (hp >= 2 && hp < 3) {
    g1 = c;
    b1 = x;
  } else if (hp >= 3 && hp < 4) {
    g1 = x;
    b1 = c;
  } else if (hp >= 4 && hp < 5) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  const m = lig - c / 2;
  return [clampByte((r1 + m) * 255), clampByte((g1 + m) * 255), clampByte((b1 + m) * 255)];
}

/**
 * Converts OKLCH (L in [0,1], C >= 0, H in degrees) to sRGB via OKLab and linear sRGB.
 * Uses Björn Ottosson's standard OKLab matrices.
 */
function oklchToRgb(L: number, C: number, hDeg: number): [number, number, number] {
  const hRad = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(hRad);
  const b = C * Math.sin(hRad);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const rLin = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  return [
    clampByte(linearToSrgb(rLin) * 255),
    clampByte(linearToSrgb(gLin) * 255),
    clampByte(linearToSrgb(bLin) * 255),
  ];
}

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNC_RE = /^(rgba?|hsla?|oklch)\(([^()]+)\)$/i;

/**
 * Parses hex, rgb/rgba, hsl/hsla, or oklch CSS color strings into sRGB + alpha.
 * Returns null if the input is not a recognized concrete color value.
 */
export function parseColor(input: string): RgbaColor | null {
  const value = input.trim();
  if (value.length === 0) return null;

  const hexMatch = HEX_RE.exec(value);
  if (hexMatch && hexMatch[1]) {
    const h = hexMatch[1];
    if (h.length === 3 || h.length === 4) {
      const r = Number.parseInt(`${h[0]}${h[0]}`, 16);
      const g = Number.parseInt(`${h[1]}${h[1]}`, 16);
      const b = Number.parseInt(`${h[2]}${h[2]}`, 16);
      const a = h.length === 4 ? Number.parseInt(`${h[3]}${h[3]}`, 16) / 255 : 1;
      return { r, g, b, a };
    }
    const r = Number.parseInt(h.slice(0, 2), 16);
    const g = Number.parseInt(h.slice(2, 4), 16);
    const b = Number.parseInt(h.slice(4, 6), 16);
    const a = h.length === 8 ? Number.parseInt(h.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, a };
  }

  const funcMatch = FUNC_RE.exec(value);
  if (!funcMatch || !funcMatch[1] || !funcMatch[2]) return null;

  const fn = funcMatch[1].toLowerCase();
  const parsed = splitCssColorArgs(funcMatch[2]);
  if (!parsed) return null;

  const [c0, c1, c2] = parsed.channels;
  if (c0 === undefined || c1 === undefined || c2 === undefined) return null;
  const a = parseAlpha(parsed.alpha);
  if (Number.isNaN(a)) return null;

  if (fn === "rgb" || fn === "rgba") {
    const r = parseRgbChannel(c0);
    const g = parseRgbChannel(c1);
    const b = parseRgbChannel(c2);
    if (r === null || g === null || b === null) return null;
    return { r, g, b, a };
  }

  if (fn === "hsl" || fn === "hsla") {
    const h = parseHueDegrees(c0);
    const s = parseUnitOrPercent(c1, 1);
    const l = parseUnitOrPercent(c2, 1);
    if (h === null || s === null || l === null) return null;
    const [r, g, b] = hslToRgb(h, s, l);
    return { r, g, b, a };
  }

  if (fn === "oklch") {
    const L = parseUnitOrPercent(c0, 1);
    const C = parseUnitOrPercent(c1, 0.4);
    const H = c2.trim().toLowerCase() === "none" ? 0 : parseHueDegrees(c2);
    if (L === null || C === null || H === null) return null;
    const [r, g, b] = oklchToRgb(clamp01(L), Math.max(0, C), H);
    return { r, g, b, a };
  }

  return null;
}

export function rgbToHex(color: RgbaColor, includeAlpha = false): string {
  const r = clampByte(color.r).toString(16).padStart(2, "0");
  const g = clampByte(color.g).toString(16).padStart(2, "0");
  const b = clampByte(color.b).toString(16).padStart(2, "0");
  if (includeAlpha && color.a < 1) {
    const a = clampByte(color.a * 255).toString(16).padStart(2, "0");
    return `#${r}${g}${b}${a}`;
  }
  return `#${r}${g}${b}`;
}

export function resolveColorToHex(value: string): string | null {
  const parsed = parseColor(value);
  if (!parsed) return null;
  return rgbToHex(parsed, false);
}

/**
 * WCAG 2.1 relative luminance (0.0 black to 1.0 white).
 */
export function relativeLuminance(color: RgbaColor): number {
  const r = srgbToLinear(color.r / 255);
  const g = srgbToLinear(color.g / 255);
  const b = srgbToLinear(color.b / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * WCAG 2.1 contrast ratio in [1, 21].
 */
export function contrastRatio(fg: RgbaColor, bg: RgbaColor): number {
  // Composite translucent foreground over opaque background when needed.
  const effectiveFg: RgbaColor =
    fg.a < 1
      ? {
          r: fg.r * fg.a + bg.r * (1 - fg.a),
          g: fg.g * fg.a + bg.g * (1 - fg.a),
          b: fg.b * fg.a + bg.b * (1 - fg.a),
          a: 1,
        }
      : fg;

  const l1 = relativeLuminance(effectiveFg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Converts sRGB to CIE Lab (D65 illuminant).
 */
export function rgbToLab(color: RgbaColor): LabColor {
  const r = srgbToLinear(color.r / 255);
  const g = srgbToLinear(color.g / 255);
  const b = srgbToLinear(color.b / 255);

  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;

  const f = (t: number): number =>
    t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;

  const fx = f(x);
  const fy = f(y);
  const fz = f(z);

  return {
    L: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

/**
 * Computes perceptual color difference using CIEDE2000 (ΔE00).
 */
export function deltaE2000(lab1: LabColor, lab2: LabColor): number {
  const rad = Math.PI / 180;
  const deg = 180 / Math.PI;

  const c1 = Math.hypot(lab1.a, lab1.b);
  const c2 = Math.hypot(lab2.a, lab2.b);
  const cBar = (c1 + c2) / 2;
  const cBar7 = Math.pow(cBar, 7);
  const g = 0.5 * (1 - Math.sqrt(cBar7 / (cBar7 + Math.pow(25, 7))));

  const a1p = lab1.a * (1 + g);
  const a2p = lab2.a * (1 + g);
  const c1p = Math.hypot(a1p, lab1.b);
  const c2p = Math.hypot(a2p, lab2.b);

  const hAngle = (a: number, b: number): number => {
    if (a === 0 && b === 0) return 0;
    const angle = Math.atan2(b, a) * deg;
    return angle >= 0 ? angle : angle + 360;
  };

  const h1p = hAngle(a1p, lab1.b);
  const h2p = hAngle(a2p, lab2.b);

  const dLp = lab2.L - lab1.L;
  const dCp = c2p - c1p;

  let dhp = 0;
  if (c1p * c2p !== 0) {
    const diff = h2p - h1p;
    if (Math.abs(diff) <= 180) {
      dhp = diff;
    } else if (diff > 180) {
      dhp = diff - 360;
    } else {
      dhp = diff + 360;
    }
  }
  const dHp = 2 * Math.sqrt(c1p * c2p) * Math.sin((dhp * rad) / 2);

  const lBarP = (lab1.L + lab2.L) / 2;
  const cBarP = (c1p + c2p) / 2;

  let hBarP = h1p + h2p;
  if (c1p * c2p === 0) {
    hBarP = h1p + h2p;
  } else if (Math.abs(h1p - h2p) <= 180) {
    hBarP = (h1p + h2p) / 2;
  } else if (h1p + h2p < 360) {
    hBarP = (h1p + h2p + 360) / 2;
  } else {
    hBarP = (h1p + h2p - 360) / 2;
  }

  const T =
    1 -
    0.17 * Math.cos((hBarP - 30) * rad) +
    0.24 * Math.cos(2 * hBarP * rad) +
    0.32 * Math.cos((3 * hBarP + 6) * rad) -
    0.2 * Math.cos((4 * hBarP - 63) * rad);

  const dTheta = 30 * Math.exp(-Math.pow((hBarP - 275) / 25, 2));
  const cBarP7 = Math.pow(cBarP, 7);
  const rc = 2 * Math.sqrt(cBarP7 / (cBarP7 + Math.pow(25, 7)));
  const l50Sq = Math.pow(lBarP - 50, 2);
  const sl = 1 + (0.015 * l50Sq) / Math.sqrt(20 + l50Sq);
  const sc = 1 + 0.045 * cBarP;
  const sh = 1 + 0.015 * cBarP * T;
  const rt = -Math.sin(2 * dTheta * rad) * rc;

  const lTerm = dLp / sl;
  const cTerm = dCp / sc;
  const hTerm = dHp / sh;

  return Math.sqrt(lTerm * lTerm + cTerm * cTerm + hTerm * hTerm + rt * cTerm * hTerm);
}

/**
 * Computes CIEDE2000 color difference between two sRGB colors.
 */
export function colorDeltaE(a: RgbaColor, b: RgbaColor): number {
  return deltaE2000(rgbToLab(a), rgbToLab(b));
}

function getTokenHex(token: DesignToken): string | null {
  return resolveColorToHex(token.resolvedValue ?? token.value);
}

/**
 * Finds the nearest locked color token using CIEDE2000 perceptual distance.
 * Prefers base/semantic tokens over `@theme inline` alias tokens on ties.
 */
export function findNearestColorToken(
  input: string,
  tokens: DesignToken[],
  theme?: string,
): NearestColorMatch | null {
  const target = parseColor(input);
  if (!target) return null;
  const targetHex = rgbToHex(target, false);
  const targetLab = rgbToLab(target);

  const filtered = tokens.filter((t) => {
    if (t.category !== "color") return false;
    if (theme && t.theme !== theme) return false;
    return true;
  });

  const pool =
    filtered.length > 0
      ? filtered
      : tokens.filter((t) => t.category === "color");

  let best: NearestColorMatch | null = null;
  let bestIsAlias = true;

  for (const token of pool) {
    const hex = getTokenHex(token);
    if (!hex) continue;
    const tokenRgb = parseColor(hex);
    if (!tokenRgb) continue;

    const dE = deltaE2000(targetLab, rgbToLab(tokenRgb));
    const exact = hex.toLowerCase() === targetHex.toLowerCase();
    const isAlias = token.value.trim().startsWith("var(");
    const rounded = Math.round(dE * 100) / 100;

    if (
      best === null ||
      rounded < best.deltaE - 0.001 ||
      (Math.abs(rounded - best.deltaE) <= 0.001 && !isAlias && bestIsAlias)
    ) {
      best = {
        token,
        hex,
        deltaE: rounded,
        exact,
      };
      bestIsAlias = isAlias;
    }
  }

  return best;
}

/**
 * Suggests a locked foreground color token that meets `minRatio` contrast against `bg`,
 * choosing the candidate closest to the original `fg` color.
 */
export function suggestAccessibleForeground(
  fg: string,
  bg: string,
  minRatio: number,
  candidateTokens: DesignToken[],
): string | undefined {
  const fgRgb = parseColor(fg);
  const bgRgb = parseColor(bg);
  if (!bgRgb) return undefined;
  const fgLab = fgRgb ? rgbToLab(fgRgb) : null;

  let bestToken: string | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestRatio = -1;

  for (const token of candidateTokens) {
    if (token.category !== "color") continue;
    const candidateHex = getTokenHex(token);
    if (!candidateHex) continue;
    const candidateRgb = parseColor(candidateHex);
    if (!candidateRgb) continue;

    const ratio = contrastRatio(candidateRgb, bgRgb);
    if (ratio < minRatio) continue;

    const dist = fgLab ? deltaE2000(fgLab, rgbToLab(candidateRgb)) : 0;
    if (
      dist < bestDistance - 0.01 ||
      (Math.abs(dist - bestDistance) <= 0.01 && ratio > bestRatio)
    ) {
      bestDistance = dist;
      bestRatio = ratio;
      bestToken = token.name;
    }
  }

  return bestToken;
}
