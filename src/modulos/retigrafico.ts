// Retigráfico no formato oficial (unifilar a cada 500 m por linha do canteiro) — malha AutoBAn.
// Os níveis saem como 1/2/3 (Verde/Amarelo/Vermelho). Nenhuma medida em cm aparece.
import { classificarTrecho } from "./classificacao";
import type { Nivel } from "./tipos";

export type TipoLinha = "disp" | "canteiro_marginal" | "marginal" | "lateral" | "pista" | "central";

export interface LinhaMalha {
  item: string;
  descricao: string;
  tipo: TipoLinha;
  /** Sentido da linha (para lateral/pista/disp/marginal). Canteiro central não tem. */
  sentido: string | null;
}

export interface RodoviaMalha {
  codigo: string;
  /** Número principal, igual ao de `chaveRodovia` (ex.: "330"). */
  chave: string;
  titulo: string;
  km_ini: number;
  km_fim: number;
  linhas: LinhaMalha[];
}

function linhasPadrao(n: number, a: string, b: string): LinhaMalha[] {
  return [
    { item: `${n}.1`, descricao: `CANTEIRO DISP. ${a}`, tipo: "disp", sentido: a },
    { item: `${n}.2`, descricao: `CANTEIRO LATERAL ${a}`, tipo: "lateral", sentido: a },
    { item: `${n}.3`, descricao: `PISTA ${a}`, tipo: "pista", sentido: a },
    { item: `${n}.4`, descricao: "CANTEIRO CENTRAL", tipo: "central", sentido: null },
    { item: `${n}.5`, descricao: `PISTA ${b}`, tipo: "pista", sentido: b },
    { item: `${n}.6`, descricao: `CANTEIRO LATERAL ${b}`, tipo: "lateral", sentido: b },
    { item: `${n}.7`, descricao: `CANTEIRO DISP. ${b}`, tipo: "disp", sentido: b },
  ];
}

/** Malha da planilha "AB-RET-ROÇ-LIMP" (fev/2026). */
export const MALHA_AUTOBAN: RodoviaMalha[] = [
  {
    codigo: "SP-015",
    chave: "15",
    titulo: "SP-015 - MARGINAL TIETÊ- KM 001+170 AO KM 004+440",
    km_ini: 1.17,
    km_fim: 4.44,
    linhas: linhasPadrao(1, "OESTE", "LESTE"),
  },
  {
    codigo: "SPI-102/330",
    chave: "102",
    titulo: "SPI-102/330 - RODOVIA ADALBERTO PANZAN - KM 000+000 AO KM 007+540",
    km_ini: 0,
    km_fim: 7.54,
    linhas: linhasPadrao(2, "NORTE", "SUL"),
  },
  {
    codigo: "SP-300",
    chave: "300",
    titulo: "SP-300 - RODOVIA DOM GABRIEL PAULINO BUENO COUTO - KM 062+000 AO KM 064+000",
    km_ini: 62,
    km_fim: 64,
    linhas: linhasPadrao(3, "OESTE", "LESTE"),
  },
  {
    codigo: "SP-330",
    chave: "330",
    titulo: "SP-330 - RODOVIA ANHANGUERA - KM 011+360 AO KM 158+500",
    km_ini: 11.36,
    km_fim: 158.5,
    linhas: [
      { item: "4.1", descricao: "CANTEIRO DISP. NORTE", tipo: "disp", sentido: "NORTE" },
      { item: "4.2", descricao: "CANTEIRO MARGINAL NORTE", tipo: "canteiro_marginal", sentido: "NORTE" },
      { item: "4.3", descricao: "MARGINAL NORTE", tipo: "marginal", sentido: "NORTE" },
      { item: "4.4", descricao: "CANTEIRO LATERAL NORTE", tipo: "lateral", sentido: "NORTE" },
      { item: "4.5", descricao: "PISTA NORTE", tipo: "pista", sentido: "NORTE" },
      { item: "4.6", descricao: "CANTEIRO CENTRAL", tipo: "central", sentido: null },
      { item: "4.7", descricao: "PISTA SUL", tipo: "pista", sentido: "SUL" },
      { item: "4.8", descricao: "CANTEIRO LATERAL SUL", tipo: "lateral", sentido: "SUL" },
      { item: "4.9", descricao: "MARGINAL SUL", tipo: "marginal", sentido: "SUL" },
      { item: "4.10", descricao: "CANTEIRO MARGINAL SUL", tipo: "canteiro_marginal", sentido: "SUL" },
      { item: "4.11", descricao: "CANTEIRO DISP. SUL", tipo: "disp", sentido: "SUL" },
    ],
  },
  {
    codigo: "SP-348",
    chave: "348",
    titulo: "SP-348 - RODOVIA DOS BANDEIRANTES - KM 13+360 AO KM 173+030",
    km_ini: 13.36,
    km_fim: 173.03,
    linhas: linhasPadrao(5, "NORTE", "SUL"),
  },
];

