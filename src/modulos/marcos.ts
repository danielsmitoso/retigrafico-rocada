// Amarração do GPS aos marcos de km do KMZ da unidade (referência linear).
// O km "estimado" pelo odômetro acumula erro (no teste da SP-280 chegou a ~10 km);
// aqui cada foto ganha o km real, interpolado entre os dois marcos mais próximos.
import { haversine } from "./gps";

/** [unidade, rodovia (número principal), km, lat, lon] — formato compacto de public/marcos.json. */
export type MarcoBruto = [string, string, number, number, number];

export interface Marco {
  unidade: string;
  rodovia: string;
  km: number;
  lat: number;
  lon: number;
}

export interface KmAmarrado {
  rodovia: string;
  unidade: string;
  km: number;
  /** Distância da foto até a linha entre os marcos, em metros (qualidade da amarração). */
  desvio_m: number;
}

/** Se o marco mais próximo estiver mais longe que isso, a foto fica sem km do KMZ. */
export const DISTANCIA_MAXIMA_M = 1500;

/** "SP-330", "sp 330", "Anhanguera SP330" → "330". "SPI-102/330" → "102". */
export function chaveRodovia(texto: string | null | undefined): string | null {
  const m = /(\d+)/.exec(texto ?? "");
  return m ? String(Number(m[1])) : null;
}

export function converterMarcos(brutos: MarcoBruto[]): Marco[] {
  return brutos.map(([unidade, rodovia, km, lat, lon]) => ({ unidade, rodovia, km, lat, lon }));
}

let cache: Promise<Marco[]> | null = null;

/** Carrega os marcos publicados com o app (funciona offline depois da 1ª abertura). */
export function carregarMarcos(): Promise<Marco[]> {
  cache ??= fetch(`${import.meta.env.BASE_URL}marcos.json`)
    .then((r) => (r.ok ? (r.json() as Promise<MarcoBruto[]>) : []))
    .then(converterMarcos)
    .catch(() => []);
  return cache;
}

/** Projeção local em metros (equiretangular), suficiente para trechos de ~1 km. */
function paraMetros(lat0: number, lat: number, lon: number) {
  const R = 6371008.8;
  const rad = Math.PI / 180;
  return { x: lon * rad * R * Math.cos(lat0 * rad), y: lat * rad * R };
}

/**
 * km do ponto pela rodovia informada:
 *  1. acha o marco mais próximo (k);
 *  2. testa os segmentos k→k+1 e k-1→k (marco mais próximo de cada km vizinho);
 *  3. projeta o ponto no segmento e interpola o km.
 * Devolve null se não há marco dessa rodovia perto do ponto.
 */
export function amarrarKm(
  lat: number,
  lon: number,
  marcos: Marco[],
  rodovia: string | null,
): KmAmarrado | null {
  const daRodovia = rodovia ? marcos.filter((m) => m.rodovia === rodovia) : marcos;
  if (daRodovia.length === 0) return null;

  let maisPerto: Marco | null = null;
  let menor = Infinity;
  for (const m of daRodovia) {
    const d = haversine(lat, lon, m.lat, m.lon);
    if (d < menor) {
      menor = d;
      maisPerto = m;
    }
  }
  if (!maisPerto || menor > DISTANCIA_MAXIMA_M) return null;
  const base = maisPerto;

  const vizinhoDoKm = (km: number) => {
    let melhor: Marco | null = null;
    let dist = Infinity;
    for (const m of daRodovia) {
      if (m.unidade !== base.unidade || Math.abs(m.km - km) > 1e-6) continue;
      const d = haversine(base.lat, base.lon, m.lat, m.lon);
      if (d < dist) {
        dist = d;
        melhor = m;
      }
    }
    // Vizinho a mais de 3 km do marco base = outro trecho/pista; descarta.
    return melhor && dist < 3000 ? melhor : null;
  };

  const p = paraMetros(lat, lat, lon);
  let resposta: KmAmarrado = { rodovia: base.rodovia, unidade: base.unidade, km: base.km, desvio_m: menor };
  let melhorDesvio = Infinity;

  for (const passo of [1, -1]) {
    const viz = vizinhoDoKm(base.km + passo);
    if (!viz) continue;
    const a = paraMetros(lat, base.lat, base.lon);
    const b = paraMetros(lat, viz.lat, viz.lon);
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const comp2 = abx * abx + aby * aby;
    if (comp2 < 1) continue;
    const t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / comp2;
    if (t < -0.05 || t > 1.05) continue;
    const tt = Math.min(1, Math.max(0, t));
    const px = a.x + tt * abx;
    const py = a.y + tt * aby;
    const desvio = Math.hypot(p.x - px, p.y - py);
    if (desvio < melhorDesvio) {
      melhorDesvio = desvio;
      resposta = {
        rodovia: base.rodovia,
        unidade: base.unidade,
        km: Math.round((base.km + passo * tt) * 1000) / 1000,
        desvio_m: desvio,
      };
    }
  }
  return resposta;
}
