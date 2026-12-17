import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { corrigirKmSessao, useMarcos } from "@/hooks/use-marcos";
import { deliverFile } from "@/lib/download";
import { COR_NIVEL } from "@/modulos/classificacao";
import { chaveRodovia } from "@/modulos/marcos";
import { buscarQuadros, sessoesQuery } from "@/modulos/painel";
import {
  fracoes,
  gerarXlsxAutoban,
  linhaColetavel,
  MALHA_AUTOBAN,
  montarMatriz,
  resumoLinha,
  resumoRodovia,
  type ColetaRetigrafico,
  type MatrizRodovia,
} from "@/modulos/retigrafico";

export const Route = createFileRoute("/retigrafico")({
  validateSearch: (s: Record<string, unknown>): { semana?: string } =>
    typeof s["semana"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s["semana"]) ? { semana: s["semana"] } : {},
  loader: ({ context }) => context.queryClient.ensureQueryData(sessoesQuery),
  component: Retigrafico,
});

/** Segunda-feira da semana da data (horário local). */
function segundaDa(d: Date) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dia = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - dia);
  return x;
}
function iso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function br(d: Date) {
  return d.toLocaleDateString("pt-BR");
}
function pct(n: number | undefined) {
  return n == null ? "—" : `${Math.round(n * 100)}%`;
}

function Retigrafico() {
  const navigate = useNavigate();
  const { semana } = Route.useSearch();
  const inicio = useMemo(() => (semana ? new Date(`${semana}T00:00:00`) : segundaDa(new Date())), [semana]);
  const fim = useMemo(() => {
    const f = new Date(inicio);
    f.setDate(f.getDate() + 6);
    return f;
  }, [inicio]);
  const { data: todas } = useSuspenseQuery(sessoesQuery);
  const marcos = useMarcos();
  const [exportando, setExportando] = useState(false);

  const sessoes = useMemo(() => {
    const ate = new Date(fim);
    ate.setDate(ate.getDate() + 1);
    return todas.filter((s) => {
      const d = new Date(s.criado_em);
      return d >= inicio && d < ate && s.total_quadros > 1 && MALHA_AUTOBAN.some((r) => r.chave === chaveRodovia(s.rodovia));
    });
  }, [todas, inicio, fim]);

  const coletas = useQuery({
    queryKey: ["retigrafico", iso(inicio), sessoes.map((s) => s.id).join(","), marcos != null],
    enabled: marcos != null,
    queryFn: async (): Promise<ColetaRetigrafico[]> => {
      const lista: ColetaRetigrafico[] = [];
      for (const s of sessoes) {
        const quadros = await buscarQuadros(s.id);
        const km = corrigirKmSessao(quadros, marcos, s.rodovia).km;
        lista.push({
          sessao: s,
          quadros: quadros.map((q) => ({
            id: q.id,
            sessao_id: q.sessao_id,
            km: km[q.id] ?? null,
            nivel_operador: q.nivel_operador,
            moitas: q.moitas,
          })),
        });
      }
      return lista;
    },
  });

  const matrizes = useMemo<MatrizRodovia[]>(() => {
    if (!coletas.data) return [];
    return MALHA_AUTOBAN.map((r) =>
      montarMatriz(
        r,
        coletas.data.filter((c) => chaveRodovia(c.sessao.rodovia) === r.chave),
      ),
    );
  }, [coletas.data]);
  const comDados = matrizes.filter((m) => Object.keys(m.celulas).length > 0);

  const geral = useMemo(() => {
    const t = { n1: 0, n2: 0, n3: 0, semLeitura: 0, cobertura: 0 };
    let blocos = 0;
    let percorridos = 0;
    for (const m of matrizes) {
      const r = resumoRodovia(m);
      t.n1 += r.n1;
      t.n2 += r.n2;
      t.n3 += r.n3;
      t.semLeitura += r.semLeitura;
      const total = m.rodovia.linhas.filter(linhaColetavel).length * m.estacoes.length;
      blocos += total;
      percorridos += r.cobertura * total;
    }
    t.cobertura = blocos > 0 ? percorridos / blocos : 0;
    return t;
  }, [matrizes]);
  const f = fracoes(geral);

  function mudarSemana(dias: number) {
    const n = new Date(inicio);
    n.setDate(n.getDate() + dias);
    void navigate({ to: "/retigrafico", search: { semana: iso(n) } });
  }

  async function exportar() {
    setExportando(true);
    try {
      const blob = await gerarXlsxAutoban(matrizes, { inicio: br(inicio), fim: br(fim) });
      await deliverFile(blob, `AB-RET-ROC_${iso(inicio)}.xlsx`);
    } finally {
      setExportando(false);
    }
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-7xl bg-background px-4 pb-10 pt-5 text-foreground">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="min-w-0 flex-1 text-2xl font-extrabold text-primary">Retigráfico · Roçada · AutoBAn</h1>
        <Link to="/painel" className="flex h-12 items-center rounded-lg border-2 border-foreground/40 px-4 font-bold">
          Painel
        </Link>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => mudarSemana(-7)} className="h-12 rounded-lg border-2 border-foreground/40 px-3 font-bold">
          ‹ Semana anterior
        </button>
        <p className="px-2 text-lg font-bold">
          {br(inicio)} a {br(fim)}
        </p>
        <button type="button" onClick={() => mudarSemana(7)} className="h-12 rounded-lg border-2 border-foreground/40 px-3 font-bold">
          Próxima ›
        </button>
        <button
          type="button"
          onClick={() => void exportar()}
          disabled={exportando || comDados.length === 0}
          className="ml-auto h-12 rounded-lg bg-primary px-4 font-bold text-primary-foreground disabled:opacity-40"
        >
          {exportando ? "Gerando..." : "Exportar retigráfico (Excel)"}
        </button>
      </div>

      <section className="mt-4 grid grid-cols-2 gap-2 rounded-xl border-2 border-foreground/20 p-3 sm:grid-cols-5">
        <Kpi rotulo="1 · Verde" valor={pct(f?.[0])} cor={COR_NIVEL[1]} />
        <Kpi rotulo="2 · Amarelo" valor={pct(f?.[1])} cor={COR_NIVEL[2]} />
        <Kpi rotulo="3 · Vermelho" valor={pct(f?.[2])} cor={COR_NIVEL[3]} />
        <Kpi rotulo="Cobertura" valor={pct(geral.cobertura)} />
        <Kpi rotulo="Blocos sem leitura" valor={String(geral.semLeitura)} />
      </section>

      {marcos == null || coletas.isLoading ? (
        <p className="mt-6 text-lg">Carregando coletas da semana…</p>
      ) : coletas.isError ? (
        <p role="alert" className="mt-6 rounded-lg bg-red-600 p-3 font-bold text-white">
          Não foi possível carregar as coletas.
        </p>
      ) : comDados.length === 0 ? (
        <p className="mt-6 rounded-xl border-2 border-foreground/30 p-4 text-lg">
          Nenhuma coleta amarrada aos marcos da AutoBAn nesta semana ({sessoes.length} sessão(ões) no período).
        </p>
      ) : (
        comDados.map((m) => <BlocoRodovia key={m.rodovia.chave} m={m} />)
      )}

      <p className="mt-6 text-sm text-muted-foreground">
        Cada célula é um bloco de 500 m. Em branco = não percorrido · “?” = percorrido sem leitura de nível · toque na
        célula para abrir a sessão.
      </p>
    </main>
  );
}

