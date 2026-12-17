// Desenho da grade de calibração (linhas paralelas à via) sobre a foto ou o vídeo.
import { linhasDaGrade } from "./homografia";
import type { Ponto } from "./tipos";

/** Onde a imagem aparece dentro da tela, em pixels de CSS. */
export interface Area {
  x: number;
  y: number;
  largura: number;
  altura: number;
}

/** Calcula onde a mídia fica dentro da caixa ("cover" corta sobras, "contain" mostra tudo). */
export function encaixar(
  larguraCaixa: number,
  alturaCaixa: number,
  larguraMidia: number,
  alturaMidia: number,
  modo: "cover" | "contain",
): Area {
  if (!(larguraMidia > 0) || !(alturaMidia > 0)) {
    return { x: 0, y: 0, largura: larguraCaixa, altura: alturaCaixa };
  }
  const ex = larguraCaixa / larguraMidia;
  const ey = alturaCaixa / alturaMidia;
  const escala = modo === "cover" ? Math.max(ex, ey) : Math.min(ex, ey);
  const largura = larguraMidia * escala;
  const altura = alturaMidia * escala;
  return { x: (larguraCaixa - largura) / 2, y: (alturaCaixa - altura) / 2, largura, altura };
}

/** Ajusta o canvas ao tamanho em que ele aparece, limpa e devolve o contexto (em pixels de CSS). */
export function prepararTela(tela: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(tela.clientWidth * dpr);
  const h = Math.round(tela.clientHeight * dpr);
  if (tela.width !== w) tela.width = w;
  if (tela.height !== h) tela.height = h;
  const ctx = tela.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, tela.clientWidth, tela.clientHeight);
  return ctx;
}

function naTela(p: Ponto, area: Area): Ponto {
  return { x: area.x + p.x * area.largura, y: area.y + p.y * area.altura };
}

function rotulo(ctx: CanvasRenderingContext2D, texto: string, x: number, y: number, fundo: string) {
  ctx.font = "bold 18px sans-serif";
  const larg = ctx.measureText(texto).width + 12;
  ctx.fillStyle = fundo;
  ctx.fillRect(x - larg / 2, y - 13, larg, 26);
  ctx.fillStyle = "#000";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(texto, x, y);
}

/** Desenha as linhas de 1 em 1 m; a de 4 m (limite da faixa de roçada) sai em destaque. */
export function desenharGrade(
  ctx: CanvasRenderingContext2D,
  H: number[],
  comprimentoM: number,
  area: Area,
) {
  const larguraTela = ctx.canvas.clientWidth;
  const alturaTela = ctx.canvas.clientHeight;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const linha of linhasDaGrade(H, comprimentoM)) {
    const destaque = linha.metros === 4;
    const pts = linha.pontos.map((p) => naTela(p, area));
    const tracar = () => {
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
    };
    ctx.strokeStyle = "rgba(0,0,0,0.85)";
    ctx.lineWidth = destaque ? 10 : 5;
    tracar();
    ctx.strokeStyle = destaque ? "#facc15" : "#ffffff";
    ctx.lineWidth = destaque ? 6 : 2;
    tracar();
    if (destaque) {
      const visiveis = pts.filter(
        (p) => p.x > 30 && p.x < larguraTela - 30 && p.y > 20 && p.y < alturaTela - 20,
      );
      const alvo = visiveis.reduce<Ponto | null>((m, p) => (!m || p.y > m.y ? p : m), null);
      if (alvo) rotulo(ctx, "4 m", alvo.x, alvo.y, "#facc15");
    }
  }
}

/** Desenha os toques da calibração: retângulo numerado (1 a 4) e a referência da lâmina. */
export function desenharMarcas(
  ctx: CanvasRenderingContext2D,
  pontos: Ponto[],
  regua: Ponto[],
  area: Area,
) {
  const pts = pontos.map((p) => naTela(p, area));
  if (pts.length > 1) {
    ctx.strokeStyle = "#0f766e";
    ctx.lineWidth = 3;
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    if (pts.length === 4) ctx.closePath();
    ctx.stroke();
  }
  pts.forEach((p, i) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 14, 0, Math.PI * 2);
    ctx.fillStyle = "#0f766e";
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 16px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(i + 1), p.x, p.y);
  });
  const r = regua.map((p) => naTela(p, area));
  const [base, topo] = r;
  if (base && topo) {
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(topo.x, topo.y);
    ctx.stroke();
    ctx.strokeStyle = "#22d3ee";
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  r.forEach((p, i) => rotulo(ctx, i === 0 ? "base da lâmina" : "topo da lâmina", p.x, p.y, "#22d3ee"));
}
