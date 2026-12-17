import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { useFila } from "@/hooks/use-fila";
import { gerarUuid } from "@/modulos/captura";
import {
  carregarCalibracao,
  carregarConfig,
  CONFIG_PADRAO,
  INTERVALOS_M,
  definirSessaoAtiva,
  lerNumero,
  lerSessaoAtiva,
  salvarConfig,
} from "@/modulos/config";
import { enviarAgora, obterSessao, pedirArmazenamentoPersistente, salvarSessao } from "@/modulos/fila";
import type { ConfigColeta, Lado, Modo, NotaCalibracao, SessaoLocal } from "@/modulos/tipos";

export const Route = createFileRoute("/")({
  component: Inicio,
});

const LADOS: { valor: Lado; rotulo: string }[] = [
  { valor: "direito", rotulo: "Direito" },
  { valor: "esquerdo", rotulo: "Esquerdo" },
  { valor: "canteiro", rotulo: "Canteiro central" },
];

const MODOS: { valor: Modo; rotulo: string; detalhe: string }[] = [
  { valor: "automatico", rotulo: "Automático", detalhe: "só Iniciar e Encerrar" },
  { valor: "treino", rotulo: "Treino", detalhe: "marcar o nível na tela" },
];

const CAMPO =
  "h-14 w-full rounded-lg border-2 border-foreground/40 bg-background px-4 text-lg text-foreground outline-hidden focus:border-primary";
const ROTULO = "mb-1 block text-base font-bold text-foreground";

