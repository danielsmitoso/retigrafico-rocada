// Tipos compartilhados entre os módulos do app de campo e o painel.

export type Lado = "direito" | "esquerdo" | "canteiro";
/** 1 = Verde, 2 = Amarelo, 3 = Vermelho (régua visual interna; nunca exibida em cm). */
export type Nivel = 1 | 2 | 3;

/** Ponto em coordenadas normalizadas da imagem (0..1) ou em metros no chão, conforme o uso. */
export interface Ponto {
  x: number;
  y: number;
}

/** Automático: só Iniciar/Encerrar. Treino: o operador marca o nível na tela. */
export type Modo = "automatico" | "treino";
export type NotaCalibracao = "Boa" | "Regular" | "Refazer";

export interface ReguaVertical {
  base: Ponto;
  topo: Ponto;
  base_cm: number;
  topo_cm: number;
}

export interface Calibracao {
  /** 4 toques na imagem (0..1): perto/via, longe/via, longe/fora, perto/fora. */
  pontos: Ponto[];
  comprimento_m: number;
  largura_m: number;
  /** Homografia chão (metros) → imagem (0..1), 9 números, linha a linha. */
  H: number[];
  regua: ReguaVertical | null;
  /** Tamanho em pixels do quadro usado na calibração (toque em pixels = toque × tamanho). */
  quadro_px?: { largura: number; altura: number };
  /** Nota dada ao salvar, pela regularidade do retângulo marcado. */
  nota?: NotaCalibracao;
  criada_em: string;
}

export interface ConfigColeta {
  operador: string;
  equipe: string;
  rodovia: string;
  sentido: string;
  lado: Lado;
  km_inicial: string;
  km_crescente: boolean;
  modo: Modo;
  /** Distância entre um quadro e o próximo, em metros (20, 50 ou 100). */
  intervalo_m: number;
}

export interface SessaoLocal {
  id: string;
  criado_em: string;
  operador: string;
  equipe: string;
  rodovia: string;
  sentido: string;
  lado: Lado;
  km_inicial: number;
  km_crescente: boolean;
  dispositivo: string;
  resolucao: string | null;
  calibracao: Calibracao | null;
  /** Sessões antigas, sem este campo, foram coletadas com os botões (treino). */
  modo?: Modo;
  intervalo_m?: number;
  encerrada_em: string | null;
  distancia_m: number;
  total_quadros: number;
  /** true quando a linha da sessão já existe no servidor. */
  sincronizada: boolean;
}

export interface QuadroLocal {
  id: string;
  sessao_id: string;
  capturado_em: string;
  lat: number;
  lon: number;
  precisao_m: number;
  velocidade_kmh: number | null;
  rumo: number | null;
  distancia_m: number;
  km_estimado: number;
  nivel_operador: Nivel | null;
  moitas: boolean;
  storage_path: string;
  largura: number;
  altura: number;
  /** 0 = pendente de envio, 1 = enviado (foto já removida do aparelho). */
  enviado: 0 | 1;
  tentativas: number;
}
