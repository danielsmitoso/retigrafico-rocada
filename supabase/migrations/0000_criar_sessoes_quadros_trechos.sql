-- Cópia das migrações do Lovable Cloud (referência para recriar o banco).
CREATE TABLE public.sessoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  criado_em timestamptz NOT NULL DEFAULT now(),
  operador text NOT NULL DEFAULT '',
  equipe text NOT NULL DEFAULT '',
  rodovia text NOT NULL DEFAULT '',
  sentido text NOT NULL DEFAULT '',
  lado text NOT NULL DEFAULT 'direito' CHECK (lado IN ('direito','esquerdo','canteiro')),
  km_inicial numeric NOT NULL DEFAULT 0,
  km_crescente boolean NOT NULL DEFAULT true,
  dispositivo text,
  resolucao text,
  calibracao jsonb,
  encerrada_em timestamptz,
  distancia_m numeric NOT NULL DEFAULT 0,
  total_quadros integer NOT NULL DEFAULT 0
);

CREATE TABLE public.quadros (
  id uuid PRIMARY KEY,
  sessao_id uuid NOT NULL REFERENCES public.sessoes(id) ON DELETE CASCADE,
  capturado_em timestamptz NOT NULL,
  lat double precision,
  lon double precision,
  precisao_m numeric,
  velocidade_kmh numeric,
  rumo numeric,
  distancia_m numeric NOT NULL DEFAULT 0,
  km_estimado numeric,
  nivel_operador integer CHECK (nivel_operador IS NULL OR nivel_operador IN (1,2,3)),
  moitas boolean NOT NULL DEFAULT false,
  storage_path text NOT NULL,
  largura integer,
  altura integer
);
CREATE INDEX quadros_sessao_distancia_idx ON public.quadros (sessao_id, distancia_m);

CREATE TABLE public.trechos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sessao_id uuid NOT NULL REFERENCES public.sessoes(id) ON DELETE CASCADE,
  indice integer NOT NULL,
  km_ini numeric,
  km_fim numeric,
  nivel_operador integer CHECK (nivel_operador IS NULL OR nivel_operador IN (1,2,3)),
  moitas boolean NOT NULL DEFAULT false,
  nivel_final integer CHECK (nivel_final IS NULL OR nivel_final IN (1,2,3)),
  lat_ini double precision,
  lon_ini double precision,
  lat_fim double precision,
  lon_fim double precision,
  UNIQUE (sessao_id, indice)
);

GRANT SELECT, INSERT, UPDATE ON public.sessoes TO anon, authenticated;
GRANT SELECT, INSERT ON public.quadros TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.trechos TO anon, authenticated;
GRANT ALL ON public.sessoes, public.quadros, public.trechos TO service_role;

ALTER TABLE public.sessoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quadros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trechos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Leitura publica de sessoes" ON public.sessoes FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Inclusao publica de sessoes" ON public.sessoes FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Atualizacao publica de sessoes" ON public.sessoes FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Leitura publica de quadros" ON public.quadros FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Inclusao publica de quadros" ON public.quadros FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Leitura publica de trechos" ON public.trechos FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Inclusao publica de trechos" ON public.trechos FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Atualizacao publica de trechos" ON public.trechos FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
