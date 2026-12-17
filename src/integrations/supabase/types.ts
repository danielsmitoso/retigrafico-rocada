// Tipos do banco (Supabase/Lovable Cloud): tabelas sessoes, quadros e trechos.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type QuadroRow = {
  altura: number | null;
  capturado_em: string;
  distancia_m: number;
  id: string;
  km_estimado: number | null;
  largura: number | null;
  lat: number | null;
  lon: number | null;
  moitas: boolean;
  nivel_operador: number | null;
  precisao_m: number | null;
  rumo: number | null;
  sessao_id: string;
  storage_path: string;
  velocidade_kmh: number | null;
};

type SessaoRow = {
  calibracao: Json | null;
  criado_em: string;
  dispositivo: string | null;
  distancia_m: number;
  encerrada_em: string | null;
  equipe: string;
  id: string;
  km_crescente: boolean;
  km_inicial: number;
  lado: string;
  modo: string;
  operador: string;
  resolucao: string | null;
  rodovia: string;
  sentido: string;
  total_quadros: number;
};

type TrechoRow = {
  id: string;
  indice: number;
  km_fim: number | null;
  km_ini: number | null;
  lat_fim: number | null;
  lat_ini: number | null;
  lon_fim: number | null;
  lon_ini: number | null;
  moitas: boolean;
  nivel_final: number | null;
  nivel_operador: number | null;
  sessao_id: string;
};

export type Database = {
  __InternalSupabase: { PostgrestVersion: "17.1" };
  public: {
    Tables: {
      quadros: {
        Row: QuadroRow;
        Insert: Partial<QuadroRow> & Pick<QuadroRow, "capturado_em" | "id" | "sessao_id" | "storage_path">;
        Update: Partial<QuadroRow>;
        Relationships: [
          {
            foreignKeyName: "quadros_sessao_id_fkey";
            columns: ["sessao_id"];
            isOneToOne: false;
            referencedRelation: "sessoes";
            referencedColumns: ["id"];
          },
        ];
      };
      sessoes: {
        Row: SessaoRow;
        Insert: Partial<SessaoRow>;
        Update: Partial<SessaoRow>;
        Relationships: [];
      };
      trechos: {
        Row: TrechoRow;
        Insert: Partial<TrechoRow> & Pick<TrechoRow, "indice" | "sessao_id">;
        Update: Partial<TrechoRow>;
        Relationships: [
          {
            foreignKeyName: "trechos_sessao_id_fkey";
            columns: ["sessao_id"];
            isOneToOne: false;
            referencedRelation: "sessoes";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

type TabelasPublicas = Database["public"]["Tables"];
export type Tables<T extends keyof TabelasPublicas> = TabelasPublicas[T]["Row"];
export type TablesInsert<T extends keyof TabelasPublicas> = TabelasPublicas[T]["Insert"];
export type TablesUpdate<T extends keyof TabelasPublicas> = TabelasPublicas[T]["Update"];
