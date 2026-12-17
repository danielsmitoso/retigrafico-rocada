import { useEffect } from "react";

import { rotuloNivel } from "@/modulos/classificacao";
import type { Quadro } from "@/modulos/painel";

const SETA =
  "absolute top-1/2 flex h-16 w-16 -translate-y-1/2 items-center justify-center rounded-full bg-white text-4xl font-extrabold text-black shadow-lg disabled:opacity-30";

/** Foto grande com setas para o quadro anterior e o próximo (também ← → e Esc no teclado). */
export function FotoModal({
  quadro,
  url,
  km,
  posicao,
  total,
  rotacao,
  aoGirar,
  aoMudar,
  aoFechar,
}: {
  quadro: Quadro;
  url: string | undefined;
  /** Texto do km (do KMZ quando houver). */
  km: string;
  posicao: number;
  total: number;
  rotacao: number;
  aoGirar: () => void;
  aoMudar: (indice: number) => void;
  aoFechar: () => void;
}) {
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      if (e.key === "Escape") aoFechar();
      if (e.key === "ArrowLeft" && posicao > 0) aoMudar(posicao - 1);
      if (e.key === "ArrowRight" && posicao < total - 1) aoMudar(posicao + 1);
    }
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [posicao, total, aoMudar, aoFechar]);

  const deitada = rotacao % 180 !== 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Foto do quadro"
      className="fixed inset-0 z-[1000] flex flex-col bg-black/95 text-white"
      onClick={aoFechar}
    >
      <div className="flex items-center gap-3 p-3" onClick={(e) => e.stopPropagation()}>
        <p className="min-w-0 flex-1 text-lg font-bold">
          {km} · {rotuloNivel(quadro.nivel_operador)}
          {quadro.moitas ? " · Moitas" : ""}
          <span className="ml-2 text-base font-normal text-white/70">
            {posicao + 1} de {total}
          </span>
        </p>
        <button type="button" onClick={aoGirar} className="h-14 shrink-0 rounded-lg border-2 border-white px-4 text-lg font-bold">
          Girar ↻
        </button>
        <button type="button" onClick={aoFechar} className="h-14 shrink-0 rounded-lg bg-white px-5 text-lg font-bold text-black">
          Fechar
        </button>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden" onClick={(e) => e.stopPropagation()}>
        {url ? (
          <img
            src={url}
            alt={`Quadro ${km}`}
            className="absolute left-1/2 top-1/2 object-contain"
            style={{
              transform: `translate(-50%, -50%) rotate(${rotacao}deg)`,
              width: deitada ? "100vh" : "100%",
              height: deitada ? "100vw" : "100%",
              maxWidth: deitada ? "calc(100vh - 6rem)" : "100%",
            }}
          />
        ) : (
          <p className="flex h-full items-center justify-center text-xl font-bold">
            {url === "" ? "Foto não disponível" : "Carregando foto..."}
          </p>
        )}
        <button
          type="button"
          aria-label="Foto anterior"
          disabled={posicao === 0}
          onClick={() => aoMudar(posicao - 1)}
          className={`${SETA} left-3`}
        >
          ‹
        </button>
        <button
          type="button"
          aria-label="Próxima foto"
          disabled={posicao >= total - 1}
          onClick={() => aoMudar(posicao + 1)}
          className={`${SETA} right-3`}
        >
          ›
        </button>
      </div>
    </div>
  );
}
