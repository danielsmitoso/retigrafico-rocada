import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { amarrarKm, chaveRodovia, converterMarcos, type MarcoBruto } from "@/modulos/marcos";
import {
  estacoes,
  fracoes,
  indiceEstacao,
  linhaDaColeta,
  MALHA_AUTOBAN,
  montarMatriz,
  normalizarSentido,
  resumoRodovia,
} from "@/modulos/retigrafico";

const marcos = converterMarcos(
  JSON.parse(readFileSync(path.resolve(__dirname, "../../public/marcos.json"), "utf8")) as MarcoBruto[],
);

describe("marcos do KMZ", () => {
  it("lê os marcos da AutoBAn e da Sorocabana", () => {
    expect(marcos.filter((m) => m.unidade === "AutoBAn" && m.rodovia === "330").length).toBeGreaterThan(100);
    expect(marcos.filter((m) => m.unidade === "Sorocabana").length).toBeGreaterThan(100);
  });
  it("normaliza o nome da rodovia", () => {
    expect(chaveRodovia("SP-330")).toBe("330");
    expect(chaveRodovia("sp 348 Bandeirantes")).toBe("348");
    expect(chaveRodovia("SP-075")).toBe("75");
  });
  it("interpola o km entre dois marcos consecutivos", () => {
    const sp330 = marcos.filter((m) => m.rodovia === "330" && m.unidade === "AutoBAn");
    const a = sp330.find((m) => m.km === 60)!;
    const b = sp330.find((m) => m.km === 61 && Math.hypot(m.lat - a.lat, m.lon - a.lon) < 0.03)!;
    expect(a && b).toBeTruthy();
    const meio = { lat: a.lat * 0.7 + b.lat * 0.3, lon: a.lon * 0.7 + b.lon * 0.3 };
    const r = amarrarKm(meio.lat, meio.lon, marcos, "330");
    expect(r).not.toBeNull();
    expect(r!.km).toBeGreaterThan(60.2);
    expect(r!.km).toBeLessThan(60.4);
  });
  it("corrige o km do teste da SP-280 (fim da sessão perto do marco km 60)", () => {
    const r = amarrarKm(-23.422184, -47.160854, marcos, "280");
    expect(r).not.toBeNull();
    expect(Math.abs(r!.km - 60)).toBeLessThan(1);
  });
  it("devolve null longe dos marcos", () => {
    expect(amarrarKm(-3.7, -38.5, marcos, "330")).toBeNull();
  });
});

describe("retigráfico AutoBAn", () => {
  const sp330 = MALHA_AUTOBAN.find((r) => r.chave === "330")!;

  it("gera as estações como na planilha (296 na SP-330, 17 na SPI-102/330)", () => {
    expect(estacoes(sp330)).toHaveLength(296);
    expect(estacoes(sp330).slice(0, 3)).toEqual([11360, 11500, 12000]);
    expect(estacoes(MALHA_AUTOBAN.find((r) => r.chave === "102")!)).toHaveLength(17);
  });
  it("acha a estação do km", () => {
    const l = estacoes(sp330);
    expect(l[indiceEstacao(l, 11.4)]).toBe(11360);
    expect(l[indiceEstacao(l, 36.49)]).toBe(36000);
    expect(indiceEstacao(l, 5)).toBe(-1);
  });
  it("lado direito vai para o canteiro lateral do sentido; canteiro vai para o central", () => {
    expect(normalizarSentido("sentido norte (interior)")).toBe("NORTE");
    expect(linhaDaColeta(sp330, "direito", "Norte")?.descricao).toBe("CANTEIRO LATERAL NORTE");
    expect(linhaDaColeta(sp330, "canteiro", "Sul")?.descricao).toBe("CANTEIRO CENTRAL");
  });
  it("classifica os blocos e calcula as frações", () => {
    const quadros = [
      ...Array.from({ length: 25 }, (_, i) => ({ km: 36 + i * 0.02, nivel: 1 })),
      ...Array.from({ length: 25 }, (_, i) => ({ km: 36.5 + i * 0.02, nivel: 3 })),
    ].map((q, i) => ({ id: String(i), sessao_id: "s1", km: q.km, nivel_operador: q.nivel, moitas: false }));
    const m = montarMatriz(sp330, [{ sessao: { id: "s1", lado: "direito", sentido: "Norte", rodovia: "SP-330" }, quadros }]);
    const linha = m.celulas["4.4"]!;
    expect(Object.values(linha).map((c) => c.nivel)).toEqual([1, 3]);
    expect(fracoes(resumoRodovia(m))).toEqual([0.5, 0, 0.5]);
  });
});

describe("correção do km inicial digitado", () => {
  it("aplica o deslocamento dos marcos a toda a sessão (caso SP-280: +10,4 km)", async () => {
    const { corrigirKmSessao } = await import("@/hooks/use-marcos");
    // 6 fotos perto dos marcos (fim da sessão) e 2 longe deles (início), com o km digitado errado.
    const reais = [
      { lat: -23.422184, lon: -47.160854, est: 49.356 },
      { lat: -23.422329, lon: -47.159405, est: 49.207 },
      { lat: -23.422584, lon: -47.157019, est: 48.962 },
      { lat: -23.422807, lon: -47.154052, est: 48.659 },
      { lat: -23.422912, lon: -47.152657, est: 48.516 },
      { lat: -23.423398, lon: -47.149824, est: 48.221 },
      { lat: -23.482694, lon: -46.994333, est: 30.008 },
      { lat: -23.457071, lon: -47.049821, est: 36.471 },
    ];
    const quadros = reais.map((r, i) => ({ id: String(i), lat: r.lat, lon: r.lon, km_estimado: r.est }));
    const c = corrigirKmSessao(quadros, marcos, "SP 280");
    expect(c.origem).toBe("kmz+deslocamento");
    expect(c.deslocamento!).toBeGreaterThan(10.2);
    expect(c.deslocamento!).toBeLessThan(10.6);
    expect(c.km["6"]!).toBeGreaterThan(40.2); // início da sessão, sem marco por perto
  });
});
