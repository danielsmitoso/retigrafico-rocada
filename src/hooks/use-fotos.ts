// Links temporários (1 h) para as fotos da pasta privada "quadros".
import { useCallback, useRef, useState } from "react";

import { supabase } from "@/integrations/supabase/client";

const VALIDADE_S = 3600;

/** urls[id] = link da foto; "" quando a foto não está disponível. */
export function useFotos() {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const pedidos = useRef(new Set<string>());

  const pedir = useCallback(async (lista: { id: string; storage_path: string }[]) => {
    const faltam = lista.filter((q) => !pedidos.current.has(q.id));
    if (faltam.length === 0) return;
    for (const q of faltam) pedidos.current.add(q.id);
    const { data, error } = await supabase.storage.from("quadros").createSignedUrls(
      faltam.map((q) => q.storage_path),
      VALIDADE_S,
    );
    if (error || !data) {
      for (const q of faltam) pedidos.current.delete(q.id);
      return;
    }
    setUrls((antes) => {
      const novo = { ...antes };
      faltam.forEach((q, i) => {
        novo[q.id] = data[i]?.signedUrl ?? "";
      });
      return novo;
    });
  }, []);

  return { urls, pedir };
}
