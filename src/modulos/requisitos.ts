// Checagens do aparelho antes de ir a campo: HTTPS, câmera, GPS, tela acesa e armazenamento.
import { abrirCamera, cameraAbaixoDoMinimo, pararCamera } from "./captura";
import { pedirArmazenamentoPersistente } from "./fila";
import { PRECISAO_MAXIMA_M } from "./gps";

export interface Checagem {
  ok: boolean;
  detalhe: string;
}

export function checarHttps(): Checagem {
  return window.isSecureContext
    ? { ok: true, detalhe: "Conexão segura." }
    : { ok: false, detalhe: "Abra o app pelo endereço que começa com https://." };
}

function medirVideo(stream: MediaStream): Promise<{ largura: number; altura: number }> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    const fim = () => resolve({ largura: video.videoWidth, altura: video.videoHeight });
    video.onloadedmetadata = fim;
    setTimeout(fim, 3000);
    video.srcObject = stream;
  });
}

/** Abre a câmera traseira por um instante e confere a resolução entregue. */
export async function checarCamera(): Promise<{ camera: Checagem; resolucao: Checagem }> {
  let stream: MediaStream | null = null;
  try {
    stream = await abrirCamera();
    const config = stream.getVideoTracks()[0]?.getSettings();
    let largura = config?.width ?? 0;
    let altura = config?.height ?? 0;
    if (!largura || !altura) ({ largura, altura } = await medirVideo(stream));
    const camera = { ok: true, detalhe: "Câmera liberada." };
    if (!largura || !altura) {
      return { camera, resolucao: { ok: false, detalhe: "Não foi possível ler a resolução." } };
    }
    const baixa = cameraAbaixoDoMinimo(largura, altura);
    return {
      camera,
      resolucao: {
        ok: !baixa,
        detalhe: baixa
          ? `${largura}x${altura} — abaixo do mínimo (1280x720).`
          : `${largura}x${altura} (mínimo 1280x720).`,
      },
    };
  } catch (e) {
    const nome = (e as DOMException | null)?.name;
    const detalhe =
      nome === "NotAllowedError"
        ? "Câmera bloqueada. Libere a câmera para este app nas configurações."
        : "Não foi possível abrir a câmera.";
    return {
      camera: { ok: false, detalhe },
      resolucao: { ok: false, detalhe: "Sem câmera para medir." },
    };
  } finally {
    pararCamera(stream);
  }
}

/** Pede uma posição ao GPS e confere se a precisão serve para a captura. */
export function checarGps(): Promise<Checagem> {
  if (!("geolocation" in navigator)) {
    return Promise.resolve({ ok: false, detalhe: "Este aparelho não informa a localização." });
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const precisao = Math.round(pos.coords.accuracy);
        resolve(
          precisao <= PRECISAO_MAXIMA_M
            ? { ok: true, detalhe: `Sinal bom (± ${precisao} m).` }
            : { ok: false, detalhe: `Sinal fraco (± ${precisao} m). Vá para céu aberto e teste de novo.` },
        );
      },
      (erro) =>
        resolve({
          ok: false,
          detalhe:
            erro.code === erro.PERMISSION_DENIED
              ? "Localização bloqueada. Libere a localização para este app nas configurações."
              : "Sem sinal de GPS agora. Vá para céu aberto e teste de novo.",
        }),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  });
}

type NavegadorComWakeLock = Navigator & {
  wakeLock?: { request: (tipo: "screen") => Promise<{ release: () => Promise<void> }> };
};

/** Confere se o navegador consegue manter a tela acesa. */
export async function checarWakeLock(): Promise<Checagem> {
  const nav = navigator as NavegadorComWakeLock;
  if (!nav.wakeLock) {
    return { ok: false, detalhe: "Este navegador não mantém a tela acesa. Desligue o bloqueio automático do celular." };
  }
  try {
    const sentinela = await nav.wakeLock.request("screen");
    await sentinela.release().catch(() => {});
    return { ok: true, detalhe: "A tela fica acesa durante a coleta." };
  } catch {
    return { ok: false, detalhe: "Não foi possível manter a tela acesa. Tire o modo de economia de bateria." };
  }
}

/** Confere se o navegador promete não apagar as fotos guardadas no aparelho. */
export async function checarArmazenamento(): Promise<Checagem> {
  const persistente = await pedirArmazenamentoPersistente();
  if (persistente) return { ok: true, detalhe: "As fotos pendentes ficam protegidas no aparelho." };
  return {
    ok: false,
    detalhe:
      persistente === null
        ? "Este navegador não garante o armazenamento."
        : "Não garantido. Instale o app na tela inicial e teste de novo.",
  };
}
