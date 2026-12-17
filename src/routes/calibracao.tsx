import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";

import {
  COMPRIMENTO_PADRAO_M,
  LARGURA_PADRAO_M,
  montarCalibracao,
  ORDEM_DOS_PONTOS,
  validarPontos,
} from "@/modulos/calibracao";
import { abrirCamera, desenharQuadroCorrigido, dimensoesCorrigidas, pararCamera } from "@/modulos/captura";
import { carregarCalibracao, lerNumero, salvarCalibracao } from "@/modulos/config";
import { desenharGrade, desenharMarcas, prepararTela } from "@/modulos/grade";
import type { Ponto } from "@/modulos/tipos";

export const Route = createFileRoute("/calibracao")({
  component: TelaCalibracao,
});

interface Quadro {
  url: string;
  largura: number;
  altura: number;
}

const CAMPO =
  "h-14 w-full rounded-lg border-2 border-foreground/40 bg-background px-4 text-lg text-foreground outline-hidden focus:border-primary";
const BOTAO = "min-h-14 rounded-xl border-2 border-foreground/60 px-3 text-lg font-bold disabled:opacity-40";

function formatarMetros(n: number) {
  return n.toFixed(2).replace(".", ",");
}

function TelaCalibracao() {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const telaRef = useRef<HTMLCanvasElement>(null);

  const [quadro, setQuadro] = useState<Quadro | null>(null);
  const [proporcaoVideo, setProporcaoVideo] = useState(16 / 9);
  const [cameraPronta, setCameraPronta] = useState(false);
  const [cameraErro, setCameraErro] = useState<string | null>(null);
  const [pontos, setPontos] = useState<Ponto[]>([]);
  const [regua, setRegua] = useState<Ponto[]>([]);
  const [marcandoRegua, setMarcandoRegua] = useState(false);
  const [comprimento, setComprimento] = useState(formatarMetros(COMPRIMENTO_PADRAO_M));
  const [largura, setLargura] = useState(formatarMetros(LARGURA_PADRAO_M));
  const [salvaEm, setSalvaEm] = useState<string | null>(null);

  useEffect(() => {
    const atual = carregarCalibracao();
    if (!atual) return;
    setSalvaEm(atual.criada_em);
    setComprimento(formatarMetros(atual.comprimento_m));
    setLargura(formatarMetros(atual.largura_m));
  }, []);

  useEffect(() => {
    if (quadro) return;
    let cancelado = false;
    let stream: MediaStream | null = null;
    setCameraPronta(false);
    setCameraErro(null);
    abrirCamera()
      .then(async (aberta) => {
        if (cancelado) return pararCamera(aberta);
        stream = aberta;
        const video = videoRef.current;
        if (video) {
          video.srcObject = aberta;
          await video.play().catch(() => {});
        }
      })
      .catch((e: unknown) => {
        if (cancelado) return;
        const nome = (e as DOMException | null)?.name;
        setCameraErro(
          nome === "NotAllowedError"
            ? "Câmera bloqueada. Libere a câmera para este app nas configurações."
            : "Não foi possível abrir a câmera.",
        );
      });
    return () => {
      cancelado = true;
      pararCamera(stream);
    };
  }, [quadro]);

  const comprimentoM = lerNumero(comprimento);
  const larguraM = lerNumero(largura);
  const medidasOk = comprimentoM != null && comprimentoM > 0 && larguraM != null && larguraM > 0;

  const calibracao = useMemo(() => {
    if (!quadro || pontos.length !== 4 || !medidasOk) return null;
    return montarCalibracao({
      pontos,
      comprimentoM,
      larguraM,
      regua,
      larguraPx: quadro.largura,
      alturaPx: quadro.altura,
    });
  }, [quadro, pontos, regua, medidasOk, comprimentoM, larguraM]);

  useEffect(() => {
    const tela = telaRef.current;
    if (!tela || !quadro) return;
    const desenhar = () => {
      const ctx = prepararTela(tela);
      if (!ctx) return;
      const area = { x: 0, y: 0, largura: tela.clientWidth, altura: tela.clientHeight };
      if (calibracao) desenharGrade(ctx, calibracao.H, calibracao.comprimento_m, area);
      desenharMarcas(ctx, pontos, regua, area);
    };
    desenhar();
    const observador = new ResizeObserver(desenhar);
    observador.observe(tela);
    return () => observador.disconnect();
  }, [quadro, pontos, regua, calibracao]);

  /** Congela o quadro já girado do mesmo jeito que a captura grava (corrige o bug do iPhone). */
  function congelar() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    const dims = desenharQuadroCorrigido(video, canvas);
    if (!dims) return;
    refazer();
    setQuadro({ url: canvas.toDataURL("image/jpeg", 0.8), largura: dims.largura, altura: dims.altura });
  }

  function refazer() {
    setPontos([]);
    setRegua([]);
    setMarcandoRegua(false);
  }

  function aoTocar(e: PointerEvent<HTMLCanvasElement>) {
    const caixa = e.currentTarget.getBoundingClientRect();
    if (!caixa.width || !caixa.height) return;
    const p: Ponto = {
      x: (e.clientX - caixa.left) / caixa.width,
      y: (e.clientY - caixa.top) / caixa.height,
    };
    if (pontos.length < 4) setPontos([...pontos, p]);
    else if (marcandoRegua && regua.length < 2) {
      const nova = [...regua, p];
      setRegua(nova);
      if (nova.length === 2) setMarcandoRegua(false);
    }
  }

  async function salvar() {
    if (!calibracao) return;
    salvarCalibracao(calibracao);
    await navigate({ to: "/" });
  }

  const proporcao = quadro ? quadro.largura / quadro.altura : proporcaoVideo;
  const motivo = quadro && pontos.length === 4 ? validarPontos(pontos, quadro.largura / quadro.altura) : null;
  const nota = calibracao?.nota ?? null;
  let instrucao =
    "Com o celular na horizontal, aponte para a margem com um módulo inteiro da defensa aparecendo e toque em “Congelar quadro”.";
  if (quadro) {
    if (pontos.length < 4) instrucao = `Toque no canto ${pontos.length + 1}: ${ORDEM_DOS_PONTOS[pontos.length] ?? ""}.`;
    else if (motivo) instrucao = `${motivo} Toque em “Refazer” e marque os 4 cantos de novo.`;
    else if (marcandoRegua)
      instrucao = regua.length === 0 ? "Toque na BASE da lâmina da defensa." : "Toque no TOPO da lâmina da defensa.";
    else if (!medidasOk) instrucao = "Preencha as medidas do retângulo.";
    else if (!calibracao) instrucao = "Os pontos não formam um retângulo. Toque em “Refazer”.";
    else if (nota === "Refazer")
      instrucao = "Nota da calibração: Refazer. O retângulo ficou muito torto. Toque em “Refazer” e marque de novo.";
    else instrucao = `Nota da calibração: ${nota ?? "—"}. Confira as linhas: a amarela é o limite de 4 m. Se estiver certo, toque em “Salvar”.`;
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl bg-background px-4 pb-10 pt-3 text-foreground">
      <div className="flex items-center justify-between gap-3">
        <Link to="/" className="inline-flex min-h-14 items-center text-lg font-bold text-primary underline">
          ← Início
        </Link>
        <p className="text-right text-sm font-semibold text-muted-foreground">
          {salvaEm
            ? `Calibração salva em ${new Date(salvaEm).toLocaleDateString("pt-BR")}`
            : "Ainda sem calibração"}
        </p>
      </div>
      <h1 className="text-2xl font-extrabold text-primary">Calibração</h1>

      <p
        role="status"
        className={`mt-2 rounded-xl p-3 text-lg font-bold ${
          motivo || nota === "Refazer" ? "bg-red-600 text-white" : "bg-foreground text-background"
        }`}
      >
        {instrucao}
      </p>

      <DesenhoDoRetangulo marcados={pontos.length} ativo={quadro != null && pontos.length < 4} />

      <div
        className="relative mx-auto mt-3 overflow-hidden rounded-xl bg-black"
        style={{ aspectRatio: proporcao, width: `min(100%, calc(70vh * ${proporcao}))` }}
      >
        {quadro ? (
          <>
            <img src={quadro.url} alt="Quadro congelado da câmera" className="absolute inset-0 h-full w-full" />
            <canvas
              ref={telaRef}
              onPointerDown={aoTocar}
              className="absolute inset-0 h-full w-full touch-none"
            />
          </>
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (v.videoWidth && v.videoHeight) {
                const d = dimensoesCorrigidas(v.videoWidth, v.videoHeight);
                setProporcaoVideo(d.largura / d.altura);
              }
              setCameraPronta(true);
            }}
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        {!quadro && cameraErro && (
          <p role="alert" className="absolute inset-x-2 top-2 rounded-lg bg-red-600 p-2 text-center text-lg font-bold text-white">
            {cameraErro}
          </p>
        )}
      </div>

      {!quadro ? (
        <button
          type="button"
          onClick={congelar}
          disabled={!cameraPronta}
          className="mt-3 h-20 w-full rounded-2xl bg-primary text-2xl font-extrabold text-primary-foreground disabled:opacity-50"
        >
          Congelar quadro
        </button>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={refazer} disabled={pontos.length === 0} className={BOTAO}>
              Refazer
            </button>
            <button
              type="button"
              onClick={() => void salvar()}
              disabled={!calibracao}
              className="min-h-14 rounded-xl bg-primary px-3 text-xl font-extrabold text-primary-foreground disabled:opacity-40"
            >
              Salvar
            </button>
            <button
              type="button"
              onClick={() => {
                setRegua([]);
                setMarcandoRegua(true);
              }}
              disabled={pontos.length < 4 || marcandoRegua}
              className={BOTAO}
            >
              {regua.length === 2 ? "Remarcar lâmina" : "Marcar lâmina (opcional)"}
            </button>
            <button type="button" onClick={() => setQuadro(null)} className={BOTAO}>
              Trocar quadro
            </button>
          </div>
          {regua.length === 2 && (
            <p className="mt-2 text-base font-semibold text-green-700">✓ Base e topo da lâmina marcados.</p>
          )}
        </>
      )}

      <section className="mt-5">
        <h2 className="text-lg font-extrabold">Ordem dos 4 cantos no chão</h2>
        <ol className="mt-1 grid gap-1 text-base">
          {ORDEM_DOS_PONTOS.map((texto, i) => (
            <li
              key={texto}
              className={`rounded-lg px-3 py-1 ${
                quadro && pontos.length === i ? "bg-primary font-bold text-primary-foreground" : ""
              }`}
            >
              Canto {i + 1}: {texto} {i < pontos.length ? "✓" : ""}
            </li>
          ))}
        </ol>
        <p className="mt-2 text-base text-muted-foreground">
          Os cantos 1 e 2 ficam na linha onde começa o verde, nas duas pontas de um módulo da defensa (4 m).
          Os cantos 3 e 4 ficam 4 m para dentro do verde. Na foto, 1 e 2 aparecem mais embaixo que 3 e 4.
        </p>
      </section>

      <section className="mt-5 grid grid-cols-2 gap-3">
        <label>
          <span className="mb-1 block text-base font-bold">Ao longo da via (m)</span>
          <input className={CAMPO} value={comprimento} onChange={(e) => setComprimento(e.target.value)} inputMode="decimal" />
        </label>
        <label>
          <span className="mb-1 block text-base font-bold">Para fora da via (m)</span>
          <input className={CAMPO} value={largura} onChange={(e) => setLargura(e.target.value)} inputMode="decimal" />
        </label>
      </section>
    </main>
  );
}