function Kpi({ rotulo, valor, cor }: { rotulo: string; valor: string; cor?: string }) {
  return (
    <div className="rounded-lg p-2">
      <p className="flex items-center gap-1 text-sm font-semibold">
        {cor && <span className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: cor }} />}
        {rotulo}
      </p>
      <p className="text-2xl font-extrabold">{valor}</p>
    </div>
  );
}

function BlocoRodovia({ m }: { m: MatrizRodovia }) {
  const navigate = useNavigate();
  const linhas = m.rodovia.linhas.filter(linhaColetavel);
  // Mostra só a faixa de estações percorrida (± 2 blocos), para não exibir 300 colunas vazias.
  const usados = linhas.flatMap((l) => Object.keys(m.celulas[l.item] ?? {}).map(Number));
  const de = Math.max(0, Math.min(...usados) - 2);
  const ate = Math.min(m.estacoes.length - 1, Math.max(...usados) + 2);
  const indices = Array.from({ length: ate - de + 1 }, (_, k) => de + k);
  const r = resumoRodovia(m);
  const fr = fracoes(r);

  return (
    <section className="mt-5 rounded-xl border-2 border-foreground/20 p-3">
      <h2 className="text-lg font-extrabold">{m.rodovia.titulo}</h2>
      <p className="text-sm text-muted-foreground">
        Total: {pct(fr?.[0])} verde · {pct(fr?.[1])} amarelo · {pct(fr?.[2])} vermelho · cobertura {pct(r.cobertura)}
      </p>
      <div className="mt-2 overflow-x-auto">
        <table className="border-separate border-spacing-0.5 text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 min-w-44 bg-background px-2 text-left">Linha</th>
              <th className="px-1">1</th>
              <th className="px-1">2</th>
              <th className="px-1">3</th>
              {indices.map((i) => (
                <th key={i} className="min-w-7 px-0.5 font-mono font-normal text-muted-foreground">
                  {(m.estacoes[i]! / 1000).toFixed(1).replace(".", ",")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const f = fracoes(resumoLinha(m, l.item));
              return (
                <tr key={l.item}>
                  <td className="sticky left-0 z-10 bg-background px-2 py-1 text-sm font-semibold">{l.descricao}</td>
                  <td className="px-1 text-center">{pct(f?.[0])}</td>
                  <td className="px-1 text-center">{pct(f?.[1])}</td>
                  <td className="px-1 text-center">{pct(f?.[2])}</td>
                  {indices.map((i) => {
                    const c = m.celulas[l.item]?.[i];
                    if (!c) return <td key={i} className="h-7 rounded bg-foreground/5" />;
                    const cor = c.nivel ? COR_NIVEL[c.nivel] : "#9ca3af";
                    return (
                      <td key={i} className="h-7 p-0">
                        <button
                          type="button"
                          title={`km ${(m.estacoes[i]! / 1000).toFixed(3)} · ${c.fotos} foto(s)${c.moitas ? " · moitas" : ""}`}
                          onClick={() => void navigate({ to: "/painel/$sessaoId", params: { sessaoId: c.sessoes[0]! }, search: { agrupar: 500 } })}
                          className="h-7 w-7 rounded text-xs font-extrabold"
                          style={{ backgroundColor: cor, color: c.nivel === 2 ? "#000" : "#fff" }}
                        >
                          {c.nivel ?? "?"}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
