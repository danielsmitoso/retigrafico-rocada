import { describe, expect, it } from "vitest";

import { notaDaCalibracao, validarPontos } from "@/modulos/calibracao";
import { calcularTrechos, calcularTrechosPorKm, FAIXA_NIVEL } from "@/modulos/classificacao";
import { Odometro } from "@/modulos/gps";

const P = 16 / 9;
const BOM = [
  { x: 0.3, y: 0.8 },
  { x: 0.6, y: 0.8 },
  { x: 0.6, y: 0.4 },
  { x: 0.3, y: 0.4 },
];

describe("validação da calibração", () => {
  it("aceita um retângulo bem marcado e dá nota Boa", () => {
    expect(validarPontos(BOM, P)).toBeNull();
    expect(notaDaCalibracao(BOM, P)).toBe("Boa");
  });
  it("recusa retângulo cruzado", () => {
    expect(validarPontos([BOM[0]!, BOM[1]!, BOM[3]!, BOM[2]!], P)).toBe("Retângulo cruzado.");
  });
  it("recusa 1 e 2 acima de 3 e 4", () => {
    expect(validarPontos([BOM[3]!, BOM[2]!, BOM[1]!, BOM[0]!], P)).toBe("Os pontos 3 e 4 parecem trocados.");
  });
  it("recusa lado menor que 3% da largura", () => {
    expect(validarPontos([BOM[0]!, { x: 0.32, y: 0.8 }, BOM[2]!, BOM[3]!], P)).toBe("Pontos muito próximos.");
  });
  it("dá nota Refazer a um retângulo muito torto", () => {
    const torto = [BOM[0]!, BOM[1]!, { x: 0.62, y: 0.74 }, { x: 0.05, y: 0.1 }];
    expect(validarPontos(torto, P)).toBeNull();
    expect(notaDaCalibracao(torto, P)).toBe("Refazer");
  });
});

describe("agrupamento em 500 m", () => {
  it("junta 25 quadros de 20 m numa seção de 500 m, Vermelho com moitas em mais de 50%", () => {
    const quadros = Array.from({ length: 50 }, (_, i) => ({
      distancia_m: i * 20,
      nivel_operador: 1,
      moitas: i < 13,
      lat: null,
      lon: null,
    }));
    const secoes = calcularTrechos({ km_inicial: 10, km_crescente: true }, quadros, 500);
    expect(secoes.map((s) => [s.km_ini, s.km_fim, s.quadros, s.nivel_final])).toEqual([
      [10, 10.5, 25, 3],
      [10.5, 11, 25, 1],
    ]);
    expect(calcularTrechos({ km_inicial: 10, km_crescente: true }, quadros)).toHaveLength(10);
  });

  it("pelo km real, alinha os blocos aos múltiplos de 500 m da rodovia", () => {
    const quadros = [36.42, 36.48, 36.51, 36.9].map((km, i) => ({
      km,
      distancia_m: i * 20,
      nivel_operador: i < 2 ? 2 : 3,
      moitas: false,
      lat: null,
      lon: null,
    }));
    const blocos = calcularTrechosPorKm(quadros, 500);
    expect(blocos.map((b) => [b.km_ini, b.km_fim, b.nivel_final])).toEqual([
      [36, 36.5, 2],
      [36.5, 37, 3],
    ]);
  });
});

describe("regra de exibição", () => {
  it("nenhum rótulo de nível mostra centímetros", () => {
    expect(Object.values(FAIXA_NIVEL).join(" ")).not.toMatch(/cm/i);
  });
});

describe("intervalo de captura", () => {
  it("com 50 m captura menos quadros que com 20 m no mesmo percurso", () => {
    const rodar = (intervalo: number) => {
      const o = new Odometro(0, intervalo);
      let n = 0;
      for (let i = 0; i < 10; i++) {
        const r = o.processar({ lat: i * 0.000108, lon: 0, precisao_m: 5, velocidade_ms: 12, rumo: 0, t: i * 1000 });
        if (r.capturar) n += 1;
      }
      return n;
    };
    expect(rodar(50)).toBe(3);
    expect(rodar(20)).toBe(6);
  });
});
