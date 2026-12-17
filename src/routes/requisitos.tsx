import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";

import {
  checarArmazenamento,
  checarCamera,
  checarGps,
  checarHttps,
  checarWakeLock,
  type Checagem,
} from "@/modulos/requisitos";

export const Route = createFileRoute("/requisitos")({
  component: Requisitos,
});

const ITENS = [
  { chave: "https", rotulo: "HTTPS" },
  { chave: "camera", rotulo: "Câmera" },
  { chave: "resolucao", rotulo: "Resolução da câmera" },
  { chave: "gps", rotulo: "GPS" },
  { chave: "wakelock", rotulo: "Tela sempre acesa (wake lock)" },
  { chave: "armazenamento", rotulo: "Armazenamento persistente" },
] as const;
type Chave = (typeof ITENS)[number]["chave"];
type Resultados = Partial<Record<Chave, Checagem>>;

function Requisitos() {
  const [resultados, setResultados] = useState<Resultados>({});
  const [testando, setTestando] = useState(false);

  const testar = useCallback(async () => {
    setTestando(true);
    setResultados({ https: checarHttps() });
    const anotar = (parcial: Resultados) => setResultados((r) => ({ ...r, ...parcial }));
    await Promise.all([
      checarCamera().then(({ camera, resolucao }) => anotar({ camera, resolucao })),
      checarGps().then((gps) => anotar({ gps })),
      checarWakeLock().then((wakelock) => anotar({ wakelock })),
      checarArmazenamento().then((armazenamento) => anotar({ armazenamento })),
    ]);
    setTestando(false);
  }, []);

  useEffect(() => {
    void testar();
  }, [testar]);

  return (
    <main className="mx-auto min-h-screen w-full max-w-xl bg-background px-4 pb-10 pt-5 text-foreground">
      <Link to="/" className="inline-flex min-h-14 items-center text-lg font-bold text-primary underline">
        ← Início
      </Link>
      <h1 className="text-2xl font-extrabold text-primary">Requisitos</h1>
      <p className="mt-1 text-base">Se o celular pedir, toque em “Permitir” para a câmera e a localização.</p>

      <ul className="mt-4 grid gap-2">
        {ITENS.map((item) => {
          const r = resultados[item.chave];
          return (
            <li key={item.chave} className="flex items-start gap-3 rounded-xl border-2 border-foreground/30 p-3">
              <span
                aria-hidden="true"
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-2xl font-extrabold text-white ${
                  !r ? "bg-foreground/40" : r.ok ? "bg-green-600" : "bg-red-600"
                }`}
              >
                {!r ? "…" : r.ok ? "✓" : "✗"}
              </span>
              <div className="min-w-0">
                <p className="text-lg font-bold leading-tight">
                  {item.rotulo}
                  <span className="sr-only">{!r ? ": testando" : r.ok ? ": ok" : ": falhou"}</span>
                </p>
                <p className="text-base text-muted-foreground">{r ? r.detalhe : "Testando..."}</p>
              </div>
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        onClick={() => void testar()}
        disabled={testando}
        className="mt-4 h-16 w-full rounded-xl bg-primary text-xl font-extrabold text-primary-foreground disabled:opacity-60"
      >
        {testando ? "Testando..." : "Testar de novo"}
      </button>

      <section className="mt-8">
        <h2 className="text-xl font-extrabold">Instalar na tela inicial</h2>
        <div className="mt-3 rounded-xl border-2 border-foreground/30 p-3">
          <h3 className="text-lg font-bold">iPhone (iOS 18.4 ou mais novo)</h3>
          <ol className="mt-1 list-decimal pl-6 text-base">
            <li>Abra este endereço no Safari.</li>
            <li>Toque em Compartilhar.</li>
            <li>Toque em “Adicionar à Tela de Início”.</li>
          </ol>
        </div>
        <div className="mt-3 rounded-xl border-2 border-foreground/30 p-3">
          <h3 className="text-lg font-bold">Android (Chrome)</h3>
          <ol className="mt-1 list-decimal pl-6 text-base">
            <li>Abra este endereço no Chrome.</li>
            <li>Toque no menu (três pontinhos).</li>
            <li>Toque em “Instalar app”.</li>
          </ol>
        </div>
        <p className="mt-4 rounded-xl bg-yellow-400 p-3 text-lg font-bold text-black">
          Durante a coleta, deixe o app aberto na tela. Se trocar de app ou bloquear o celular, a captura para.
        </p>
        <p className="mt-3 text-base text-muted-foreground">
          Depois de instalado e aberto uma vez com internet, o app abre mesmo sem sinal.
        </p>
      </section>
    </main>
  );
}
