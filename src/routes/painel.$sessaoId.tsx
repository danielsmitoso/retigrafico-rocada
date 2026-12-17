import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { FotoModal } from "@/components/painel/FotoModal";
import { MapaSessao } from "@/components/painel/MapaSessao";
import { useFotos } from "@/hooks/use-fotos";
import { corrigirKmSessao, useMarcos } from "@/hooks/use-marcos";
import { deliverFile } from "@/lib/download";
import {
  calcularTrechos,
  calcularTrechosPorKm,
  comoNivel,
  COR_NIVEL,
  formatarKm,
  gerarCsv,
  rotuloNivel,
  TAMANHOS_AGRUPAMENTO_M,
} from "@/modulos/classificacao";
import { chaveRodovia } from "@/modulos/marcos";
import { sessaoQuery } from "@/modulos/painel";
import { gerarXlsxAutoban, MALHA_AUTOBAN, montarMatriz } from "@/modulos/retigrafico";

const LOTE = 30;

export const Route = createFileRoute("/painel/$sessaoId")({
  validateSearch: (search: Record<string, unknown>): { agrupar?: 500 } =>
    Number(search["agrupar"]) === 500 ? { agrupar: 500 } : {},
  loader: async ({ context, params }) => {
    await context.queryClient.ensureQueryData(sessaoQuery(params.sessaoId));
  },
  errorComponent: Erro,
  notFoundComponent: NaoEncontrada,
  component: Sessao,
});

const VOLTAR =
  "flex h-14 shrink-0 items-center rounded-lg border-2 border-foreground/40 px-4 text-base font-bold";

function NaoEncontrada() {
  return (
    <main className="mx-auto max-w-xl p-6">
      <p className="text-xl font-bold">Sessão não encontrada.</p>
      <Link to="/painel" className={`${VOLTAR} mt-4 w-fit`}>
        Voltar ao Painel
      </Link>
    </main>
  );
}

function Erro({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <main className="mx-auto max-w-xl p-6">
      <p role="alert" className="rounded-lg bg-red-600 p-3 text-lg font-bold text-white">
        Não foi possível carregar a sessão. {error instanceof Error ? error.message : ""}
      </p>
      <button
        type="button"
        onClick={() => {
          void router.invalidate();
          reset();
        }}
        className="mt-4 h-14 w-full rounded-lg bg-primary text-lg font-bold text-primary-foreground"
      >
        Tentar de novo
      </button>
    </main>
  );
}

const ROTULO_LADO: Record<string, string> = {
  direito: "Direito",
  esquerdo: "Esquerdo",
  canteiro: "Canteiro central",
};

function corDoTexto(nivel: number | null) {
  return comoNivel(nivel) === 2 ? "#000000" : "#ffffff";
}

/** Giro das fotos antigas (gravadas em pé pelo bug do iPhone), lembrado por sessão. */
function useRotacao(sessaoId: string, sugerida: number) {
  const chave = `retigrafico.rotacao.${sessaoId}`;
  const [rotacao, setRotacao] = useState<number>(() => {
    try {
      const salvo = localStorage.getItem(chave);
      return salvo != null ? Number(salvo) : sugerida;
    } catch {
      return sugerida;
    }
  });
  const girar = useCallback(() => {
    setRotacao((r) => {
      const nova = (r + 90) % 360;
      try {
        localStorage.setItem(chave, String(nova));
      } catch {
        // sem ação
      }
      return nova;
    });
  }, [chave]);
  return { rotacao, girar };
}

