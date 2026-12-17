import "leaflet/dist/leaflet.css";

import type { Map as MapaLeaflet } from "leaflet";
import { useEffect, useRef } from "react";

import { comoNivel, COR_NIVEL } from "@/modulos/classificacao";
import type { Marco } from "@/modulos/marcos";
import type { Quadro } from "@/modulos/painel";

const ROXO = "#7c3aed";

/** Mapa com um círculo por quadro (cor = nível, borda roxa = moitas) e os marcos de km do KMZ. */
export function MapaSessao({
  quadros,
  marcos,
  aoAbrir,
}: {
  quadros: Quadro[];
  marcos?: Marco[];
  aoAbrir: (indice: number) => void;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const abrir = useRef(aoAbrir);
  abrir.current = aoAbrir;

  useEffect(() => {
    let cancelado = false;
    let mapa: MapaLeaflet | null = null;
    void import("leaflet").then(({ default: L }) => {
      if (cancelado || !caixa.current) return;
      mapa = L.map(caixa.current, { preferCanvas: true });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "© OpenStreetMap contributors",
      }).addTo(mapa);
      const pontos: [number, number][] = [];
      quadros.forEach((q, indice) => {
        if (q.lat == null || q.lon == null) return;
        pontos.push([q.lat, q.lon]);
        L.circleMarker([q.lat, q.lon], {
          radius: 7,
          fillColor: COR_NIVEL[comoNivel(q.nivel_operador) ?? 0],
          fillOpacity: 0.95,
          color: q.moitas ? ROXO : "#111827",
          weight: q.moitas ? 4 : 1,
        })
          .on("click", () => abrir.current(indice))
          .addTo(mapa!);
      });
      if (pontos.length > 0) {
        const limites = L.latLngBounds(pontos).pad(0.2);
        for (const m of marcos ?? []) {
          if (!limites.contains([m.lat, m.lon])) continue;
          L.circleMarker([m.lat, m.lon], { radius: 4, color: "#0f172a", weight: 2, fillColor: "#fff", fillOpacity: 1 })
            .bindTooltip(`km ${m.km}`, { permanent: false })
            .addTo(mapa!);
        }
        mapa.fitBounds(L.latLngBounds(pontos), { padding: [24, 24], maxZoom: 18 });
      } else mapa.setView([-23.0, -47.0], 8);
    });
    return () => {
      cancelado = true;
      mapa?.remove();
    };
  }, [quadros, marcos]);

  return (
    <div
      ref={caixa}
      role="region"
      aria-label="Mapa da sessão"
      className="isolate h-[360px] w-full rounded-xl border-2 border-foreground/30 lg:h-[480px]"
    />
  );
}
