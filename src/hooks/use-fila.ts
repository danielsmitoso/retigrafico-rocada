import { useEffect, useState } from "react";

import { assinarFila, type EstadoFila } from "@/modulos/fila";

const INICIAL: EstadoFila = {
  pendentes: 0,
  enviando: false,
  online: true,
  ultimoErro: null,
  ultimoEnvioEm: null,
  proximaTentativaEm: null,
};

/** Estado da fila de envio, atualizado ao vivo. */
export function useFila(): EstadoFila {
  const [estado, setEstado] = useState<EstadoFila>(INICIAL);
  useEffect(() => assinarFila(setEstado), []);
  return estado;
}
