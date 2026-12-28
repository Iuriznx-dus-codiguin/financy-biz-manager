// Barra de navegação do celular (abaixo de md): 2 itens, "+ Lançar" no meio, mais 1 item e "Mais" (menu completo).
// Os itens vêm de BARRA_INFERIOR; "Mais" abre o mesmo menu lateral do cabeçalho.
import type { RefObject } from 'react';
import { useLocation } from 'react-router-dom';
import { Menu, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getRouteForSection, getSectionForRoute, isSectionAllowedWhenBlocked, itensDaBarra, rotuloDoMenu, type Modo } from '@/app/rotas';
import { ICONES_DO_MENU } from './iconesDoMenu';

interface BarraInferiorProps {
  modo: Modo | null | undefined;
  disabled?: boolean;
  setActiveSection: (section: string) => void;
  aoLancar: () => void;
  aoAbrirMenu: () => void;
  /** Para devolver o foco ao botão certo quando a folha de lançamento ou o menu fecham. */
  refLancar?: RefObject<HTMLButtonElement>;
  refMais?: RefObject<HTMLButtonElement>;
}

// Rótulos que não cabem em 1/5 da largura do celular.
const ROTULO_CURTO: Record<string, string> = { contas: 'Contas', 'fluxo-caixa': 'Fluxo' };

// Alvo de toque de 44 px no mínimo e foco visível; o rótulo fica sempre visível (ícone sozinho não basta).
const CELULA = 'relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 text-[11px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50';

export function BarraInferior({ modo, disabled = false, setActiveSection, aoLancar, aoAbrirMenu, refLancar, refMais }: BarraInferiorProps) {
  const location = useLocation();
  const atual = getSectionForRoute(location.pathname);
  const [primeiro, segundo, terceiro] = itensDaBarra(modo);

  const item = (menu: typeof primeiro) => {
    const Icone = ICONES_DO_MENU[menu.id];
    const ativo = atual === menu.id;
    const liberado = !disabled || isSectionAllowedWhenBlocked(menu.id);
    return (
      <button
        key={menu.id}
        type="button"
        className={cn(CELULA, ativo ? 'font-semibold text-green-700 dark:text-green-400' : 'text-muted-foreground hover:text-foreground')}
        aria-current={ativo ? 'page' : undefined}
        // Com rótulo curto na tela, o leitor de tela ouve o nome completo do menu.
        aria-label={ROTULO_CURTO[menu.id] ? rotuloDoMenu(menu, modo) : undefined}
        disabled={!liberado}
        onClick={() => { if (getRouteForSection(menu.id) !== location.pathname) setActiveSection(menu.id); }}
      >
        {ativo && <span aria-hidden="true" className="absolute top-0 h-0.5 w-8 rounded-full bg-current" />}
        <Icone className="h-5 w-5" aria-hidden="true" />
        <span className="max-w-full truncate">{ROTULO_CURTO[menu.id] ?? rotuloDoMenu(menu, modo)}</span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Navegação principal"
      data-tutorial="barra-inferior"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <div className="grid grid-cols-5">
        {primeiro && item(primeiro)}
        {segundo && item(segundo)}
        <button ref={refLancar} type="button" className={cn(CELULA, 'text-foreground')} onClick={aoLancar} disabled={disabled}>
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Plus className="h-5 w-5" aria-hidden="true" />
          </span>
          <span>Lançar</span>
        </button>
        {terceiro && item(terceiro)}
        <button ref={refMais} type="button" className={cn(CELULA, 'text-muted-foreground hover:text-foreground')} onClick={aoAbrirMenu} aria-haspopup="dialog">
          <Menu className="h-5 w-5" aria-hidden="true" />
          <span>Mais</span>
        </button>
      </div>
    </nav>
  );
}