function Sessao() {
  const { sessaoId } = Route.useParams();
  const { data } = useSuspenseQuery(sessaoQuery(sessaoId));
  const { sessao, quadros } = data;
  const { urls, pedir } = useFotos();
  const marcos = useMarcos();
  const [mostrados, setMostrados] = useState(LOTE);
  const [aberto, setAberto] = useState<number | null>(null);
  const fim = useRef<HTMLDivElement>(null);

  const fotosEmPe = quadros.length > 0 && quadros.filter((q) => (q.altura ?? 0) > (q.largura ?? 0)).length > quadros.length / 2;
  const { rotacao, girar } = useRotacao(sessaoId, fotosEmPe ? 270 : 0);

  const correcao = useMemo(() => corrigirKmSessao(quadros, marcos, sessao.rodovia), [quadros, marcos, sessao.rodovia]);
  const usarKmz = correcao.origem !== "estimado";
  const kmDe = useCallback((q: (typeof quadros)[number]) => correcao.km[q.id] ?? null, [correcao]);
  const textoKm = (q: (typeof quadros)[number]) =>
    usarKmz ? `km ${formatarKm(correcao.km[q.id])}` : `km ${formatarKm(q.km_estimado)} (estimado)`;

  const { agrupar } = Route.useSearch();
  const tamanho = agrupar === 500 ? 500 : 100;
  const trechos = useMemo(() => {
    if (usarKmz) return calcularTrechosPorKm(quadros.map((q) => ({ ...q, km: kmDe(q) })), tamanho);
    if (tamanho === 100 && data.trechos.length > 0) {
      return data.trechos.map((t) => ({
        indice: t.indice,
        km_ini: t.km_ini,
        km_fim: t.km_fim,
        nivel_final: t.nivel_final,
        moitas: t.moitas,
        quadros: 0,
      }));
    }
    return calcularTrechos(sessao, quadros, tamanho);
  }, [usarKmz, quadros, kmDe, tamanho, data.trechos, sessao]);

  const rodoviaMalha = MALHA_AUTOBAN.find((r) => r.chave === chaveRodovia(sessao.rodovia));

  useEffect(() => {
    void pedir(quadros.slice(0, mostrados));
  }, [quadros, mostrados, pedir]);

  useEffect(() => {
    const alvo = fim.current;
    if (!alvo || mostrados >= quadros.length) return;
    const obs = new IntersectionObserver(
      (entradas) => {
        if (entradas.some((e) => e.isIntersecting)) setMostrados((n) => n + LOTE);
      },
      { rootMargin: "300px" },
    );
    obs.observe(alvo);
    return () => obs.disconnect();
  }, [mostrados, quadros.length]);

  useEffect(() => {
    if (aberto == null) return;
    void pedir(quadros.slice(Math.max(0, aberto - 1), aberto + 2));
  }, [aberto, quadros, pedir]);

  const fechar = useCallback(() => setAberto(null), []);

  function exportarCsv() {
    const csv = gerarCsv(sessao, trechos);
    const nome = `retigrafico_${sessao.rodovia}_${sessao.criado_em.slice(0, 10)}_${tamanho}m.csv`.replace(/[^\w.-]+/g, "_");
    void deliverFile(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }), nome);
  }

  async function exportarXlsx() {
    if (!rodoviaMalha) return;
    const matriz = montarMatriz(rodoviaMalha, [
      { sessao, quadros: quadros.map((q) => ({ ...q, km: kmDe(q) })) },
    ]);
    const dia = sessao.criado_em.slice(0, 10);
    const blob = await gerarXlsxAutoban([matriz], { inicio: dia, fim: dia });
    await deliverFile(blob, `AB-RET-ROC_${rodoviaMalha.codigo.replace(/\W+/g, "")}_${dia}.xlsx`);
  }

  const quadroAberto = aberto == null ? undefined : quadros[aberto];

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl bg-background px-4 pb-10 pt-5 text-foreground">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold text-primary">
            {sessao.rodovia} · {sessao.sentido || "—"} · {ROTULO_LADO[sessao.lado] ?? sessao.lado}
          </h1>
          <p className="text-base">
            {new Date(sessao.criado_em).toLocaleString("pt-BR", {
              timeZone: "America/Sao_Paulo",
              dateStyle: "short",
              timeStyle: "short",
            })}{" "}
            · {sessao.operador} · {quadros.length} quadros
          </p>
          <p className={`mt-1 text-sm font-semibold ${usarKmz ? "text-green-700" : "text-amber-700"}`}>
            {marcos == null
              ? "Carregando marcos de km…"
              : correcao.origem === "kmz+deslocamento"
                ? `Km corrigido pelos marcos do KMZ: o km inicial digitado estava ${Math.abs(correcao.deslocamento!).toFixed(2).replace(".", ",")} km ${correcao.deslocamento! > 0 ? "abaixo" : "acima"} do real (${correcao.amarrados} fotos junto a marcos).`
                : correcao.origem === "kmz"
                  ? `Km pelos marcos do KMZ (${correcao.amarrados} de ${quadros.length} fotos).`
                  : "Fora dos marcos do KMZ: usando o km estimado pelo odômetro (pode ter erro acumulado)."}
          </p>
        </div>
        <Link to="/painel" className={VOLTAR}>
          Voltar
        </Link>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section>
          <MapaSessao quadros={quadros} marcos={marcos ?? undefined} aoAbrir={setAberto} />
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {([1, 2, 3, 0] as const).map((n) => (
              <span key={n} className="inline-flex items-center gap-1">
                <span className="inline-block h-4 w-4 rounded-full" style={{ backgroundColor: COR_NIVEL[n] }} />
                {n === 0 ? "Sem nível" : rotuloNivel(n)}
              </span>
            ))}
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-4 w-4 rounded-full border-4 border-[#7c3aed]" />
              Moitas
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-3 w-3 rounded-full border-2 border-slate-900 bg-white" />
              Marco de km
            </span>
          </p>
        </section>

        <section className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="min-w-0 flex-1 text-xl font-extrabold">
              {tamanho === 500 ? "Blocos de 500 m" : "Trechos de 100 m"}
            </h2>
            <button
              type="button"
              onClick={exportarCsv}
              disabled={trechos.length === 0}
              className="h-14 shrink-0 rounded-lg border-2 border-primary px-4 text-base font-bold text-primary disabled:opacity-40"
            >
              CSV
            </button>
            {rodoviaMalha && (
              <button
                type="button"
                onClick={() => void exportarXlsx()}
                className="h-14 shrink-0 rounded-lg bg-primary px-4 text-base font-bold text-primary-foreground"
              >
                Retigráfico (Excel)
              </button>
            )}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-base font-bold">Agrupar em</span>
            {TAMANHOS_AGRUPAMENTO_M.map((m) => (
              <Link
                key={m}
                to="/painel/$sessaoId"
                params={{ sessaoId }}
                search={m === 500 ? { agrupar: 500 } : {}}
                replace
                resetScroll={false}
                aria-current={tamanho === m ? "true" : undefined}
                className={`flex h-14 items-center rounded-lg border-2 px-4 text-base font-bold ${
                  tamanho === m
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-foreground/40 bg-background text-foreground"
                }`}
              >
                {m} m
              </Link>
            ))}
          </div>
          <div className="mt-2 max-h-[420px] overflow-auto rounded-xl border-2 border-foreground/30">
            <table className="w-full text-left text-base">
              <thead className="sticky top-0 bg-muted text-sm font-bold uppercase">
                <tr>
                  <th className="px-3 py-2">Km inicial</th>
                  <th className="px-3 py-2">Km final</th>
                  <th className="px-3 py-2">Nível</th>
                  <th className="px-3 py-2">Moitas</th>
                </tr>
              </thead>
              <tbody>
                {trechos.map((t) => (
                  <tr key={t.indice} className="border-t border-foreground/20">
                    <td className="px-3 py-2">{formatarKm(t.km_ini)}</td>
                    <td className="px-3 py-2">{formatarKm(t.km_fim)}</td>
                    <td
                      className="px-3 py-2 font-bold"
                      style={{
                        backgroundColor: COR_NIVEL[comoNivel(t.nivel_final) ?? 0],
                        color: corDoTexto(t.nivel_final),
                      }}
                    >
                      {rotuloNivel(t.nivel_final)}
                    </td>
                    <td className="px-3 py-2">{t.moitas ? "Sim" : "Não"}</td>
                  </tr>
                ))}
                {trechos.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-4">
                      Nenhum trecho.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="mt-6">
        <div className="flex items-center gap-3">
          <h2 className="min-w-0 flex-1 text-xl font-extrabold">Fotos</h2>
          <button type="button" onClick={girar} className="h-12 rounded-lg border-2 border-foreground/40 px-4 font-bold">
            Girar fotos ↻
          </button>
        </div>
        <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {quadros.slice(0, mostrados).map((q, i) => {
            const url = urls[q.id];
            return (
              <li key={q.id}>
                <button
                  type="button"
                  onClick={() => setAberto(i)}
                  className="block w-full overflow-hidden rounded-lg border-2 border-foreground/30 text-left"
                >
                  <span className="flex aspect-video w-full items-center justify-center overflow-hidden bg-muted text-sm">
                    {url ? (
                      <img
                        src={url}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                        style={rotacao ? { transform: `rotate(${rotacao}deg) scale(${rotacao % 180 ? 1.78 : 1})` } : undefined}
                      />
                    ) : url === "" ? (
                      "Sem foto"
                    ) : (
                      "Carregando..."
                    )}
                  </span>
                  <span className="flex items-center gap-1 px-2 py-1 text-sm font-bold">
                    <span
                      className="inline-block h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: COR_NIVEL[comoNivel(q.nivel_operador) ?? 0] }}
                    />
                    <span className="min-w-0 truncate">
                      {textoKm(q)} · {rotuloNivel(q.nivel_operador)}
                    </span>
                  </span>
                  {q.moitas && <span className="block bg-[#7c3aed] px-2 py-0.5 text-sm font-bold text-white">Moitas</span>}
                </button>
              </li>
            );
          })}
        </ul>
        {mostrados < quadros.length && (
          <div ref={fim} className="mt-3">
            <button
              type="button"
              onClick={() => setMostrados((n) => n + LOTE)}
              className="h-14 w-full rounded-lg border-2 border-primary text-lg font-bold text-primary"
            >
              Carregar mais fotos ({Math.min(mostrados, quadros.length)} de {quadros.length})
            </button>
          </div>
        )}
      </section>

      {quadroAberto && aberto != null && (
        <FotoModal
          quadro={quadroAberto}
          url={urls[quadroAberto.id]}
          km={textoKm(quadroAberto)}
          posicao={aberto}
          total={quadros.length}
          rotacao={rotacao}
          aoGirar={girar}
          aoMudar={setAberto}
          aoFechar={fechar}
        />
      )}
    </main>
  );
}
