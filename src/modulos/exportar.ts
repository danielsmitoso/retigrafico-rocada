// Backup manual: zip com os JPEGs ainda não enviados + metadados.json.
import { abrirBanco, listarPendentes, listarSessoes } from "./fila";

export async function gerarPacote(): Promise<{ blob: Blob; quadros: number }> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const db = await abrirBanco();
  const pendentes = await listarPendentes();
  const sessoes = await listarSessoes();
  let quadros = 0;
  for (const q of pendentes) {
    const dados = await db.get("blobs", q.id);
    if (!dados) continue;
    zip.file(q.storage_path, dados);
    quadros += 1;
  }
  zip.file(
    "metadados.json",
    JSON.stringify({ exportado_em: new Date().toISOString(), sessoes, quadros: pendentes }, null, 2),
  );
  const blob = await zip.generateAsync({ type: "blob", compression: "STORE" });
  return { blob, quadros };
}
