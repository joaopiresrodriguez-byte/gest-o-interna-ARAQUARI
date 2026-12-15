/**
 * Utilitário Client-Side para extração de paleta de cores de logomarcas
 * e cálculo de contraste WCAG 2.1 (Zero dependências externas).
 */

export interface ExtractedPalette {
  primary: string;
  secondary: string;
  palette: string[];
}

function componentToHex(c: number): string {
  const hex = Math.max(0, Math.min(255, Math.round(c))).toString(16);
  return hex.length === 1 ? '0' + hex : hex;
}

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${componentToHex(r)}${componentToHex(g)}${componentToHex(b)}`;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return isNaN(r) || isNaN(g) || isNaN(b) ? null : { r, g, b };
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return isNaN(r) || isNaN(g) || isNaN(b) ? null : { r, g, b };
  }
  return null;
}

/**
 * Calcula a luminância relativa WCAG 2.1 e retorna texto claro (#ffffff) ou escuro (#0f172a)
 * garantindo contraste mínimo legível sobre a cor da marca.
 */
export function getContrastTextColor(hex: string): '#ffffff' | '#0f172a' {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#ffffff';

  const toLinear = (channel: number) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  };

  const luminance =
    0.2126 * toLinear(rgb.r) +
    0.7152 * toLinear(rgb.g) +
    0.0722 * toLinear(rgb.b);

  return luminance > 0.179 ? '#0f172a' : '#ffffff';
}

function mixHex(hex: string, targetHex: string, weight: number): string {
  const base = hexToRgb(hex);
  const target = hexToRgb(targetHex);
  if (!base || !target) return hex;
  const w = Math.max(0, Math.min(1, weight));
  return rgbToHex(
    base.r + (target.r - base.r) * w,
    base.g + (target.g - base.g) * w,
    base.b + (target.b - base.b) * w
  );
}

/**
 * Aplica imediatamente os tokens de marca no :root para preview em tempo real.
 */
export function applyBrandThemeToRoot(primary?: string, secondary?: string): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const brandColor = primary && /^#[0-9A-Fa-f]{6}$/.test(primary) ? primary : '#131B4D';
  const onPrimary = getContrastTextColor(brandColor);

  const isSigoraDefault = brandColor.toUpperCase() === '#131B4D';
  const darkColor = isSigoraDefault ? '#0D133A' : mixHex(brandColor, '#000000', 0.28);
  const lightColor = isSigoraDefault ? '#1e2a6e' : mixHex(brandColor, '#FFFFFF', 0.18);

  root.style.setProperty('--brand-primary', brandColor);
  root.style.setProperty('--brand-primary-light', lightColor);
  root.style.setProperty('--brand-primary-dark', darkColor);
  root.style.setProperty('--brand-on-primary', onPrimary);
  if (secondary && /^#[0-9A-Fa-f]{6}$/.test(secondary)) {
    root.style.setProperty('--brand-secondary', secondary);
  }
}

/**
 * Extrai as cores dominantes de uma imagem (File ou URL) usando Canvas 64x64.
 * Ignora transparência, brancos, pretos e cinzas neutros.
 */
export function extractColorsFromImage(source: File | string): Promise<ExtractedPalette> {
  return new Promise((resolve) => {
    const fallback: ExtractedPalette = {
      primary: '#131B4D',
      secondary: '#C59B38',
      palette: ['#131B4D', '#C59B38', '#0f766e'],
    };

    const img = new Image();
    img.crossOrigin = 'Anonymous';

    let objectUrl: string | null = null;
    if (source instanceof File) {
      objectUrl = URL.createObjectURL(source);
      img.src = objectUrl;
    } else {
      img.src = source;
    }

    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          if (objectUrl) URL.revokeObjectURL(objectUrl);
          return resolve(fallback);
        }

        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;

        const buckets: Record<string, { r: number; g: number; b: number; count: number; score: number }> = {};

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];

          if (a < 128) continue; // Ignora transparente
          if (r > 235 && g > 235 && b > 235) continue; // Ignora branco
          if (r < 25 && g < 25 && b < 25) continue; // Ignora preto

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const saturation = max - min;
          if (saturation < 20) continue; // Ignora cinzas

          // Quantização em blocos de 24
          const qr = Math.round(r / 24) * 24;
          const qg = Math.round(g / 24) * 24;
          const qb = Math.round(b / 24) * 24;
          const key = `${qr},${qg},${qb}`;

          if (!buckets[key]) {
            buckets[key] = { r: 0, g: 0, b: 0, count: 0, score: 0 };
          }
          buckets[key].r += r;
          buckets[key].g += g;
          buckets[key].b += b;
          buckets[key].count += 1;
          buckets[key].score += 1 + saturation / 128;
        }

        const sorted = Object.values(buckets).sort((a, b) => b.score - a.score);

        if (sorted.length === 0) {
          if (objectUrl) URL.revokeObjectURL(objectUrl);
          return resolve(fallback);
        }

        const distinctColors: { r: number; g: number; b: number; hex: string }[] = [];
        for (const bucket of sorted) {
          const avgR = bucket.r / bucket.count;
          const avgG = bucket.g / bucket.count;
          const avgB = bucket.b / bucket.count;

          const tooClose = distinctColors.some((c) => {
            const dist = Math.hypot(c.r - avgR, c.g - avgG, c.b - avgB);
            return dist < 65;
          });

          if (!tooClose) {
            distinctColors.push({ r: avgR, g: avgG, b: avgB, hex: rgbToHex(avgR, avgG, avgB) });
          }
          if (distinctColors.length >= 4) break;
        }

        if (objectUrl) URL.revokeObjectURL(objectUrl);

        const primary = distinctColors[0]?.hex || fallback.primary;
        const secondary = distinctColors[1]?.hex || fallback.secondary;
        const palette = distinctColors.map((c) => c.hex);

        resolve({ primary, secondary, palette });
      } catch {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        resolve(fallback);
      }
    };

    img.onerror = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      resolve(fallback);
    };
  });
}
