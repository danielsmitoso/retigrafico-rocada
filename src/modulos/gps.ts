// Módulo de GPS: distância por haversine, filtro de precisão e gatilho de captura a cada 20 m.

export const INTERVALO_CAPTURA_M = 20;
export const PRECISAO_MAXIMA_M = 25;
export const VELOCIDADE_MINIMA_KMH = 3;
export const VELOCIDADE_ALERTA_KMH = 60;
/** Acima disso entre dois fixes consideramos salto do GPS e descartamos o deslocamento. */
const VELOCIDADE_IMPOSSIVEL_KMH = 250;

export interface Fix {
  lat: number;
  lon: number;
  precisao_m: number;
  /** Velocidade informada pelo aparelho em m/s, ou null. */
  velocidade_ms: number | null;
  rumo: number | null;
  /** Instante do fix em milissegundos. */
  t: number;
}

export interface ResultadoFix {
  /** false quando o fix foi ignorado por precisão ruim. */
  aceito: boolean;
  /** true quando este fix completou mais 20 m e deve gerar um quadro. */
  capturar: boolean;
  velocidade_kmh: number | null;
  distancia_m: number;
}

/** Distância em metros entre dois pontos (fórmula de haversine). */
export function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371008.8;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** km_estimado = km_inicial ± distância/1000, conforme o km cresce ou decresce no sentido percorrido. */
export function kmEstimado(kmInicial: number, crescente: boolean, distanciaM: number): number {
  return crescente ? kmInicial + distanciaM / 1000 : kmInicial - distanciaM / 1000;
}

/**
 * Acumula a distância rodada e avisa quando capturar.
 * - Ignora fixes com precisão pior que 25 m.
 * - Parado (< 3 km/h) não acumula nem captura; o ponto de referência fica onde o
 *   veículo parou, para o "tremor" do GPS não virar distância.
 * - A cada intervalo (padrão 20 m) acumulado pede um quadro (no máximo um por fix).
 */
export class Odometro {
  distancia_m: number;
  velocidade_kmh: number | null = null;
  private ancora: Fix | null = null;
  private ultimo: Fix | null = null;
  private proxima: number;
  private intervalo_m: number;

  /** `intervaloM` = distância entre quadros (padrão 20 m; a equipe pode escolher 50 ou 100 m). */
  constructor(distanciaInicial = 0, intervaloM = INTERVALO_CAPTURA_M) {
    this.distancia_m = distanciaInicial;
    this.intervalo_m = intervaloM > 0 ? intervaloM : INTERVALO_CAPTURA_M;
    this.proxima = distanciaInicial > 0 ? distanciaInicial + this.intervalo_m : 0;
  }

  processar(fix: Fix): ResultadoFix {
    const nada = (aceito: boolean): ResultadoFix => ({
      aceito,
      capturar: false,
      velocidade_kmh: this.velocidade_kmh,
      distancia_m: this.distancia_m,
    });

    if (!(fix.precisao_m <= PRECISAO_MAXIMA_M)) return nada(false);

    let v: number | null =
      fix.velocidade_ms != null && fix.velocidade_ms >= 0 ? fix.velocidade_ms * 3.6 : null;
    if (v == null && this.ultimo) {
      const dt = (fix.t - this.ultimo.t) / 1000;
      if (dt > 0) {
        v = (haversine(this.ultimo.lat, this.ultimo.lon, fix.lat, fix.lon) / dt) * 3.6;
      }
    }
    this.ultimo = fix;
    this.velocidade_kmh = v;

    if (v == null || v < VELOCIDADE_MINIMA_KMH) {
      if (!this.ancora) this.ancora = fix;
      return nada(true);
    }

    if (this.ancora) {
      const d = haversine(this.ancora.lat, this.ancora.lon, fix.lat, fix.lon);
      const dt = (fix.t - this.ancora.t) / 1000;
      if (dt > 0 && (d / dt) * 3.6 > VELOCIDADE_IMPOSSIVEL_KMH) {
        this.ancora = fix;
        return nada(true);
      }
      this.distancia_m += d;
    }
    this.ancora = fix;

    if (this.distancia_m >= this.proxima) {
      this.proxima += this.intervalo_m;
      // Depois de um buraco de sinal não tentamos "recuperar" quadros atrasados.
      if (this.distancia_m >= this.proxima) this.proxima = this.distancia_m;
      return {
        aceito: true,
        capturar: true,
        velocidade_kmh: v,
        distancia_m: this.distancia_m,
      };
    }
    return nada(true);
  }
}

/** Liga o GPS em alta precisão. Devolve a função que desliga. */
export function iniciarGps(
  aoFix: (fix: Fix) => void,
  aoErro: (mensagem: string) => void,
): () => void {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    aoErro("Este aparelho não tem GPS disponível no navegador.");
    return () => {};
  }
  const id = navigator.geolocation.watchPosition(
    (pos) => {
      const c = pos.coords;
      aoFix({
        lat: c.latitude,
        lon: c.longitude,
        precisao_m: c.accuracy,
        velocidade_ms: c.speed != null && !Number.isNaN(c.speed) ? c.speed : null,
        rumo: c.heading != null && !Number.isNaN(c.heading) ? c.heading : null,
        t: pos.timestamp || Date.now(),
      });
    },
    (erro) => {
      if (erro.code === erro.PERMISSION_DENIED) {
        aoErro("GPS bloqueado. Libere a localização para este app nas configurações.");
      } else {
        aoErro("GPS sem sinal.");
      }
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}