/** Linhas que o app levanta hoje (as outras ficam em branco ou N/A). */
export function linhaColetavel(l: LinhaMalha) {
  return l.tipo === "lateral" || l.tipo === "central";
}
export function linhaNaoAplicavel(l: LinhaMalha) {
  return l.tipo === "pista" || l.tipo === "marginal";
}

/** Estações em metros: km inicial, múltiplos de 500 m e km final (igual à planilha). */
export function estacoes(r: Pick<RodoviaMalha, "km_ini" | "km_fim">): number[] {
  const ini = Math.round(r.km_ini * 1000);
  const fim = Math.round(r.km_fim * 1000);
  const lista = [ini];
  for (let m = Math.floor(ini / 500) * 500 + 500; m < fim; m += 500) lista.push(m);
  if (fim > ini) lista.push(fim);
  return lista;
}

/** Índice da estação que contém o km (bloco [estação, próxima estação)). -1 se fora da rodovia. */
export function indiceEstacao(lista: number[], km: number): number {
  const m = Math.round(km * 1000);
  if (m < lista[0]! || m > lista[lista.length - 1]!) return -1;
  for (let i = lista.length - 1; i >= 0; i--) if (m >= lista[i]!) return Math.min(i, lista.length - 1);
  return -1;
}

const SENTIDOS = ["NORTE", "SUL", "LESTE", "OESTE"] as const;

