import { describe, expect, it } from 'vitest';
import { getTourSteps } from './tourSteps';

const ids = (mobile: boolean, modo: 'personal' | 'business') => getTourSteps('general', mobile, { modo }).map((s) => s.id);

describe('tour geral por modo', () => {
  it('no empresarial não aponta para itens que saíram do menu', () => {
    expect(ids(false, 'business')).not.toContain('g-metas');
    expect(ids(false, 'business')).not.toContain('g-relatorios');
    expect(ids(true, 'business')).not.toContain('gm-metas-info');
    expect(ids(false, 'business')).toEqual(expect.arrayContaining(['g-painel', 'g-contas', 'g-ia', 'g-assinatura']));
  });

  it('no pessoal continua com metas e relatórios', () => {
    expect(ids(false, 'personal')).toEqual(expect.arrayContaining(['g-metas', 'g-relatorios']));
    expect(ids(true, 'personal')).toContain('gm-metas-info');
  });
});