const CANTOS = [
  { x: 110, y: 112 },
  { x: 210, y: 112 },
  { x: 210, y: 22 },
  { x: 110, y: 22 },
] as const;

function DesenhoDoRetangulo({ marcados, ativo }: { marcados: number; ativo: boolean }) {
  return (
    <svg
      viewBox="0 0 320 160"
      role="img"
      aria-label="Desenho visto de cima: cantos 1 e 2 na linha onde começa o verde, cantos 3 e 4 a 4 metros para dentro do verde."
      className="mx-auto mt-3 block w-full max-w-md rounded-xl border-2 border-foreground/40"
    >
      <rect x="0" y="0" width="320" height="112" fill="#86c98a" />
      <rect x="0" y="112" width="320" height="48" fill="#9ca3af" />
      <text x="8" y="18" fontSize="13" fontWeight="700" fill="#14532d">vegetação</text>
      <text x="8" y="152" fontSize="13" fontWeight="700" fill="#111827">pavimento</text>
      <text x="312" y="152" fontSize="13" fontWeight="700" fill="#111827" textAnchor="end">sentido do carro →</text>
      <polygon
        points={CANTOS.map((c) => `${c.x},${c.y}`).join(" ")}
        fill="rgba(15,118,110,0.18)"
        stroke="#0f766e"
        strokeWidth="3"
      />
      <line x1="110" y1="112" x2="210" y2="112" stroke="#111827" strokeWidth="6" />
      <text x="160" y="132" fontSize="13" fontWeight="700" fill="#111827" textAnchor="middle">1 módulo da defensa = 4 m</text>
      <text x="230" y="72" fontSize="13" fontWeight="700" fill="#14532d">4 m</text>
      {CANTOS.map((c, i) => {
        const daVez = ativo && marcados === i;
        const feito = i < marcados;
        return (
          <g key={i} className={daVez ? "motion-safe:animate-pulse" : undefined}>
            <circle
              cx={c.x}
              cy={c.y}
              r={daVez ? 17 : 13}
              fill={daVez ? "#facc15" : feito ? "#0f766e" : "#ffffff"}
              stroke="#111827"
              strokeWidth="3"
            />
            <text
              x={c.x}
              y={c.y + 5}
              fontSize="15"
              fontWeight="800"
              textAnchor="middle"
              fill={feito && !daVez ? "#ffffff" : "#111827"}
            >
              {i + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