/** "Norte", "sentido norte (capital)", "N" → "NORTE". */
export function normalizarSentido(texto: string | null | undefined): string | null {
  const t = (texto ?? "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  for (const s of SENTIDOS) if (t.includes(s)) return s;
  const curto: Record<string, string> = { N: "NORTE", S: "SUL", L: "LESTE", O: "OESTE" };
  return curto[t.trim()] ?? null;
}

/** Em qual linha da planilha cai a coleta: lado direito = canteiro lateral do sentido; esquerdo/canteiro = central. */
export function linhaDaColeta(r: RodoviaMalha, lado: string, sentido: string | null): LinhaMalha | null {
  if (lado === "canteiro" || lado === "esquerdo") return r.linhas.find((l) => l.tipo === "central") ?? null;
  const s = normalizarSentido(sentido);
  return r.linhas.find((l) => l.tipo === "lateral" && l.sentido === s) ?? null;
}

export interface QuadroRetigrafico {
  id: string;
  sessao_id: string;
  km: number | null;
  nivel_operador: number | null;
  moitas: boolean;
}

export interface ColetaRetigrafico {
  sessao: { id: string; lado: string; sentido: string; rodovia: string };
  quadros: QuadroRetigrafico[];
}

export interface Celula {
  /** null = percorrido, mas sem leitura de nível ainda. */
  nivel: Nivel | null;
  moitas: boolean;
  fotos: number;
  sessoes: string[];
}

export interface MatrizRodovia {
  rodovia: RodoviaMalha;
  estacoes: number[];
  /** item da linha → (índice da estação → célula). Estação ausente = não percorrida. */
  celulas: Record<string, Record<number, Celula>>;
}

/** Monta a matriz da rodovia a partir das coletas (de uma ou várias sessões). */
export function montarMatriz(r: RodoviaMalha, coletas: ColetaRetigrafico[]): MatrizRodovia {
  const lista = estacoes(r);
  const grupos = new Map<string, QuadroRetigrafico[]>();
  for (const c of coletas) {
    const linha = linhaDaColeta(r, c.sessao.lado, c.sessao.sentido);
    if (!linha) continue;
    for (const q of c.quadros) {
      if (q.km == null) continue;
      const i = indiceEstacao(lista, q.km);
      if (i < 0) continue;
      const chave = `${linha.item}|${i}`;
      const g = grupos.get(chave);
      if (g) g.push(q);
      else grupos.set(chave, [q]);
    }
  }
  const celulas: MatrizRodovia["celulas"] = {};
  for (const [chave, qs] of grupos) {
    const [item, i] = chave.split("|") as [string, string];
    const res = classificarTrecho(qs);
    (celulas[item] ??= {})[Number(i)] = {
      nivel: res.nivel_final,
      moitas: res.moitas,
      fotos: qs.length,
      sessoes: [...new Set(qs.map((q) => q.sessao_id))],
    };
  }
  return { rodovia: r, estacoes: lista, celulas };
}

export interface Resumo {
  n1: number;
  n2: number;
  n3: number;
  semLeitura: number;
  /** Blocos percorridos ÷ blocos das linhas coletáveis. */
  cobertura: number;
}

function resumir(celulasPorLinha: Record<number, Celula>[], totalBlocos: number): Resumo {
  let n1 = 0,
    n2 = 0,
    n3 = 0,
    semLeitura = 0,
    percorridos = 0;
  for (const linha of celulasPorLinha) {
    for (const c of Object.values(linha)) {
      percorridos += 1;
      if (c.nivel === 1) n1 += 1;
      else if (c.nivel === 2) n2 += 1;
      else if (c.nivel === 3) n3 += 1;
      else semLeitura += 1;
    }
  }
  return { n1, n2, n3, semLeitura, cobertura: totalBlocos > 0 ? percorridos / totalBlocos : 0 };
}

/** Blocos de uma linha = colunas de estação da planilha. */
export function blocosPorLinha(m: MatrizRodovia) {
  return Math.max(1, m.estacoes.length);
}

export function resumoLinha(m: MatrizRodovia, item: string): Resumo {
  return resumir([m.celulas[item] ?? {}], blocosPorLinha(m));
}

export function resumoRodovia(m: MatrizRodovia): Resumo {
  const coletaveis = m.rodovia.linhas.filter(linhaColetavel);
  return resumir(
    coletaveis.map((l) => m.celulas[l.item] ?? {}),
    coletaveis.length * blocosPorLinha(m),
  );
}

/** Frações por nível sobre os blocos classificados (como as colunas NÍVEL 1/2/3 da planilha). */
export function fracoes(r: Resumo): [number, number, number] | null {
  const t = r.n1 + r.n2 + r.n3;
  return t > 0 ? [r.n1 / t, r.n2 / t, r.n3 / t] : null;
}

// ---------------- Exportação Excel ----------------

const COR_CELULA: Record<Nivel, string> = { 1: "FF16A34A", 2: "FFFACC15", 3: "FFDC2626" };

/** Gera o .xlsx no formato da planilha AutoBAn: abas ROÇADA (unifilar), RESUMO e DADOS. */
export async function gerarXlsxAutoban(
  matrizes: MatrizRodovia[],
  periodo: { inicio: string; fim: string },
): Promise<Blob> {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = "Retigráfico Roçada";
  const fino = { style: "thin" as const, color: { argb: "FF9CA3AF" } };
  const borda = { top: fino, left: fino, bottom: fino, right: fino };

  // ---- ROÇADA ----
  const ws = wb.addWorksheet("ROÇADA", { views: [{ state: "frozen", xSplit: 5 }] });
  ws.getColumn(1).width = 7;
  ws.getColumn(2).width = 30;
  for (const c of [3, 4, 5]) ws.getColumn(c).width = 9;
  ws.getCell("C1").value = "FORMULÁRIO";
  ws.getCell("C2").value = "UNIFILAR - ROÇADA\nMOTIVA AUTOBAN";
  ws.getCell("C2").font = { bold: true, size: 14 };
  ws.getCell("C2").alignment = { wrapText: true };
  ws.getCell("A3").value = "LEGENDA:";
  ws.getCell("C3").value = 1;
  ws.getCell("D3").value = "Verde";
  ws.getCell("E3").value = 2;
  ws.getCell("F3").value = "Amarelo";
  ws.getCell("G3").value = 3;
  ws.getCell("H3").value = "Vermelho";
  ws.getCell("J3").value = "Em branco = não percorrido · ? = percorrido sem leitura";
  ws.getCell("A4").value = `Período: ${periodo.inicio} a ${periodo.fim}`;

  let linhaAtual = 6;
  matrizes.forEach((m, idx) => {
    const n = idx + 1;
    ws.getCell(linhaAtual, 1).value = "\\";
    ws.getCell(linhaAtual, 2).value = m.rodovia.titulo;
    ws.getCell(linhaAtual, 2).font = { bold: true };
    linhaAtual += 1;
    const cab = ws.getRow(linhaAtual);
    cab.values = ["ITEM", "DESCRIÇÃO", "NÍVEL 1", "NÍVEL 2", "NÍVEL 3", ...m.estacoes];
    cab.font = { bold: true };
    cab.eachCell((c) => {
      c.border = borda;
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
    });
    linhaAtual += 1;

    for (const l of m.rodovia.linhas) {
      const row = ws.getRow(linhaAtual);
      row.getCell(1).value = l.item;
      row.getCell(2).value = l.descricao;
      if (linhaNaoAplicavel(l)) {
        for (const c of [3, 4, 5]) row.getCell(c).value = "N/A";
      } else if (linhaColetavel(l)) {
        const f = fracoes(resumoLinha(m, l.item));
        [3, 4, 5].forEach((c, k) => {
          const cel = row.getCell(c);
          cel.value = f ? f[k]! : null;
          cel.numFmt = "0%";
        });
        const linhaCel = m.celulas[l.item] ?? {};
        m.estacoes.forEach((_, i) => {
          const c = linhaCel[i];
          if (!c) return;
          const cel = row.getCell(6 + i);
          cel.value = c.nivel ?? "?";
          cel.alignment = { horizontal: "center" };
          if (c.nivel) {
            cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COR_CELULA[c.nivel] } };
            cel.font = { bold: true, color: { argb: c.nivel === 2 ? "FF000000" : "FFFFFFFF" } };
          }
        });
      }
      row.eachCell({ includeEmpty: false }, (c) => (c.border = borda));
      linhaAtual += 1;
    }
    const tot = ws.getRow(linhaAtual);
    tot.getCell(1).value = n;
    tot.getCell(2).value = `TOTAL - ${m.rodovia.codigo}`;
    const f = fracoes(resumoRodovia(m));
    [3, 4, 5].forEach((c, k) => {
      tot.getCell(c).value = f ? f[k]! : null;
      tot.getCell(c).numFmt = "0%";
    });
    tot.font = { bold: true };
    linhaAtual += 2;
  });
  for (let c = 6; c <= ws.columnCount; c++) ws.getColumn(c).width = 6.5;

  // ---- RESUMO ----
  const rs = wb.addWorksheet("RESUMO");
  rs.columns = [
    { header: "ITEM", width: 8 },
    { header: "DESCRIÇÃO", width: 32 },
    { header: "NÍVEL 1", width: 10 },
    { header: "%", width: 8 },
    { header: "NÍVEL 2", width: 10 },
    { header: "%", width: 8 },
    { header: "NÍVEL 3", width: 10 },
    { header: "%", width: 8 },
    { header: "SEM LEITURA", width: 12 },
    { header: "COBERTURA", width: 12 },
  ];
  rs.getRow(1).font = { bold: true };
  const somaGeral: Resumo = { n1: 0, n2: 0, n3: 0, semLeitura: 0, cobertura: 0 };
  const linhaResumo = (item: string | number, desc: string, r: Resumo) => {
    const f = fracoes(r);
    const row = rs.addRow([item, desc, r.n1, f?.[0] ?? null, r.n2, f?.[1] ?? null, r.n3, f?.[2] ?? null, r.semLeitura, r.cobertura]);
    [4, 6, 8, 10].forEach((c) => (row.getCell(c).numFmt = "0%"));
    return row;
  };
  matrizes.forEach((m, idx) => {
    const r = resumoRodovia(m);
    somaGeral.n1 += r.n1;
    somaGeral.n2 += r.n2;
    somaGeral.n3 += r.n3;
    somaGeral.semLeitura += r.semLeitura;
    linhaResumo(idx + 1, `TOTAL - ${m.rodovia.codigo}`, r).font = { bold: true };
    for (const l of m.rodovia.linhas.filter(linhaColetavel)) linhaResumo(l.item, l.descricao, resumoLinha(m, l.item));
  });
  const total = linhaResumo("", "AUTOBAN", somaGeral);
  total.getCell(10).value = null;
  total.font = { bold: true };

  // ---- DADOS (rastreabilidade de cada bloco) ----
  const ds = wb.addWorksheet("DADOS");
  ds.addRow(["Rodovia", "Linha", "Estação (m)", "Nível", "Moitas", "Fotos", "Sessões"]).font = { bold: true };
  for (const m of matrizes) {
    for (const l of m.rodovia.linhas) {
      const linhaCel = m.celulas[l.item];
      if (!linhaCel) continue;
      for (const [i, c] of Object.entries(linhaCel)) {
        ds.addRow([m.rodovia.codigo, l.descricao, m.estacoes[Number(i)], c.nivel ?? "?", c.moitas ? "Sim" : "Não", c.fotos, c.sessoes.join(", ")]);
      }
    }
  }

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
