import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Link, Outlet, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useEffect } from "react";

import { iniciarSincronizacao } from "@/modulos/fila";
import { registrarPwa } from "@/modulos/pwa";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: Raiz,
  notFoundComponent: NaoEncontrada,
  errorComponent: Erro,
});

function Raiz() {
  const { queryClient } = Route.useRouteContext();
  useEffect(() => iniciarSincronizacao(), []);
  useEffect(() => {
    void registrarPwa();
  }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
    </QueryClientProvider>
  );
}

function NaoEncontrada() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-bold">Tela não encontrada</h1>
        <Link to="/" className="mt-6 inline-flex rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground">
          Voltar ao Início
        </Link>
      </div>
    </main>
  );
}

function Erro({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  console.error(error);
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">A tela não abriu</h1>
        <p className="mt-2 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Erro inesperado."}</p>
        <button
          type="button"
          onClick={() => {
            void router.invalidate();
            reset();
          }}
          className="mt-6 rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground"
        >
          Tentar de novo
        </button>
      </div>
    </main>
  );
}
