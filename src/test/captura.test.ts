import { describe, expect, it } from "vitest";

import { QUALIDADE_JPEG, rotacaoNecessaria, tamanhoDoQuadro } from "@/modulos/captura";

describe("tamanho do quadro", () => {
  it("limita o lado maior a 1280 px", () => {
    expect(tamanhoDoQuadro(1920, 1080)).toEqual({ largura: 1280, altura: 720 });
    expect(tamanhoDoQuadro(1080, 1920)).toEqual({ largura: 720, altura: 1280 });
    expect(QUALIDADE_JPEG).toBe(0.7);
  });
});

describe("correção de rotação do iPhone", () => {
  it("vídeo em pé com o celular deitado é girado", () => {
    expect(rotacaoNecessaria(720, 1280, 90)).toBe(-90);
    expect(rotacaoNecessaria(720, 1280, 270)).toBe(90);
  });
  it("não gira quando o vídeo já vem deitado ou o celular está em pé", () => {
    expect(rotacaoNecessaria(1280, 720, 90)).toBe(0);
    expect(rotacaoNecessaria(720, 1280, 0)).toBe(0);
  });
});
