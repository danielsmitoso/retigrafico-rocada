import { useEffect, useState } from "react";

import { amarrarKm, carregarMarcos, chaveRodovia, type KmAmarrado, type Marco } from "@/modulos/marcos";

/** Marcos de km do KMZ (carregados uma vez). */
export function useMarcos(): Marco[] | null {
  const [marcos, setMarcos] = useState<Marco[] | null>(null);
  useEffect(() => {
    let vivo = true;
    void carregarMarcos().then((m) => vivo && setMarcos(m));
    return () => {
      vivo = false;
    };
  }, []);
  return marcos;
}

export interface KmCorrigido {
  /** km final de cada quadro (KMZ direto, ou estimado + deslocamento). */
  km: Record<string, number | null>;
  /** Diferença mediana KMZ − estimado (erro do km inicial digitado), em km. */
  deslocamento: number | null;
  /** Quadros amarrados diretamente a marcos. */
  amarrados: number;
  origem: "kmz" | "kmz+deslocamento" | "estimado";
}

/**
 * Corrige o km de toda a sessão. O odômetro mede bem a distância, mas o km inicial é digitado
 * de cabeça: o erro é uma constante (2,45 km na SP-348 e 10,4 km na SP-280 nos testes).
 * Com ≥ 5 fotos amarradas e deslocamento estável, todas as fotos recebem estimado + deslocamento;
 * assim até trechos sem marco no KMZ ficam com o km certo.
 */
export function corrigirKmSessao(
  quadros: { id: string; lat: number | null; lon: number | null; km_estimado: number | null }[],
  marcos: Marco[] | null,
  rodovia: string,
): KmCorrigido {
  const diretos = amarrarQuadros(quadros, marcos, rodovia);
  const difs = quadros
    .filter((q) => diretos[q.id] && q.km_estimado != null)
    .map((q) => diretos[q.id]!.km - q.km_estimado!)
    .sort((a, b) => a - b);
  const amarrados = difs.length;
  const km: Record<string, number | null> = {};
  if (amarrados >= 5) {
    const mediana = difs[Math.floor(amarrados / 2)]!;
    const dentro = difs.filter((d) => Math.abs(d - mediana) <= 0.3).length;
    if (dentro / amarrados >= 0.8) {
      for (const q of quadros) {
        km[q.id] = q.km_estimado != null ? Math.round((q.km_estimado + mediana) * 1000) / 1000 : (diretos[q.id]?.km ?? null);
      }
      return { km, deslocamento: mediana, amarrados, origem: "kmz+deslocamento" };
    }
  }
  if (amarrados >= quadros.length * 0.5 && amarrados > 0) {
    for (const q of quadros) km[q.id] = diretos[q.id]?.km ?? null;
    return { km, deslocamento: null, amarrados, origem: "kmz" };
  }
  for (const q of quadros) km[q.id] = q.km_estimado;
  return { km, deslocamento: null, amarrados, origem: "estimado" };
}

/** km do KMZ de cada quadro (null quando não há marco perto). */
export function amarrarQuadros(
  quadros: { id: string; lat: number | null; lon: number | null }[],
  marcos: Marco[] | null,
  rodovia: string,
): Record<string, KmAmarrado | null> {
  const chave = chaveRodovia(rodovia);
  const saida: Record<string, KmAmarrado | null> = {};
  for (const q of quadros) {
    saida[q.id] =
      marcos && q.lat != null && q.lon != null ? amarrarKm(q.lat, q.lon, marcos, chave) : null;
  }
  return saida;
}
