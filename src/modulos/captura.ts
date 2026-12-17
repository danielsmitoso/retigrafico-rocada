// Módulo de captura: câmera traseira, quadro em JPEG e bloqueio para a tela não apagar.

/** Lado maior da foto, em pixels (meta de ~150 KB por quadro). */
export const LADO_MAXIMO_PX = 1280;
export const QUALIDADE_JPEG = 0.7;

/** Abre a câmera traseira pedindo 1920x1080. */
export function abrirCamera(): Promise<MediaStream> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return Promise.reject(new Error("Câmera não disponível neste navegador."));
  }
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } },
  });
}

export function pararCamera(stream: MediaStream | null) {
  stream?.getTracks().forEach((t) => t.stop());
}

/** true se a câmera entregou menos que 1280x720 (em qualquer orientação). */
export function cameraAbaixoDoMinimo(largura: number, altura: number): boolean {
  return Math.max(largura, altura) < 1280 || Math.min(largura, altura) < 720;
}

/** Tamanho final do quadro: lado maior de no máximo 1280 px, mantendo a proporção. */
export function tamanhoDoQuadro(largura: number, altura: number) {
  const maior = Math.max(largura, altura);
  const escala = maior > LADO_MAXIMO_PX ? LADO_MAXIMO_PX / maior : 1;
  return { largura: Math.round(largura * escala), altura: Math.round(altura * escala) };
}

/** Ângulo da tela (0, 90, 180, 270), segundo o navegador. */
export function anguloDaTela(): number {
  if (typeof window === "undefined") return 0;
  const so = typeof screen !== "undefined" ? screen.orientation : undefined;
  if (so && typeof so.angle === "number") return ((so.angle % 360) + 360) % 360;
  const legado = (window as unknown as { orientation?: number }).orientation;
  if (typeof legado === "number") return ((legado % 360) + 360) % 360;
  return window.innerWidth > window.innerHeight ? 90 : 0;
}

/**
 * Correção do bug do iPhone: com o celular deitado, o Safari continua entregando o
 * vídeo em pé (ex.: 720x1280). Devolve quantos graus girar o quadro (0, 90 ou -90)
 * para a foto sair deitada, com o céu para cima.
 */
export function rotacaoNecessaria(
  videoLargura: number,
  videoAltura: number,
  angulo = anguloDaTela(),
): 0 | 90 | -90 {
  const videoEmPe = videoAltura > videoLargura;
  const telaDeitada = angulo === 90 || angulo === 270;
  if (!videoEmPe || !telaDeitada) return 0;
  // Celular girado para a esquerda (90): o "alto" do mundo fica à direita do quadro.
  return angulo === 90 ? -90 : 90;
}

/** Dimensões do quadro depois da rotação (deitado quando precisa girar). */
export function dimensoesCorrigidas(videoLargura: number, videoAltura: number) {
  const rot = rotacaoNecessaria(videoLargura, videoAltura);
  const base = tamanhoDoQuadro(videoLargura, videoAltura);
  return rot === 0
    ? { ...base, rotacao: rot }
    : { largura: base.altura, altura: base.largura, rotacao: rot };
}

let telaReutilizada: HTMLCanvasElement | null = null;

/** Desenha o quadro atual do vídeo já corrigido (girado se preciso) num canvas. */
export function desenharQuadroCorrigido(video: HTMLVideoElement, tela: HTMLCanvasElement) {
  const base = tamanhoDoQuadro(video.videoWidth, video.videoHeight);
  const { largura, altura, rotacao } = dimensoesCorrigidas(video.videoWidth, video.videoHeight);
  tela.width = largura;
  tela.height = altura;
  const ctx = tela.getContext("2d");
  if (!ctx) return null;
  ctx.save();
  if (rotacao !== 0) {
    ctx.translate(largura / 2, altura / 2);
    ctx.rotate((rotacao * Math.PI) / 180);
    ctx.drawImage(video, -base.largura / 2, -base.altura / 2, base.largura, base.altura);
  } else {
    ctx.drawImage(video, 0, 0, largura, altura);
  }
  ctx.restore();
  return { largura, altura, rotacao };
}

/** Copia o quadro atual do vídeo para um canvas e devolve um JPEG (qualidade 0,7). */
export function capturarQuadro(
  video: HTMLVideoElement,
): Promise<{ blob: Blob; largura: number; altura: number }> {
  if (video.videoWidth === 0 || video.videoHeight === 0) {
    return Promise.reject(new Error("Câmera ainda não pronta."));
  }
  const tela = (telaReutilizada ??= document.createElement("canvas"));
  const dims = desenharQuadroCorrigido(video, tela);
  if (!dims) return Promise.reject(new Error("Não foi possível preparar a imagem."));
  return new Promise((resolve, reject) => {
    tela.toBlob(
      (blob) =>
        blob
          ? resolve({ blob, largura: dims.largura, altura: dims.altura })
          : reject(new Error("Falha ao gerar o JPEG.")),
      "image/jpeg",
      QUALIDADE_JPEG,
    );
  });
}

type Sentinela = { release: () => Promise<void> };
type NavegadorComWakeLock = Navigator & {
  wakeLock?: { request: (tipo: "screen") => Promise<Sentinela> };
};

/** Mantém a tela acesa e reativa quando o app volta a ficar visível. */
export function criarWakeLock() {
  let sentinela: Sentinela | null = null;
  let ligado = false;

  async function pedir() {
    const nav = navigator as NavegadorComWakeLock;
    if (!nav.wakeLock || document.visibilityState !== "visible") return false;
    try {
      sentinela = await nav.wakeLock.request("screen");
      return true;
    } catch {
      return false;
    }
  }
  function aoMudarVisibilidade() {
    if (ligado && document.visibilityState === "visible") void pedir();
  }
  return {
    async ativar() {
      ligado = true;
      document.addEventListener("visibilitychange", aoMudarVisibilidade);
      return pedir();
    },
    liberar() {
      ligado = false;
      document.removeEventListener("visibilitychange", aoMudarVisibilidade);
      void sentinela?.release().catch(() => {});
      sentinela = null;
    },
  };
}

/** Gera um id único no próprio celular (funciona sem internet). */
export function gerarUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
