// Módulo da regra de classificação da roçada: nível por quadro → nível por trecho.
// REGRA DE EXIBIÇÃO: nenhuma tela, CSV ou planilha mostra centímetros. Só Verde/Amarelo/Vermelho
// (ou 1/2/3 no retigráfico). A régua visual é critério interno de leitura.
import type { Nivel } from "./tipos";

export const TAMANHO_TRECHO_M = 100;

export const ROTULO_NIVEL: Record<Nivel, string> = { 1: "Verde", 2: "Amarelo", 3: "Vermelho" };
/** Significado operacional de cada nível (sem medidas). */
export const FAIXA_NIVEL: Record<Nivel, string> = {
  1: "conforme",
  2: "janela de roçada",
  3: "prioridade",
};
/** Cores para o mapa (o Leaflet precisa da cor em texto). */
export const COR_NIVEL: Record<Nivel | 0, string> = {
  0: "#6b7280",
  1: "#16a34a",
  2: "#eab308",
  3: "#dc2626",
};

export function comoNivel(n: number | null | undefined): Nivel | null {
  return n === 1 || n === 2 || n === 3 ? n : null;
}

export function rotuloNivel(n: number | null | undefined): string {
  const nivel = comoNivel(n);
  return nivel ? ROTULO_NIVEL[nivel] : "Sem nível";
}

export interface QuadroDoTrecho {
  distancia_m: number;
  nivel_operador: number | null;
  moitas: boolean;
  lat: number | null;
  lon: number | null;
}

export interface ResultadoTrecho {
  /** Nível de gramado mais frequente (null se nenhum quadro tem nível). */
  nivel_operador: Nivel | null;
  /** true se algum quadro do trecho tem moitas. */
  moitas: boolean;
  nivel_final: Nivel | null;
}

/**
 * Regra de cada trecho:
 *  1. Se MAIS de 50% dos quadros do trecho têm moitas → Vermelho.
 *  2. Se há moitas, mas não em mais de 50% dos quadros → no mínimo Amarelo
 *     (continua Vermelho se o gramado já for Vermelho).
 *  3. Sem moitas → vale o nível de gramado mais frequente no trecho.
 * Quadros sem nível não entram na contagem do gramado. Em empate, fica o pior.
 */
export function classificarTrecho(
  quadros: Pick<QuadroDoTrecho, "nivel_operador" | "moitas">[],
): ResultadoTrecho {
  const total = quadros.length;
  if (total === 0) return { nivel_operador: null, moitas: false, nivel_final: null };

  const contagem: Record<Nivel, number> = { 1: 0, 2: 0, 3: 0 };
  let comMoitas = 0;
  for (const q of quadros) {
    const n = comoNivel(q.nivel_operador);
    if (n) contagem[n] += 1;
    if (q.moitas) comMoitas += 1;
  }

  let gramado: Nivel | null = null;
  let maior = 0;
  for (const n of [3, 2, 1] as const) {
    if (contagem[n] > maior) {
      maior = contagem[n];
      gramado = n;
    }
  }

  const fracaoMoitas = comMoitas / total;
  let final: Nivel | null;
  if (fracaoMoitas > 0.5) final = 3;
  else if (comMoitas > 0) final = gramado === 3 ? 3 : 2;
  else final = gramado;

  return { nivel_operador: gramado, moitas: comMoitas > 0, nivel_final: final };
}

export interface TrechoCalculado extends ResultadoTrecho {
  indice: number;
  km_ini: number;
  km_fim: number;
  lat_ini: number | null;
  lon_ini: number | null;
  lat_fim: number | null;
  lon_fim: number | null;
  quadros: number;
}

/** Tamanhos de agrupamento do painel e do CSV: trechos de 100 m ou seções de 500 m. */
export const TAMANHOS_AGRUPAMENTO_M = [100, 500] as const;

/**
 * Agrupa os quadros em trechos pela distância acumulada na sessão e aplica a regra acima.
 * km_ini/km_fim seguem o sentido percorrido: sobem se o km é crescente, descem se decrescente.
 */
