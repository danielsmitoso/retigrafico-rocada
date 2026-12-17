// Módulo de calibração: homografia chão → imagem por DLT (4 pontos), sem bibliotecas.
//
// Sistema de coordenadas do chão (metros):
//   x = ao longo da via, crescendo para a frente do veículo;
//   y = para fora da via (0 = início do verde, 4 = limite da faixa de roçada).
// Coordenadas da imagem: normalizadas de 0 a 1.
import type { Ponto } from "./tipos";

/** Resolve A·x = b por eliminação de Gauss com pivoteamento parcial. */
export function resolverSistema(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((linha, i) => [...linha, b[i] ?? 0]);
  for (let col = 0; col < n; col++) {
    let pivo = col;
    for (let l = col + 1; l < n; l++) {
      if (Math.abs(M[l]![col]!) > Math.abs(M[pivo]![col]!)) pivo = l;
    }
    if (Math.abs(M[pivo]![col]!) < 1e-12) return null;
    [M[col], M[pivo]] = [M[pivo]!, M[col]!];
    for (let l = col + 1; l < n; l++) {
      const fator = M[l]![col]! / M[col]![col]!;
      for (let c = col; c <= n; c++) M[l]![c]! -= fator * M[col]![c]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let l = n - 1; l >= 0; l--) {
    let soma = M[l]![n]!;
    for (let c = l + 1; c < n; c++) soma -= M[l]![c]! * x[c]!;
    x[l] = soma / M[l]![l]!;
  }
  return x;
}

/** Homografia H (9 números) que leva `origem` a `destino` (DLT, h33 = 1). */
export function calcularHomografia(origem: Ponto[], destino: Ponto[]): number[] | null {
  if (origem.length !== 4 || destino.length !== 4) return null;
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x: X, y: Y } = origem[i]!;
    const { x: u, y: v } = destino[i]!;
    A.push([X, Y, 1, 0, 0, 0, -u * X, -u * Y]);
    b.push(u);
    A.push([0, 0, 0, X, Y, 1, -v * X, -v * Y]);
    b.push(v);
  }
  const h = resolverSistema(A, b);
  if (!h || h.some((n) => !Number.isFinite(n))) return null;
  return [...h, 1];
}

/** Aplica a homografia a um ponto; null no horizonte ou atrás da câmera. */
export function aplicarHomografia(H: number[], p: Ponto): Ponto | null {
  const w = H[6]! * p.x + H[7]! * p.y + H[8]!;
  if (!(w > 1e-6)) return null;
  return {
    x: (H[0]! * p.x + H[1]! * p.y + H[2]!) / w,
    y: (H[3]! * p.x + H[4]! * p.y + H[5]!) / w,
  };
}

/** Homografia do retângulo medido no chão (comprimento × largura, em metros) para os 4 toques. */
export function homografiaDoRetangulo(
  toques: Ponto[],
  comprimentoM: number,
  larguraM: number,
): number[] | null {
  if (!(comprimentoM > 0) || !(larguraM > 0)) return null;
  const chao: Ponto[] = [
    { x: 0, y: 0 },
    { x: comprimentoM, y: 0 },
    { x: comprimentoM, y: larguraM },
    { x: 0, y: larguraM },
  ];
  return calcularHomografia(chao, toques);
}

export interface LinhaDaGrade {
  metros: number;
  pontos: Ponto[];
}

/** Linhas paralelas à via a cada 1 m, de 0 até `ateMetros`, projetadas na imagem. */
export function linhasDaGrade(H: number[], comprimentoM: number, ateMetros = 6): LinhaDaGrade[] {
  const linhas: LinhaDaGrade[] = [];
  const passos = 60;
  const inicio = -comprimentoM;
  const fim = comprimentoM * 12;
  for (let metros = 0; metros <= ateMetros; metros++) {
    const pontos: Ponto[] = [];
    for (let i = 0; i <= passos; i++) {
      const x = inicio + ((fim - inicio) * i) / passos;
      const p = aplicarHomografia(H, { x, y: metros });
      const dentro = p && p.x > -0.3 && p.x < 1.3 && p.y > -0.3 && p.y < 1.3;
      if (dentro) pontos.push(p);
      else if (pontos.length > 0) break;
    }
    if (pontos.length >= 2) linhas.push({ metros, pontos });
  }
  return linhas;
}
