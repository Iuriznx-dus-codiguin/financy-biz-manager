// Os diálogos da tela não têm gatilho do Radix: o foco volta à mão para quem abriu.
import { useRef } from 'react';

export function useFocoDeVolta() {
  const origem = useRef<HTMLElement | null>(null);
  const reserva = useRef<HTMLButtonElement | null>(null);
  return {
    /** Botão que recebe o foco quando quem abriu sumiu da tela (item excluído). */
    reserva,
    guardar: (elemento: HTMLElement) => { origem.current = elemento; },
    voltar: () => {
      setTimeout(() => (origem.current?.isConnected ? origem.current : reserva.current)?.focus(), 50);
    },
  };
}
