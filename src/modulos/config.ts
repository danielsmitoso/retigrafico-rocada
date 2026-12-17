// Dados salvos no próprio aparelho: formulário de início, calibração do suporte e sessão ativa.
import type { Calibracao, ConfigColeta } from "./tipos";

const CHAVE_CONFIG = "retigrafico.config";
const CHAVE_CALIBRACAO = "retigrafico.calibracao";
const CHAVE_SESSAO_ATIVA = "retigrafico.sessaoAtiva";

export const CONFIG_PADRAO: ConfigColeta = {
  operador: "",
  equipe: "",
  rodovia: "",
  sentido: "",
  lado: "direito",
  km_inicial: "",
  km_crescente: true,
  modo: "automatico",
  intervalo_m: 20,
};

export const INTERVALOS_M = [20, 50, 100] as const;

function ler<T>(chave: string): T | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const texto = localStorage.getItem(chave);
    return texto ? (JSON.parse(texto) as T) : null;
  } catch {
    return null;
  }
}

function gravar(chave: string, valor: unknown) {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
  } catch {
    // armazenamento cheio ou bloqueado: segue sem salvar
  }
}

export function carregarConfig(): ConfigColeta {
  const c = { ...CONFIG_PADRAO, ...(ler<Partial<ConfigColeta>>(CHAVE_CONFIG) ?? {}) };
  if (c.modo !== "automatico" && c.modo !== "treino") c.modo = CONFIG_PADRAO.modo;
  if (!INTERVALOS_M.some((m) => m === c.intervalo_m)) c.intervalo_m = CONFIG_PADRAO.intervalo_m;
  return c;
}
export function salvarConfig(config: ConfigColeta) {
  gravar(CHAVE_CONFIG, config);
}

export function carregarCalibracao(): Calibracao | null {
  const c = ler<Calibracao>(CHAVE_CALIBRACAO);
  return c && Array.isArray(c.H) && c.H.length === 9 ? c : null;
}
export function salvarCalibracao(calibracao: Calibracao) {
  gravar(CHAVE_CALIBRACAO, calibracao);
}
export function apagarCalibracao() {
  try {
    localStorage.removeItem(CHAVE_CALIBRACAO);
  } catch {
    // sem ação
  }
}

export function lerSessaoAtiva(): string | null {
  return ler<string>(CHAVE_SESSAO_ATIVA);
}
export function definirSessaoAtiva(id: string | null) {
  if (id) gravar(CHAVE_SESSAO_ATIVA, id);
  else {
    try {
      localStorage.removeItem(CHAVE_SESSAO_ATIVA);
    } catch {
      // sem ação
    }
  }
}

/** Aceita "12,5" ou "12.5". Devolve null se não for número. */
export function lerNumero(texto: string): number | null {
  const n = Number(texto.trim().replace(",", "."));
  return texto.trim() !== "" && Number.isFinite(n) ? n : null;
}
