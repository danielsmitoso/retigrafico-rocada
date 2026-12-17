// Calibração do suporte: retângulo medido no chão (4 toques) + régua vertical opcional.
import { homografiaDoRetangulo } from "./homografia";
import type { Calibracao, NotaCalibracao, Ponto } from "./tipos";

/** Um módulo de defensa metálica mede 4,00 m; a faixa de roçada vai até 4,00 m para fora. */
export const COMPRIMENTO_PADRAO_M = 4;
export const LARGURA_PADRAO_M = 4;
/** Lâmina da defensa (referência interna da régua; nunca exibida). */
export const REGUA_BASE_CM = 50;
export const REGUA_TOPO_CM = 75;

/** Ordem dos 4 toques (a mesma que `homografiaDoRetangulo` espera). */
export const ORDEM_DOS_PONTOS = [
  "onde começa o verde, na ponta do módulo da defensa mais perto do carro",
  "onde começa o verde, na outra ponta do mesmo módulo (4 m à frente)",
  "4 m para dentro do verde, alinhado com o canto 2",
  "4 m para dentro do verde, alinhado com o canto 1",
] as const;

/** Nenhum lado do retângulo marcado pode ser menor que 3% da largura da imagem. */
export const LADO_MINIMO = 0.03;
/** Limites da nota: razão mínima entre lados opostos e desvio máximo dos ângulos em relação a 90°. */
export const LIMITES_NOTA = {
  boa: { razao: 0.5, desvio_graus: 35 },
  regular: { razao: 0.25, desvio_graus: 60 },
} as const;

type Quad = [Ponto, Ponto, Ponto, Ponto];

/** Passa os toques (0..1) para a unidade "largura da imagem", para medir distâncias e ângulos reais. */
function emLarguras(pontos: Ponto[], proporcao: number): Quad | null {
  const [a, b, c, d] = pontos.map((p) => ({ x: p.x, y: p.y / proporcao }));
  return pontos.length === 4 && a && b && c && d ? [a, b, c, d] : null;
}

function distancia(p: Ponto, q: Ponto) {
  return Math.hypot(q.x - p.x, q.y - p.y);
}
/** Produto vetorial (o→a) × (o→b): o sinal diz para que lado a curva vira. */
function vetorial(o: Ponto, a: Ponto, b: Ponto) {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}
/** true se o segmento p1–p2 cruza o segmento p3–p4. */
function cruzam(p1: Ponto, p2: Ponto, p3: Ponto, p4: Ponto) {
  return (
    vetorial(p1, p2, p3) * vetorial(p1, p2, p4) < 0 && vetorial(p3, p4, p1) * vetorial(p3, p4, p2) < 0
  );
}

/**
 * Confere os 4 toques. Devolve o motivo da recusa, ou null se estiver tudo certo.
 * `proporcao` = largura ÷ altura do quadro congelado.
 */
export function validarPontos(pontos: Ponto[], proporcao: number): string | null {
  const q = emLarguras(pontos, proporcao);
  if (!q || !(proporcao > 0)) return "Marque os 4 cantos.";
  const [a, b, c, d] = q;
  const lados: [Ponto, Ponto][] = [[a, b], [b, c], [c, d], [d, a]];
  if (lados.some(([p, r]) => distancia(p, r) < LADO_MINIMO)) return "Pontos muito próximos.";
  if (cruzam(a, b, c, d) || cruzam(b, c, d, a)) return "Retângulo cruzado.";
  const curvas = [vetorial(a, b, c), vetorial(b, c, d), vetorial(c, d, a), vetorial(d, a, b)];
  if (!curvas.every((v) => v > 0) && !curvas.every((v) => v < 0)) {
    return "Os pontos não formam um retângulo.";
  }
  if (a.y + b.y <= c.y + d.y) return "Os pontos 3 e 4 parecem trocados.";
  return null;
}

/** Nota da calibração pela regularidade do retângulo marcado na imagem. */
export function notaDaCalibracao(pontos: Ponto[], proporcao: number): NotaCalibracao {
  const q = emLarguras(pontos, proporcao);
  if (!q) return "Refazer";
  const [a, b, c, d] = q;
  const razaoDe = (m: number, n: number) => Math.min(m, n) / Math.max(m, n);
  const razao = Math.min(
    razaoDe(distancia(a, b), distancia(c, d)),
    razaoDe(distancia(b, c), distancia(d, a)),
  );
  const angulo = (o: Ponto, p: Ponto, r: Ponto) => {
    const cos =
      ((p.x - o.x) * (r.x - o.x) + (p.y - o.y) * (r.y - o.y)) / (distancia(o, p) * distancia(o, r));
    return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
  };
  const desvio = Math.max(
    ...[angulo(a, d, b), angulo(b, a, c), angulo(c, b, d), angulo(d, c, a)].map((g) => Math.abs(g - 90)),
  );
  if (!Number.isFinite(razao) || !Number.isFinite(desvio)) return "Refazer";
  const { boa, regular } = LIMITES_NOTA;
  if (razao >= boa.razao && desvio <= boa.desvio_graus) return "Boa";
  if (razao >= regular.razao && desvio <= regular.desvio_graus) return "Regular";
  return "Refazer";
}

export interface EntradaCalibracao {
  pontos: Ponto[];
  comprimentoM: number;
  larguraM: number;
  regua: Ponto[];
  larguraPx: number;
  alturaPx: number;
}

/** Monta a calibração pronta para salvar (com a nota). Devolve null se os 4 pontos não passarem na validação. */
export function montarCalibracao(e: EntradaCalibracao): Calibracao | null {
  const proporcao = e.larguraPx / e.alturaPx;
  if (validarPontos(e.pontos, proporcao) != null) return null;
  const H = homografiaDoRetangulo(e.pontos, e.comprimentoM, e.larguraM);
  if (!H) return null;
  const [base, topo] = e.regua;
  return {
    pontos: e.pontos,
    comprimento_m: e.comprimentoM,
    largura_m: e.larguraM,
    H,
    regua: base && topo ? { base, topo, base_cm: REGUA_BASE_CM, topo_cm: REGUA_TOPO_CM } : null,
    quadro_px: { largura: e.larguraPx, altura: e.alturaPx },
    nota: notaDaCalibracao(e.pontos, proporcao),
    criada_em: new Date().toISOString(),
  };
}
