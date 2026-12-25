import { describe, expect, it } from 'vitest';
import { MENU_CONTA, MENU_POR_MODO, type Modo } from '@/app/rotas';
import { GRUPOS_DO_MENU } from './gruposDoMenu';
import { ICONES_DO_MENU } from './iconesDoMenu';

const MODOS: Modo[] = ['personal', 'business'];
const agrupados = GRUPOS_DO_MENU.flatMap((g) => g.ids);
const todosDoMenu = [...new Set([...MENU_POR_MODO.personal, ...MENU_POR_MODO.business, ...MENU_CONTA])];

describe('grupos do menu do celular', () => {
  it('cada item dos dois menus está em exatamente um grupo', () => {
    for (const id of todosDoMenu) expect(agrupados.filter((a) => a === id), id).toHaveLength(1);
  });

  it('nenhum grupo tem item que saiu dos menus', () => {
    for (const id of agrupados) expect(todosDoMenu, id).toContain(id);
  });

  it('a ordem dos grupos acompanha a do menu de cada modo', () => {
    for (const modo of MODOS) {
      const visiveis = new Set([...MENU_POR_MODO[modo], ...MENU_CONTA]);
      expect(agrupados.filter((id) => visiveis.has(id)), modo).toEqual([...MENU_POR_MODO[modo], ...MENU_CONTA]);
    }
  });
});

describe('ícones do menu', () => {
  it('todo item de menu tem ícone e não sobra ícone de tela removida', () => {
    expect(Object.keys(ICONES_DO_MENU).sort()).toEqual([...todosDoMenu].sort());
  });
});