export function calcularTrechos(
  sessao: { km_inicial: number; km_crescente: boolean },
  quadros: QuadroDoTrecho[],
  tamanhoM: number = TAMANHO_TRECHO_M,
): TrechoCalculado[] {
  const grupos = new Map<number, QuadroDoTrecho[]>();
  for (const q of quadros) {
    const indice = Math.max(0, Math.floor(q.distancia_m / tamanhoM));
    const grupo = grupos.get(indice);
    if (grupo) grupo.push(q);
    else grupos.set(indice, [q]);
  }
  const sinal = sessao.km_crescente ? 1 : -1;
  const passoKm = tamanhoM / 1000;
  return [...grupos.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([indice, grupo]) => {
      const ordenados = [...grupo].sort((a, b) => a.distancia_m - b.distancia_m);
      const primeiro = ordenados[0];
      const ultimo = ordenados[ordenados.length - 1];
      return {
        indice,
        km_ini: arredondar(sessao.km_inicial + sinal * indice * passoKm),
        km_fim: arredondar(sessao.km_inicial + sinal * (indice + 1) * passoKm),
        lat_ini: primeiro?.lat ?? null,
        lon_ini: primeiro?.lon ?? null,
        lat_fim: ultimo?.lat ?? null,
        lon_fim: ultimo?.lon ?? null,
        quadros: grupo.length,
        ...classificarTrecho(grupo),
      };
    });
}

/**
 * Agrupa pelo km real (do KMZ) em blocos fixos da rodovia: com 500 m, 36,000–36,500, 36,500–37,000...
 * Quadros sem km ficam de fora. Os blocos seguem a ordem do km (crescente).
 */
export function calcularTrechosPorKm(
  quadros: (QuadroDoTrecho & { km: number | null })[],
  tamanhoM: number = TAMANHO_TRECHO_M,
): TrechoCalculado[] {
  const grupos = new Map<number, (QuadroDoTrecho & { km: number | null })[]>();
  for (const q of quadros) {
    if (q.km == null) continue;
    const indice = Math.floor((q.km * 1000) / tamanhoM);
    const g = grupos.get(indice);
    if (g) g.push(q);
    else grupos.set(indice, [q]);
  }
  return [...grupos.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([indice, grupo]) => {
      const ordenados = [...grupo].sort((a, b) => (a.km ?? 0) - (b.km ?? 0));
      const primeiro = ordenados[0];
      const ultimo = ordenados[ordenados.length - 1];
      return {
        indice,
        km_ini: arredondar((indice * tamanhoM) / 1000),
        km_fim: arredondar(((indice + 1) * tamanhoM) / 1000),
        lat_ini: primeiro?.lat ?? null,
        lon_ini: primeiro?.lon ?? null,
        lat_fim: ultimo?.lat ?? null,
        lon_fim: ultimo?.lon ?? null,
        quadros: grupo.length,
        ...classificarTrecho(grupo),
      };
    });
}

function arredondar(km: number) {
  return Math.round(km * 1000) / 1000;
}

export function formatarKm(km: number | null | undefined): string {
  if (km == null || !Number.isFinite(km)) return "—";
  return km.toFixed(3).replace(".", ",");
}

export interface LinhaCsv {
  km_ini: number | null;
  km_fim: number | null;
  nivel_final: number | null;
  moitas: boolean;
}

/** CSV simples: rodovia; sentido; lado; km_ini; km_fim; nivel; moitas; data; operador. */
export function gerarCsv(
  sessao: { rodovia: string; sentido: string; lado: string; operador: string; criado_em: string },
  trechos: LinhaCsv[],
): string {
  const limpar = (texto: string) => texto.replace(/[;\r\n]+/g, " ").trim();
  const data = new Date(sessao.criado_em).toLocaleDateString("pt-BR");
  const linhas = ["rodovia;sentido;lado;km_ini;km_fim;nivel;moitas;data;operador"];
  for (const t of trechos) {
    linhas.push(
      [
        limpar(sessao.rodovia),
        limpar(sessao.sentido),
        limpar(sessao.lado),
        formatarKm(t.km_ini),
        formatarKm(t.km_fim),
        rotuloNivel(t.nivel_final),
        t.moitas ? "Sim" : "Não",
        data,
        limpar(sessao.operador),
      ].join(";"),
    );
  }
  return linhas.join("\r\n") + "\r\n";
}
