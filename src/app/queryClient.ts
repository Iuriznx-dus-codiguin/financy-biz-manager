// Cliente único do React Query do app. Fica fora de AppProviders para os padrões poderem ser testados.
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      gcTime: 1000 * 60 * 10,
      retry: (failureCount, error) => {
        const status = (error as { status?: number } | null)?.status ?? 0;
        if (status >= 400 && status < 500 && status !== 429) {
          return false;
        }
        return failureCount < 2;
      },
      refetchOnWindowFocus: false,
    },
    mutations: {
      // Gravação não se repete sozinha: se o banco confirmou e a resposta se perdeu, repetir gravaria em dobro.
      retry: 0,
    },
  },
});
