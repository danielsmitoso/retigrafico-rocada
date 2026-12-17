import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";

import { formatarKm } from "@/modulos/classificacao";
import { sessoesQuery } from "@/modulos/painel";

export const Route = createFileRoute("/painel/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(sessoesQuery),
  errorComponent: Erro,
  notFoundComponent: () => <p className="p-6 text-lg font-bold">Página não encontrada.</p>,
  component: Painel,
});

const ROTULO_LADO: Record<string, string> = {
  direito: "Direito",
  esquerdo: "Esquerdo",
  canteiro: "Canteiro central",
};

function formatarData(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  });
}

function formatarDistancia(m: number) {
  return m >= 1000 ? `${(m / 1000).toFixed(2).replace(".", ",")} km` : `${Math.round(m)} m`;
}

function Erro({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <main className="mx-auto max-w-xl p-6">
      <p role="alert" className="rounded-lg bg-red-600 p-3 text-lg font-bold text-white">
        Não foi possível carregar o painel. {error instanceof Error ? error.message : ""}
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

function Painel() {
  const { data } = useSuspenseQuery(sessoesQuery);
  const sessoes = data.filter((s) => s.total_quadros > 1);

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl bg-background px-4 pb-10 pt-5 text-foreground">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 flex-1 text-2xl font-extrabold text-primary">Painel</h1>
        <Link
          to="/retigrafico"
          className="flex h-14 shrink-0 items-center rounded-lg bg-primary px-4 text-base font-bold text-primary-foreground"
        >
          Retigráfico da semana
        </Link>
        <Link to="/" className="flex h-14 shrink-0 items-center rounded-lg border-2 border-foreground/40 px-4 text-base font-bold">
          Início
        </Link>
      </div>

      {sessoes.length === 0 ? (
        <p className="mt-6 rounded-xl border-2 border-foreground/30 p-4 text-lg">Nenhuma sessão com fotos enviadas ainda.</p>
      ) : (
        <>
          <ul className="mt-4 grid gap-3 md:hidden">
            {sessoes.map((s) => (
              <li key={s.id}>
                <Link to="/painel/$sessaoId" params={{ sessaoId: s.id }} className="block rounded-xl border-2 border-foreground/30 p-3">
                  <p className="text-lg font-extrabold">
                    {s.rodovia} · {s.sentido || "—"} · {ROTULO_LADO[s.lado] ?? s.lado}
                  </p>
                  <p className="text-base">
                    {formatarData(s.criado_em)} · {s.operador}
                  </p>
                  <p className="text-base text-muted-foreground">
                    km {formatarKm(s.km_inicial)} · {formatarDistancia(s.distancia_m)} · {s.total_quadros} quadros
                  </p>
                </Link>
              </li>
            ))}
          </ul>

          <div className="mt-4 hidden overflow-x-auto rounded-xl border-2 border-foreground/30 md:block">
            <table className="w-full text-left text-base">
              <thead className="bg-muted text-sm font-bold uppercase">
                <tr>
                  {["Data", "Operador", "Rodovia", "Sentido", "Lado", "Km inicial", "Distância", "Quadros", ""].map((c) => (
                    <th key={c} className="px-3 py-3">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sessoes.map((s) => (
                  <tr key={s.id} className="border-t border-foreground/20">
                    <td className="whitespace-nowrap px-3 py-3">{formatarData(s.criado_em)}</td>
                    <td className="px-3 py-3">{s.operador}</td>
                    <td className="px-3 py-3 font-bold">{s.rodovia}</td>
                    <td className="px-3 py-3">{s.sentido || "—"}</td>
                    <td className="px-3 py-3">{ROTULO_LADO[s.lado] ?? s.lado}</td>
                    <td className="px-3 py-3">{formatarKm(s.km_inicial)}</td>
                    <td className="whitespace-nowrap px-3 py-3">{formatarDistancia(s.distancia_m)}</td>
                    <td className="px-3 py-3">{s.total_quadros}</td>
                    <td className="px-3 py-2">
                      <Link
                        to="/painel/$sessaoId"
                        params={{ sessaoId: s.id }}
                        className="inline-flex h-11 items-center rounded-lg bg-primary px-4 font-bold text-primary-foreground"
                      >
                        Abrir
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}
