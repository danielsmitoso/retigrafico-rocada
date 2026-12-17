import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { useFila } from "@/hooks/use-fila";
import {
  abrirCamera,
  anguloDaTela,
  cameraAbaixoDoMinimo,
  capturarQuadro,
  criarWakeLock,
  dimensoesCorrigidas,
  gerarUuid,
  pararCamera,
} from "@/modulos/captura";
import { formatarKm, ROTULO_NIVEL } from "@/modulos/classificacao";
import { definirSessaoAtiva, lerSessaoAtiva } from "@/modulos/config";
import {
  atualizarSessao,
  enviarAgora,
  obterSessao,
  salvarQuadro,
  solicitarSincronizacao,
} from "@/modulos/fila";
import { desenharGrade, encaixar, prepararTela } from "@/modulos/grade";
import {
  iniciarGps,
  kmEstimado,
  Odometro,
  PRECISAO_MAXIMA_M,
  VELOCIDADE_ALERTA_KMH,
  type Fix,
} from "@/modulos/gps";
import type { Nivel, QuadroLocal, SessaoLocal } from "@/modulos/tipos";

export const Route = createFileRoute("/captura")({
  component: Captura,
});

/** Sem fix aceito há mais que isso = "GPS sem sinal". */
const SEM_SINAL_MS = 10_000;

const COR_BOTAO: Record<Nivel, string> = {
  1: "bg-green-600 text-white",
  2: "bg-yellow-400 text-black",
  3: "bg-red-600 text-white",
};

/** true quando o celular está em pé (a faixa de 4 m não cabe direito no quadro). */
function telaEmPe() {
  const a = anguloDaTela();
  if (a === 90 || a === 270) return false;
  return window.innerHeight > window.innerWidth;
}

