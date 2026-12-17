import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { useFila } from "@/hooks/use-fila";
import { deliverFile } from "@/lib/download";
import { formatarKm, rotuloNivel } from "@/modulos/classificacao";
import { gerarPacote } from "@/modulos/exportar";
import { enviarAgora, estimarArmazenamento, listarPendentes } from "@/modulos/fila";
import type { QuadroLocal } from "@/modulos/tipos";

export const Route = createFileRoute("/fila")({
  component: Fila,
});

const LIMITE_LISTA = 200;

function tamanho(bytes: number) {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1).replace(".", ",")} GB`;
  return `${Math.round(bytes / 1e6)} MB`;
}

function Fila() {
  const fila = useFila();
  const [pendentes, setPendentes] = useState<QuadroLocal[]>([]);
  const [espaco, setEspaco] = useState<{ usado: number; total: number } | null>(null);
  const [exportando, setExportando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    listarPendentes()
      .then((l) => vivo && setPendentes(l))
      .catch(() => {});
    estimarArmazenamento()
      .then((e) => vivo && setEspaco(e))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [fila.pendentes]);

  async function exportar() {
    setExportando(true);
    setAviso(null);
    try {
      const { blob, quadros } = await gerarPacote();
      if (quadros === 0) {
        setAviso("Não há fotos pendentes para exportar.");
        return;
      }
      const data = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
      await deliverFile(blob, `retigrafico-${data}.zip`);
      setAviso(`Pacote gerado com ${quadros} foto(s). As fotos continuam na fila até o envio.`);
    } catch {
      setAviso("Não foi possível gerar o pacote. Tente de novo.");
    } finally {
      setExportando(false);
    }
  }

  const situacao = !fila.online
    ? "Sem internet. O envio volta sozinho quando a conexão voltar."
    : fila.enviando
      ? "Enviando agora..."
      : fila.pendentes === 0
        ? "Tudo enviado."
        : "Aguardando a próxima tentativa de envio.";
  const porcentagem = espaco && espaco.total > 0 ? Math.min(100, (espaco.usado / espaco.total) * 100) : 0;

  return (
    <main className="mx-auto min-h-screen w-full max-w-xl bg-background px-4 pb-10 pt-5 text-foreground">
      <Link to="/" className="inline-flex h-14 items-center text-lg font-bold text-primary underline">
        ← Início
      </Link>
      <h1 className="text-2xl font-extrabold">Fila e envio</h1>

      <section className="mt-4 rounded-xl border-2 border-foreground/30 p-4">
        <p className="text-4xl font-extrabold leading-none">{fila.pendentes}</p>
        <p className="text-lg font-semibold">
          {fila.pendentes === 1 ? "quadro pendente" : "quadros pendentes"}
        </p>
        <p className="mt-2 text-base">{situacao}</p>
        {fila.ultimoErro && (
          <p className="mt-2 rounded-lg bg-yellow-300 p-2 text-base font-semibold text-black">
            Última falha: {fila.ultimoErro}
          </p>
        )}
        {fila.ultimoEnvioEm && (
          <p className="mt-1 text-sm text-muted-foreground">
            Último envio às {new Date(fila.ultimoEnvioEm).toLocaleTimeString("pt-BR")}
          </p>
        )}
        <div className="mt-4 grid gap-3">
          <button
            type="button"
            onClick={() => void enviarAgora()}
            disabled={fila.enviando || fila.pendentes === 0}
            className="h-16 rounded-xl bg-primary text-xl font-extrabold text-primary-foreground disabled:opacity-40"
          >
            Enviar pendentes
          </button>
          <button
            type="button"
            onClick={() => void exportar()}
            disabled={exportando}
            className="h-16 rounded-xl border-2 border-primary text-xl font-extrabold text-primary disabled:opacity-40"
          >
            {exportando ? "Gerando pacote..." : "Exportar pacote (zip)"}
          </button>
        </div>
        {aviso && (
          <p role="status" className="mt-3 text-base font-semibold">
            {aviso}
          </p>
        )}
      </section>

      <section className="mt-4 rounded-xl border-2 border-foreground/30 p-4">
        <h2 className="text-lg font-bold">Espaço no aparelho</h2>
        {espaco ? (
          <>
            <div className="mt-2 h-4 overflow-hidden rounded-full bg-foreground/15">
              <div className="h-full bg-primary" style={{ width: `${porcentagem}%` }} />
            </div>
            <p className="mt-2 text-base">
              {tamanho(espaco.usado)} usados de {tamanho(espaco.total)}
            </p>
          </>
        ) : (
          <p className="mt-2 text-base">Este navegador não informa o espaço usado.</p>
        )}
      </section>

      <section className="mt-4">
        <h2 className="text-lg font-bold">Quadros pendentes</h2>
        {pendentes.length === 0 ? (
          <p className="mt-2 text-base">Nenhum quadro esperando envio.</p>
        ) : (
          <ul className="mt-2 divide-y-2 divide-foreground/15 rounded-xl border-2 border-foreground/30">
            {pendentes.slice(0, LIMITE_LISTA).map((q) => (
              <li key={q.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 p-3 text-base">
                <div className="min-w-0">
                  <p className="truncate font-bold">km {formatarKm(q.km_estimado)}</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {new Date(q.capturado_em).toLocaleString("pt-BR")}
                    {q.tentativas > 0 ? ` · ${q.tentativas} tentativa(s)` : ""}
                  </p>
                </div>
                <p className="shrink-0 text-right font-semibold">
                  {rotuloNivel(q.nivel_operador)}
                  {q.moitas ? " + moitas" : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
        {pendentes.length > LIMITE_LISTA && (
          <p className="mt-2 text-sm text-muted-foreground">
            Mostrando os {LIMITE_LISTA} mais antigos de {pendentes.length}.
          </p>
        )}
      </section>
    </main>
  );
}
