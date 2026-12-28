import { describe, expect, it } from 'vitest';
import { paraErro } from '@/features/contas/useContas';
import type { Alerta } from '@/shared/lib/alertas';
import { estadoDosAlertas, rotuloDosAlertas } from './estadoDosAlertas';

const alerta = (tipo: Alerta['tipo']): Alerta => ({ tipo, titulo: tipo, detalhe: '', quantidade: 1, valor: 0, rota: '/' });
const basico = alerta('contas_vencidas');
const doOrcamento = alerta('orcamento_estourado');
const semErros = { erroResumo: null, erroOrcamento: null };

describe('estadoDosAlertas', () => {
  it('leitura normal: básicos e depois os de orçamento, sem falha', () => {
    expect(estadoDosAlertas({ basicos: [basico], orcamento: [doOrcamento], ...semErros }))
      .toEqual({ alertas: [basico, doOrcamento], erro: false, erroOrcamento: null });
  });

  it('orçamento falhou sem alertas básicos: expõe a falha e não diz "Sem alertas"', () => {
    const erroOrcamento = paraErro({ code: '500', message: 'Internal Server Error' });
    const estado = estadoDosAlertas({ basicos: [], orcamento: [], erroResumo: null, erroOrcamento });
    expect(estado).toEqual({ alertas: [], erro: false, erroOrcamento: erroOrcamento.message });
    expect(rotuloDosAlertas(0, estado.erroOrcamento)).toBe('Alertas: não foi possível verificar o orçamento');
    expect(rotuloDosAlertas(2, estado.erroOrcamento)).toBe('2 alertas, não foi possível verificar o orçamento');
  });

  it('tabela de orçamentos ausente (migração pendente): só os básicos, em silêncio', () => {
    for (const code of ['42P01', 'PGRST205']) {
      const estado = estadoDosAlertas({ basicos: [], orcamento: [], erroResumo: null, erroOrcamento: paraErro({ code }) });
      expect(estado).toEqual({ alertas: [], erro: false, erroOrcamento: null });
      expect(rotuloDosAlertas(0, estado.erroOrcamento)).toBe('Sem alertas');
    }
  });

  it('falha no resumo é erro geral', () => {
    expect(estadoDosAlertas({ basicos: [], orcamento: [], erroResumo: new Error('x'), erroOrcamento: null }).erro).toBe(true);
  });
});
