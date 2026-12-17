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