function Inicio() {
  const navigate = useNavigate();
  const fila = useFila();
  const [config, setConfig] = useState<ConfigColeta>(CONFIG_PADRAO);
  const [sessaoAtiva, setSessaoAtiva] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [abrindo, setAbrindo] = useState(false);
  const [calibrado, setCalibrado] = useState<boolean | null>(null);
  const [nota, setNota] = useState<NotaCalibracao | null>(null);

  useEffect(() => {
    setConfig(carregarConfig());
    const calibracao = carregarCalibracao();
    setCalibrado(calibracao != null);
    setNota(calibracao?.nota ?? null);
    const id = lerSessaoAtiva();
    if (!id) return;
    obterSessao(id)
      .then((s) => {
        if (s && !s.encerrada_em) setSessaoAtiva(id);
        else definirSessaoAtiva(null);
      })
      .catch(() => {});
  }, []);

  function mudar(parcial: Partial<ConfigColeta>) {
    const novo = { ...config, ...parcial };
    setConfig(novo);
    salvarConfig(novo);
    setErro(null);
  }

  async function iniciar() {
    const km = lerNumero(config.km_inicial);
    if (!config.operador.trim()) return setErro("Preencha o Operador.");
    if (!config.rodovia.trim()) return setErro("Preencha a Rodovia.");
    if (km == null) return setErro("Preencha o Km inicial (exemplo: 12,5).");
    setAbrindo(true);
    try {
      const sessao: SessaoLocal = {
        id: gerarUuid(),
        criado_em: new Date().toISOString(),
        operador: config.operador.trim(),
        equipe: config.equipe.trim(),
        rodovia: config.rodovia.trim(),
        sentido: config.sentido.trim(),
        lado: config.lado,
        km_inicial: km,
        km_crescente: config.km_crescente,
        dispositivo: navigator.userAgent.slice(0, 250),
        resolucao: null,
        calibracao: carregarCalibracao(),
        modo: config.modo,
        intervalo_m: config.intervalo_m,
        encerrada_em: null,
        distancia_m: 0,
        total_quadros: 0,
        sincronizada: false,
      };
      await salvarSessao(sessao);
      definirSessaoAtiva(sessao.id);
      void pedirArmazenamentoPersistente();
      await navigate({ to: "/captura" });
    } catch {
      setErro("Não foi possível salvar no aparelho. Feche outras abas e tente de novo.");
      setAbrindo(false);
    }
  }

  const botaoOpcao = (ativo: boolean) =>
    ativo
      ? "border-primary bg-primary text-primary-foreground"
      : "border-foreground/40 bg-background text-foreground";

  return (
    <main className="mx-auto min-h-screen w-full max-w-xl bg-background px-4 pb-10 pt-5 text-foreground">
      <h1 className="text-2xl font-extrabold text-primary">Retigráfico Roçada</h1>

      <section className="mt-4 flex items-center gap-3 rounded-xl border-2 border-foreground/30 p-3">
        <div className="min-w-0 flex-1">
          <p className="text-3xl font-extrabold leading-none">{fila.pendentes}</p>
          <p className="text-base font-semibold">
            {fila.pendentes === 1 ? "quadro pendente" : "quadros pendentes"}
          </p>
          <p className="text-sm text-muted-foreground">
            {!fila.online ? "Sem internet" : fila.enviando ? "Enviando..." : "Envio automático ligado"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void enviarAgora()}
          disabled={fila.enviando || fila.pendentes === 0}
          className="h-14 shrink-0 rounded-lg border-2 border-primary px-4 text-base font-bold text-primary disabled:opacity-40"
        >
          Enviar pendentes
        </button>
      </section>

      {sessaoAtiva && (
        <Link
          to="/captura"
          className="mt-4 flex h-16 items-center justify-center rounded-xl bg-yellow-400 text-xl font-extrabold text-black"
        >
          Continuar coleta em andamento
        </Link>
      )}

      <div className="mt-5 grid gap-4">
        <label>
          <span className={ROTULO}>Operador</span>
          <input className={CAMPO} value={config.operador} onChange={(e) => mudar({ operador: e.target.value })} autoComplete="name" />
        </label>
        <label>
          <span className={ROTULO}>Equipe</span>
          <input className={CAMPO} value={config.equipe} onChange={(e) => mudar({ equipe: e.target.value })} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label>
            <span className={ROTULO}>Rodovia</span>
            <input className={CAMPO} value={config.rodovia} onChange={(e) => mudar({ rodovia: e.target.value })} placeholder="SP-330" autoCapitalize="characters" />
          </label>
          <label>
            <span className={ROTULO}>Sentido</span>
            <input className={CAMPO} value={config.sentido} onChange={(e) => mudar({ sentido: e.target.value })} placeholder="Norte" />
          </label>
        </div>

        <div>
          <span className={ROTULO}>Lado</span>
          <div className="grid grid-cols-3 gap-2">
            {LADOS.map((l) => (
              <button
                key={l.valor}
                type="button"
                aria-pressed={config.lado === l.valor}
                onClick={() => mudar({ lado: l.valor })}
                className={`min-h-16 rounded-lg border-2 px-2 text-base font-bold leading-tight ${botaoOpcao(config.lado === l.valor)}`}
              >
                {l.rotulo}
              </button>
            ))}
          </div>
        </div>

        <label>
          <span className={ROTULO}>Km inicial (aproximado — o app corrige pelos marcos do KMZ)</span>
          <input className={CAMPO} value={config.km_inicial} onChange={(e) => mudar({ km_inicial: e.target.value })} inputMode="decimal" placeholder="12,5" />
        </label>

        <div>
          <span className={ROTULO}>No sentido que vou rodar, o km</span>
          <div className="grid grid-cols-2 gap-2">
            {[
              { valor: true, rotulo: "Cresce" },
              { valor: false, rotulo: "Decresce" },
            ].map((o) => (
              <button
                key={o.rotulo}
                type="button"
                aria-pressed={config.km_crescente === o.valor}
                onClick={() => mudar({ km_crescente: o.valor })}
                className={`h-14 rounded-lg border-2 text-lg font-bold ${botaoOpcao(config.km_crescente === o.valor)}`}
              >
                {o.rotulo}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className={ROTULO}>Modo</span>
          <div className="grid grid-cols-2 gap-2">
            {MODOS.map((m) => (
              <button
                key={m.valor}
                type="button"
                aria-pressed={config.modo === m.valor}
                onClick={() => mudar({ modo: m.valor })}
                className={`min-h-16 rounded-lg border-2 px-2 py-1 leading-tight ${botaoOpcao(config.modo === m.valor)}`}
              >
                <span className="block text-lg font-bold">{m.rotulo}</span>
                <span className="block text-sm font-semibold">{m.detalhe}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className={ROTULO}>Um quadro a cada</span>
          <div className="grid grid-cols-3 gap-2">
            {INTERVALOS_M.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={config.intervalo_m === m}
                onClick={() => mudar({ intervalo_m: m })}
                className={`h-14 rounded-lg border-2 text-lg font-bold ${botaoOpcao(config.intervalo_m === m)}`}
              >
                {m} m
              </button>
            ))}
          </div>
        </div>
      </div>

      {erro && (
        <p role="alert" className="mt-4 rounded-lg bg-red-600 p-3 text-lg font-bold text-white">
          {erro}
        </p>
      )}

      <button
        type="button"
        onClick={() => void iniciar()}
        disabled={abrindo}
        className="mt-5 h-24 w-full rounded-2xl bg-primary text-3xl font-extrabold text-primary-foreground shadow-lg disabled:opacity-60"
      >
        {abrindo ? "Abrindo..." : "Iniciar coleta"}
      </button>
      <p className="mt-2 text-center text-sm text-muted-foreground">
        Celular deitado no suporte e app aberto na tela durante toda a coleta.
      </p>

      <nav className="mt-6 grid gap-2">
        <Link
          to="/calibracao"
          className="flex min-h-14 items-center justify-between rounded-lg border-2 border-foreground/40 px-4 text-lg font-bold"
        >
          <span>Calibração</span>
          {calibrado != null && (
            <span className={`text-base ${calibrado ? "text-green-700" : "text-red-600"}`}>
              {calibrado ? `✓ salva${nota ? ` · ${nota}` : ""}` : "✗ não feita"}
            </span>
          )}
        </Link>
        <Link to="/requisitos" className="flex min-h-14 items-center rounded-lg border-2 border-foreground/40 px-4 text-lg font-bold">
          Requisitos e instalação
        </Link>
        <Link to="/fila" className="flex min-h-14 items-center rounded-lg border-2 border-foreground/40 px-4 text-lg font-bold">
          Fila e envio
        </Link>
        <Link to="/painel" className="flex min-h-14 items-center rounded-lg border-2 border-foreground/40 px-4 text-lg font-bold">
          Painel (escritório)
        </Link>
      </nav>
    </main>
  );
}
