// Módulo da fila offline: tudo que é capturado vai primeiro para o IndexedDB do aparelho
// e só sai de lá depois que o servidor confirmou o recebimento.
import { openDB, type DBSchema, type IDBPDatabase } from "idb";

import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

import { calcularTrechos } from "./classificacao";
import type { QuadroLocal, SessaoLocal } from "./tipos";

interface Esquema extends DBSchema {
  sessoes: { key: string; value: SessaoLocal };
  quadros: {
    key: string;
    value: QuadroLocal;
    indexes: { sessao_id: string; enviado: number };
  };
  /** Bytes do JPEG, guardados separados dos metadados (chave = id do quadro). */
  blobs: { key: string; value: ArrayBuffer };
}

export const BALDE = "quadros";
const ESPERA_BASE_MS = 5_000;
const ESPERA_MAXIMA_MS = 5 * 60_000;
const ESPERA_OCIOSA_MS = 30_000;

let bancoPromise: Promise<IDBPDatabase<Esquema>> | null = null;

export function abrirBanco(): Promise<IDBPDatabase<Esquema>> {
  bancoPromise ??= openDB<Esquema>("retigrafico", 1, {
    upgrade(db) {
      db.createObjectStore("sessoes", { keyPath: "id" });
      const quadros = db.createObjectStore("quadros", { keyPath: "id" });
      quadros.createIndex("sessao_id", "sessao_id");
      quadros.createIndex("enviado", "enviado");
      db.createObjectStore("blobs");
    },
  });
  return bancoPromise;
}

// ---------- Sessões locais ----------

export async function salvarSessao(sessao: SessaoLocal) {
  const db = await abrirBanco();
  await db.put("sessoes", sessao);
}

export async function obterSessao(id: string) {
  const db = await abrirBanco();
  return db.get("sessoes", id);
}

export async function listarSessoes() {
  const db = await abrirBanco();
  return db.getAll("sessoes");
}

/** Lê, altera e grava a sessão numa única transação, para não perder atualização concorrente. */
export async function atualizarSessao(id: string, alterar: (s: SessaoLocal) => void) {
  const db = await abrirBanco();
  const tx = db.transaction("sessoes", "readwrite");
  const sessao = await tx.store.get(id);
  if (sessao) {
    alterar(sessao);
    await tx.store.put(sessao);
  }
  await tx.done;
  return sessao;
}

// ---------- Quadros ----------

/**
 * Grava o quadro (metadados + JPEG) e atualiza distância/contagem da sessão numa
 * única transação: ou tudo fica salvo, ou nada.
 */
export async function salvarQuadro(quadro: QuadroLocal, jpeg: Blob) {
  const dados = await jpeg.arrayBuffer();
  const db = await abrirBanco();
  const tx = db.transaction(["quadros", "blobs", "sessoes"], "readwrite");
  void tx.objectStore("quadros").put(quadro);
  void tx.objectStore("blobs").put(dados, quadro.id);
  const sessoes = tx.objectStore("sessoes");
  const sessao = await sessoes.get(quadro.sessao_id);
  if (sessao) {
    sessao.distancia_m = Math.max(sessao.distancia_m, quadro.distancia_m);
    sessao.total_quadros += 1;
    void sessoes.put(sessao);
  }
  await tx.done;
  estado.pendentes += 1;
  notificar();
}

export async function contarPendentes() {
  const db = await abrirBanco();
  return db.countFromIndex("quadros", "enviado", 0);
}

export async function listarPendentes() {
  const db = await abrirBanco();
  const lista = await db.getAllFromIndex("quadros", "enviado", 0);
  return lista.sort((a, b) => a.capturado_em.localeCompare(b.capturado_em));
}

export async function obterJpeg(id: string): Promise<Blob | null> {
  const db = await abrirBanco();
  const dados = await db.get("blobs", id);
  return dados ? new Blob([dados], { type: "image/jpeg" }) : null;
}

// ---------- Estado visível da fila ----------

export interface EstadoFila {
  pendentes: number;
  enviando: boolean;
  online: boolean;
  ultimoErro: string | null;
  ultimoEnvioEm: number | null;
  proximaTentativaEm: number | null;
}

const estado: EstadoFila = {
  pendentes: 0,
  enviando: false,
  online: true,
  ultimoErro: null,
  ultimoEnvioEm: null,
  proximaTentativaEm: null,
};
const ouvintes = new Set<(e: EstadoFila) => void>();