function Captura() {
  const navigate = useNavigate();
  const fila = useFila();
  const videoRef = useRef<HTMLVideoElement>(null);
  const telaRef = useRef<HTMLCanvasElement>(null);
  const sessaoRef = useRef<SessaoLocal | null>(null);
  const nivelRef = useRef<Nivel | null>(null);
  const moitasRef = useRef(false);

  const [sessao, setSessao] = useState<SessaoLocal | null>(null);
  const [nivel, setNivel] = useState<Nivel | null>(null);
  const [moitas, setMoitas] = useState(false);
  const [velocidade, setVelocidade] = useState<number | null>(null);
  const [precisao, setPrecisao] = useState<number | null>(null);
  const [distancia, setDistancia] = useState(0);
  const [quadros, setQuadros] = useState(0);
  const [semSinal, setSemSinal] = useState(true);
  const [gpsErro, setGpsErro] = useState<string | null>(null);
  const [cameraErro, setCameraErro] = useState<string | null>(null);
  const [cameraBaixa, setCameraBaixa] = useState(false);
  const [falhaSalvar, setFalhaSalvar] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [encerrando, setEncerrando] = useState(false);
  const [grade, setGrade] = useState(true);
  const [detalhes, setDetalhes] = useState(false);
  const [emPe, setEmPe] = useState(false);
  const calibracao = sessao?.calibracao ?? null;

  // Grade da calibração sobre o vídeo.
  useEffect(() => {
    const tela = telaRef.current;
    const video = videoRef.current;
    if (!tela || !video) return;
    const desenhar = () => {
      const ctx = prepararTela(tela);
      if (!ctx || !grade || !calibracao || !video.videoWidth) return;
      const d = dimensoesCorrigidas(video.videoWidth, video.videoHeight);
      const area = encaixar(tela.clientWidth, tela.clientHeight, d.largura, d.altura, "cover");
      desenharGrade(ctx, calibracao.H, calibracao.comprimento_m, area);
    };
    desenhar();
    const observador = new ResizeObserver(desenhar);
    observador.observe(tela);
    video.addEventListener("loadedmetadata", desenhar);
    video.addEventListener("resize", desenhar);
    return () => {
      observador.disconnect();
      video.removeEventListener("loadedmetadata", desenhar);
      video.removeEventListener("resize", desenhar);
    };
  }, [grade, calibracao]);

  // Alerta de celular em pé: pela orientação da tela (não pelo vídeo, que no iPhone vem sempre em pé).
  useEffect(() => {
    const conferir = () => setEmPe(telaEmPe());
    conferir();
    window.addEventListener("resize", conferir);
    screen.orientation?.addEventListener?.("change", conferir);
    return () => {
      window.removeEventListener("resize", conferir);
      screen.orientation?.removeEventListener?.("change", conferir);
    };
  }, []);

  useEffect(() => {
    let cancelado = false;
    let stream: MediaStream | null = null;
    let pararGps = () => {};
    let ultimoAceito = 0;
    let capturando = false;
    const wake = criarWakeLock();

    async function capturar(s: SessaoLocal, fix: Fix, distanciaM: number, v: number | null) {
      const video = videoRef.current;
      if (!video) return;
      const { blob, largura, altura } = await capturarQuadro(video);
      const id = gerarUuid();
      const quadro: QuadroLocal = {
        id,
        sessao_id: s.id,
        capturado_em: new Date().toISOString(),
        lat: fix.lat,
        lon: fix.lon,
        precisao_m: fix.precisao_m,
        velocidade_kmh: v,
        rumo: fix.rumo,
        distancia_m: distanciaM,
        km_estimado: kmEstimado(s.km_inicial, s.km_crescente, distanciaM),
        nivel_operador: nivelRef.current,
        moitas: moitasRef.current,
        storage_path: `${s.id}/${id}.jpg`,
        largura,
        altura,
        enviado: 0,
        tentativas: 0,
      };
      await salvarQuadro(quadro, blob);
      if (!cancelado) {
        setQuadros((n) => n + 1);
        setFalhaSalvar(false);
      }
      solicitarSincronizacao();
    }

    void (async () => {
      const id = lerSessaoAtiva();
      const s = id ? await obterSessao(id).catch(() => undefined) : undefined;
      if (cancelado) return;
      if (!s || s.encerrada_em) {
        definirSessaoAtiva(null);
        void navigate({ to: "/" });
        return;
      }
      sessaoRef.current = s;
      setSessao(s);
      setDistancia(s.distancia_m);
      setQuadros(s.total_quadros);
      void wake.ativar();

      const odometro = new Odometro(s.distancia_m, s.intervalo_m);
      pararGps = iniciarGps(
        (fix) => {
          const r = odometro.processar(fix);
          if (r.aceito) {
            ultimoAceito = Date.now();
            setGpsErro(null);
            setSemSinal(false);
          }
          setPrecisao(fix.precisao_m);
          setVelocidade(r.velocidade_kmh);
          setDistancia(r.distancia_m);
          if (r.capturar && !capturando) {
            capturando = true;
            capturar(s, fix, r.distancia_m, r.velocidade_kmh)
              .catch(() => {
                if (!cancelado) setFalhaSalvar(true);
              })
              .finally(() => {
                capturando = false;
              });
          }
        },
        (mensagem) => setGpsErro(mensagem),
      );

      try {
        const aberta = await abrirCamera();
        if (cancelado) {
          pararCamera(aberta);
          return;
        }
        stream = aberta;
        const video = videoRef.current;
        if (video) {
          video.srcObject = aberta;
          await video.play().catch(() => {});
        }
      } catch (e) {
        const nome = (e as DOMException | null)?.name;
        setCameraErro(
          nome === "NotAllowedError"
            ? "Câmera bloqueada. Libere a câmera para este app nas configurações."
            : "Não foi possível abrir a câmera.",
        );
      }
    })();

    const relogio = setInterval(() => {
      setSemSinal(Date.now() - ultimoAceito > SEM_SINAL_MS);
    }, 1000);
    const orientacao = screen.orientation as ScreenOrientation & {
      lock?: (o: string) => Promise<void>;
    };
    void orientacao?.lock?.("landscape").catch(() => {});

    return () => {
      cancelado = true;
      clearInterval(relogio);
      pararGps();
      pararCamera(stream);
      wake.liberar();
    };
  }, [navigate]);

  function aoAbrirVideo() {
    const video = videoRef.current;
    const s = sessaoRef.current;
    if (!video || !video.videoWidth) return;
    setCameraBaixa(cameraAbaixoDoMinimo(video.videoWidth, video.videoHeight));
    const d = dimensoesCorrigidas(video.videoWidth, video.videoHeight);
    const resolucao = `${video.videoWidth}x${video.videoHeight}${d.rotacao ? ` (girado ${d.rotacao}°)` : ""}`;
    if (s) {
      void atualizarSessao(s.id, (local) => {
        local.resolucao = resolucao;
      }).catch(() => {});
    }
  }

  function escolherNivel(n: Nivel) {
    nivelRef.current = n;
    setNivel(n);
  }
  function alternarMoitas() {
    moitasRef.current = !moitasRef.current;
    setMoitas(moitasRef.current);
  }

  async function encerrar() {
    setEncerrando(true);
    const s = sessaoRef.current;
    try {
      if (s) {
        await atualizarSessao(s.id, (local) => {
          local.encerrada_em = new Date().toISOString();
        });
      }
      definirSessaoAtiva(null);
      void enviarAgora();
      await navigate({ to: "/" });
    } catch {
      setEncerrando(false);
    }
  }

  const treino = sessao != null && sessao.modo !== "automatico";
  const rapido = velocidade != null && velocidade > VELOCIDADE_ALERTA_KMH;
  const km = sessao ? kmEstimado(sessao.km_inicial, sessao.km_crescente, distancia) : null;
  const gpsOk = !gpsErro && !semSinal && precisao != null && precisao <= PRECISAO_MAXIMA_M;
  const coletando = !cameraErro && !gpsErro && !semSinal;

  const alertas: { texto: string; cor: string }[] = [];
  if (cameraErro) alertas.push({ texto: cameraErro, cor: "bg-red-600 text-white" });
  if (gpsErro) alertas.push({ texto: gpsErro, cor: "bg-red-600 text-white" });
  else if (semSinal) alertas.push({ texto: "GPS sem sinal — sem captura", cor: "bg-red-600 text-white" });
  if (falhaSalvar) alertas.push({ texto: "Falha ao salvar a foto no aparelho", cor: "bg-red-600 text-white" });
  if (rapido)
    alertas.push({ texto: "Acima de 60 km/h — reduza para manter a nitidez", cor: "bg-yellow-400 text-black" });
  if (cameraBaixa) alertas.push({ texto: "Câmera abaixo do mínimo (1280x720)", cor: "bg-yellow-400 text-black" });
  if (sessao && !calibracao) alertas.push({ texto: "Sem calibração", cor: "bg-yellow-400 text-black" });
  if (treino && !nivel) alertas.push({ texto: "Toque no nível da vegetação", cor: "bg-white text-black" });

  const BOTAO_ACAO = "min-h-14 rounded-xl border-4 px-1 text-lg font-extrabold leading-tight";

  return (
    <main className="fixed inset-0 select-none overflow-hidden bg-black text-white">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        onLoadedMetadata={aoAbrirVideo}
        className="absolute inset-0 h-full w-full object-cover"
      />
      <canvas ref={telaRef} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />

      <div className="absolute inset-0 flex flex-col gap-2 p-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))]">
        <p className="flex shrink-0 flex-wrap items-center justify-center gap-x-2 rounded-xl bg-black/85 px-3 py-2 text-xl font-extrabold leading-snug tabular-nums sm:text-2xl">
          <span className={`whitespace-nowrap ${coletando ? "text-green-400" : "text-red-400"}`}>
            ● {coletando ? "Coletando" : "Sem captura"}
          </span>
          <span className="whitespace-nowrap">
            · {quadros} {quadros === 1 ? "quadro" : "quadros"}
          </span>
          <span className={`whitespace-nowrap ${rapido ? "text-yellow-300" : ""}`}>
            · {velocidade != null ? Math.round(velocidade) : "—"} km/h
          </span>
          <span className={`whitespace-nowrap ${gpsOk ? "" : "text-yellow-300"}`}>· GPS {gpsOk ? "ok" : "fraco"}</span>
          <span className={`whitespace-nowrap ${fila.pendentes > 0 ? "text-yellow-300" : ""}`}>
            · envio {fila.pendentes > 0 ? `pendente ${fila.pendentes}` : "ok"}
          </span>
        </p>

        {detalhes && (
          <div
            id="detalhes-captura"
            className="grid shrink-0 grid-cols-3 gap-x-2 gap-y-1 rounded-xl bg-black/85 p-2 text-center landscape:grid-cols-6"
          >
            <Dado rotulo="km/h" valor={velocidade != null ? Math.round(velocidade).toString() : "—"} />
            <Dado rotulo="GPS ± m" valor={precisao != null ? Math.round(precisao).toString() : "—"} />
            <Dado rotulo="metros" valor={Math.round(distancia).toString()} />
            <Dado rotulo="km (estimado)" valor={formatarKm(km)} />
            <Dado rotulo="quadros" valor={quadros.toString()} />
            <Dado rotulo="pendentes" valor={fila.pendentes.toString()} />
            <Dado rotulo="modo" valor={treino ? "Treino" : "Automático"} />
            <Dado rotulo="intervalo" valor={`${sessao?.intervalo_m ?? 20} m`} />
            {treino && (
              <Dado
                rotulo="nível atual"
                valor={`${nivel ? ROTULO_NIVEL[nivel] : "Sem nível"}${moitas ? " + moitas" : ""}`}
              />
            )}
          </div>
        )}

        <div className="pointer-events-none flex min-h-0 flex-1 flex-col justify-end gap-1 overflow-hidden">
          {emPe && (
            <p role="alert" className="rounded-xl border-4 border-white bg-red-600 p-4 text-center text-3xl font-extrabold leading-tight text-white">
              Gire o celular na horizontal
            </p>
          )}
          {alertas.map((a) => (
            <p key={a.texto} role="alert" className={`rounded-lg p-2 text-center text-xl font-extrabold leading-tight ${a.cor}`}>
              {a.texto}
            </p>
          ))}
        </div>

        <div className="flex shrink-0 flex-col gap-2 landscape:flex-row">
          {treino && (
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 landscape:grid-cols-4">
              <button
                type="button"
                aria-pressed={moitas}
                onClick={alternarMoitas}
                className={`min-h-16 rounded-xl border-4 px-1 font-extrabold leading-tight ${
                  moitas ? "border-white bg-red-600 text-white" : "border-white/70 bg-black/70 text-white"
                }`}
              >
                <span className="block text-lg">Moitas</span>
                <span className="block text-sm">{moitas ? "LIGADO" : "desligado"}</span>
              </button>
              {([1, 2, 3] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={nivel === n}
                  onClick={() => escolherNivel(n)}
                  className={`min-h-16 rounded-xl border-4 px-1 text-lg font-extrabold leading-tight ${COR_BOTAO[n]} ${
                    nivel === n ? "border-white" : "border-transparent opacity-60"
                  }`}
                >
                  {ROTULO_NIVEL[n]}
                </button>
              ))}
            </div>
          )}
          <div className={`grid grid-cols-3 gap-2 ${treino ? "landscape:w-2/5" : "landscape:ml-auto landscape:w-1/2"}`}>
            <button
              type="button"
              aria-expanded={detalhes}
              aria-controls="detalhes-captura"
              onClick={() => setDetalhes((d) => !d)}
              className={`${BOTAO_ACAO} ${detalhes ? "border-white bg-white text-black" : "border-white/70 bg-black/70 text-white"}`}
            >
              Detalhes
            </button>
            <button
              type="button"
              aria-pressed={grade && !!calibracao}
              disabled={!calibracao}
              onClick={() => setGrade((g) => !g)}
              className={`${BOTAO_ACAO} disabled:opacity-50 ${
                grade && calibracao ? "border-white bg-yellow-400 text-black" : "border-white/70 bg-black/70 text-white"
              }`}
            >
              Grade
            </button>
            <button
              type="button"
              onClick={() => setConfirmar(true)}
              className={`${BOTAO_ACAO} border-white bg-black/80 text-white`}
            >
              Encerrar
            </button>
          </div>
        </div>
      </div>

      {confirmar && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-encerrar"
          className="absolute inset-0 z-10 flex items-center justify-center bg-black/80 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-5 text-black">
            <h2 id="titulo-encerrar" className="text-2xl font-extrabold">
              Encerrar a coleta?
            </h2>
            <p className="mt-2 text-lg">
              {quadros} quadro(s) em {Math.round(distancia)} m. As fotos pendentes continuam sendo enviadas.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setConfirmar(false)}
                disabled={encerrando}
                className="h-16 rounded-xl border-4 border-black text-xl font-extrabold"
              >
                Continuar
              </button>
              <button
                type="button"
                onClick={() => void encerrar()}
                disabled={encerrando}
                className="h-16 rounded-xl bg-red-600 text-xl font-extrabold text-white disabled:opacity-60"
              >
                {encerrando ? "Encerrando..." : "Encerrar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function Dado({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="min-w-0">
      <p className="break-words text-xl font-extrabold leading-tight tabular-nums">{valor}</p>
      <p className="text-xs font-semibold uppercase opacity-80">{rotulo}</p>
    </div>
  );
}
