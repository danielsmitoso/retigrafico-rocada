// Único ponto que registra o service worker (app abre sem internet).
// Nunca registra em desenvolvimento ou dentro de iframe.

export async function registrarPwa() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  let emIframe = false;
  try {
    emIframe = window.self !== window.top;
  } catch {
    emIframe = true;
  }
  const desligado = new URLSearchParams(window.location.search).get("sw") === "off";
  const caminho = `${import.meta.env.BASE_URL}sw.js`;

  if (!import.meta.env.PROD || emIframe || desligado) {
    const registros = await navigator.serviceWorker.getRegistrations().catch(() => []);
    await Promise.all(registros.map((r) => r.unregister())).catch(() => {});
    return;
  }
  try {
    await navigator.serviceWorker.register(caminho, { scope: import.meta.env.BASE_URL });
  } catch {
    // sem suporte ou falha de rede: o app continua funcionando online
  }
}