function notificar() {
  const copia = { ...estado };
  ouvintes.forEach((o) => o(copia));
}

export function assinarFila(ouvinte: (e: EstadoFila) => void): () => void {
  ouvintes.add(ouvinte);
  ouvinte({ ...estado });
  void atualizarPendentes();
  return () => {
    ouvintes.delete(ouvinte);
  };
}

async function atualizarPendentes() {
  try {
    estado.pendentes = await contarPendentes();
    estado.online = navigator.onLine;
    notificar();
  } catch {
    // IndexedDB indisponível: mantém o valor atual
  }
}

// ---------- Envio em segundo plano ----------

let iniciado = false;
let emAndamento = false;
let falhasSeguidas = 0;
let temporizador: ReturnType<typeof setTimeout> | null = null;

function agendar(ms: number) {
  if (temporizador) clearTimeout(temporizador);
  estado.proximaTentativaEm = Date.now() + ms;
  temporizador = setTimeout(() => void sincronizar(), ms);
}

/** Liga o envio automático. Chamado uma vez quando o app abre. */
export function iniciarSincronizacao() {
  if (iniciado || typeof window === "undefined") return;
  iniciado = true;
  window.addEventListener("online", () => {
    falhasSeguidas = 0;
    void sincronizar();
  });
  window.addEventListener("offline", () => {
    estado.online = false;
    notificar();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void sincronizar();
  });
  void sincronizar();
}

/** Pede um envio em breve (depois de cada captura). Respeita a espera quando está falhando. */
export function solicitarSincronizacao() {
  if (emAndamento || falhasSeguidas > 0) return;
  agendar(1_000);
}

/** Envia agora, ignorando a espera (botão "Enviar pendentes"). */
export function enviarAgora() {
  falhasSeguidas = 0;
  return sincronizar();
}

function mensagemDeErro(e: unknown): string {
  if (e && typeof e === "object" && "message" in e && typeof e.message === "string") {
    return e.message;
  }
  return "Falha de conexão";
}

function jaExiste(erro: { message?: string; code?: string; statusCode?: string } | null) {
  if (!erro) return false;
  return (
    erro.code === "23505" ||
    erro.statusCode === "409" ||
    /already exists|duplicate/i.test(erro.message ?? "")
  );
}

/** Cria a linha da sessão no servidor (se ainda não existir). */
async function enviarSessao(s: SessaoLocal) {
  const { error } = await supabase.from("sessoes").insert({
    id: s.id,
    criado_em: s.criado_em,
    operador: s.operador,
    equipe: s.equipe,
    rodovia: s.rodovia,
    sentido: s.sentido,
    lado: s.lado,
    km_inicial: s.km_inicial,
    km_crescente: s.km_crescente,
    dispositivo: s.dispositivo,
    resolucao: s.resolucao,
    calibracao: s.calibracao as unknown as Json,
    modo: s.modo ?? "treino",
  });
  if (error && !jaExiste(error)) throw error;
  await atualizarSessao(s.id, (local) => {
    local.sincronizada = true;
  });
}

/** Envia o JPEG e depois a linha do quadro. Só apaga do aparelho após os dois darem certo. */
async function enviarQuadro(q: QuadroLocal) {
  const db = await abrirBanco();
  const dados = await db.get("blobs", q.id);
  if (dados) {
    const { error } = await supabase.storage
      .from(BALDE)
      .upload(q.storage_path, new Blob([dados], { type: "image/jpeg" }), {
        contentType: "image/jpeg",
        upsert: false,
      });
    // "já existe" = envio anterior chegou mas a confirmação se perdeu: segue em frente.
    if (error && !jaExiste(error as { message?: string; statusCode?: string })) throw error;
  }
  const { error } = await supabase.from("quadros").insert({
    id: q.id,
    sessao_id: q.sessao_id,
    capturado_em: q.capturado_em,
    lat: q.lat,
    lon: q.lon,
    precisao_m: q.precisao_m,
    velocidade_kmh: q.velocidade_kmh,
    rumo: q.rumo,
    distancia_m: q.distancia_m,
    km_estimado: q.km_estimado,
    nivel_operador: q.nivel_operador,
    moitas: q.moitas,
    storage_path: q.storage_path,
    largura: q.largura,
    altura: q.altura,
  });
  if (error && !jaExiste(error)) throw error;

  const tx = db.transaction(["quadros", "blobs"], "readwrite");
  void tx.objectStore("blobs").delete(q.id);
  void tx.objectStore("quadros").put({ ...q, enviado: 1 });
  await tx.done;
}

/**
 * Fecha a sessão no servidor depois que todos os quadros dela subiram:
 * grava encerramento, distância, total de quadros e os trechos de 100 m (nivel_final).
 */
async function finalizarSessao(s: SessaoLocal) {
  const db = await abrirBanco();
  const quadros = await db.getAllFromIndex("quadros", "sessao_id", s.id);
  if (quadros.some((q) => q.enviado === 0)) return;

  const trechos = calcularTrechos(s, quadros);
  if (trechos.length > 0) {
    const { error } = await supabase.from("trechos").upsert(
      trechos.map((t) => ({
        sessao_id: s.id,
        indice: t.indice,
        km_ini: t.km_ini,
        km_fim: t.km_fim,
        nivel_operador: t.nivel_operador,
        moitas: t.moitas,
        nivel_final: t.nivel_final,
        lat_ini: t.lat_ini,
        lon_ini: t.lon_ini,
        lat_fim: t.lat_fim,
        lon_fim: t.lon_fim,
      })),
      { onConflict: "sessao_id,indice" },
    );
    if (error) throw error;
  }
  const { error } = await supabase
    .from("sessoes")
    .update({
      encerrada_em: s.encerrada_em,
      distancia_m: s.distancia_m,
      total_quadros: s.total_quadros,
      resolucao: s.resolucao,
    })
    .eq("id", s.id);
  if (error) throw error;

  // Servidor confirmou tudo: limpa os registros locais desta sessão.
  const tx = db.transaction(["quadros", "sessoes"], "readwrite");
  for (const q of quadros) void tx.objectStore("quadros").delete(q.id);
  void tx.objectStore("sessoes").delete(s.id);
  await tx.done;
}

/**
 * Um ciclo de envio: sessões novas → quadros pendentes → sessões encerradas.
 * Em caso de falha, espera cada vez mais antes de tentar de novo (5 s, 10 s, 20 s... até 5 min).
 */
export async function sincronizar(): Promise<void> {
  if (emAndamento || typeof window === "undefined") return;
  if (!navigator.onLine) {
    estado.online = false;
    await atualizarPendentes();
    agendar(ESPERA_OCIOSA_MS);
    return;
  }
  emAndamento = true;
  estado.enviando = true;
  estado.online = true;
  notificar();

  let falhou = false;
  try {
    for (const s of await listarSessoes()) {
      if (!s.sincronizada) await enviarSessao(s);
    }

    let falhasNoCiclo = 0;
    for (const q of await listarPendentes()) {
      try {
        await enviarQuadro(q);
        falhasNoCiclo = 0;
        estado.pendentes = Math.max(0, estado.pendentes - 1);
        estado.ultimoEnvioEm = Date.now();
        estado.ultimoErro = null;
        notificar();
      } catch (e) {
        falhou = true;
        falhasNoCiclo += 1;
        estado.ultimoErro = mensagemDeErro(e);
        const db = await abrirBanco();
        await db.put("quadros", { ...q, tentativas: q.tentativas + 1 });
        // Três falhas seguidas = provavelmente sem conexão; para e espera.
        if (falhasNoCiclo >= 3) break;
      }
    }

    if (!falhou) {
      for (const s of await listarSessoes()) {
        if (s.encerrada_em && s.sincronizada) await finalizarSessao(s);
      }
    }
  } catch (e) {
    falhou = true;
    estado.ultimoErro = mensagemDeErro(e);
  } finally {
    emAndamento = false;
    estado.enviando = false;
    falhasSeguidas = falhou ? falhasSeguidas + 1 : 0;
    await atualizarPendentes();
    const espera = falhou
      ? Math.min(ESPERA_BASE_MS * 2 ** (falhasSeguidas - 1), ESPERA_MAXIMA_MS)
      : estado.pendentes > 0
        ? 1_000
        : ESPERA_OCIOSA_MS;
    agendar(espera);
    notificar();
  }
}

// ---------- Armazenamento do aparelho ----------

/** Pede ao navegador para não apagar os dados do app sozinho. */
export async function pedirArmazenamentoPersistente(): Promise<boolean | null> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) return null;
  try {
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

export async function estimarArmazenamento(): Promise<{ usado: number; total: number } | null> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) return null;
  try {
    const e = await navigator.storage.estimate();
    return { usado: e.usage ?? 0, total: e.quota ?? 0 };
  } catch {
    return null;
  }
}
