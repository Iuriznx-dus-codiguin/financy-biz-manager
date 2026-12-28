import { describe, expect, it } from 'vitest';
import { MENU_CONTA, MENU_ITEMS, MENU_POR_MODO, type Modo, rotuloDoMenu } from '../../../src/app/rotas.ts';
import { DIAS_DE_CARENCIA } from './assinatura.ts';
import { FAMILIAS } from './planos.ts';
import { SECOES_DO_PRODUTO, secoesDoModo, visaoGeralDoProduto } from './produto.ts';

const MODOS: Modo[] = ['personal', 'business'];

describe('descrição do produto', () => {
  it('cada item do menu de cada modo tem descrição, com o nome do menu', () => {
    for (const modo of MODOS) {
      const esperado = [...MENU_POR_MODO[modo], ...MENU_CONTA].map((id) => ({
        id, nome: rotuloDoMenu(MENU_ITEMS.find((item) => item.id === id)!, modo),
      }));
      const secoes = secoesDoModo(modo);
      expect(secoes.map(({ id, nome }) => ({ id, nome }))).toEqual(esperado);
      for (const secao of secoes) expect(secao.resumo.trim()).not.toBe('');
    }
  });

  it('não cita tela que saiu', () => {
    const textos = [...SECOES_DO_PRODUTO.map((s) => s.resumo), visaoGeralDoProduto()];
    for (const texto of textos) {
      for (const antiga of ['Fechamento', 'Equipe', 'Impostos e Taxas', 'Painel', 'Receitas e Despesas', 'Metas']) {
        expect(texto).not.toContain(antiga);
      }
      expect(texto.toLowerCase()).not.toContain('ilimitad');
    }
  });

  it('o texto de um modo não cita tela que só existe no outro', () => {
    for (const modo of MODOS) {
      const outro: Modo = modo === 'personal' ? 'business' : 'personal';
      const foraDoMenu = MENU_POR_MODO[outro]
        .filter((id) => !MENU_POR_MODO[modo].includes(id))
        .map((id) => rotuloDoMenu(MENU_ITEMS.find((item) => item.id === id)!, outro).toLowerCase());
      for (const { resumo } of secoesDoModo(modo)) {
        for (const tela of foraDoMenu) expect(resumo.toLowerCase()).not.toContain(tela);
      }
    }
  });

  it('só o empresarial fala da retirada do sócio nos lançamentos', () => {
    const lancamentos = (modo: Modo) => secoesDoModo(modo).find((s) => s.id === 'lancamentos')!.resumo;
    expect(lancamentos('personal')).not.toContain('retirada');
    expect(lancamentos('business')).toContain('retirada do sócio');
  });

  it('visão geral traz os planos do catálogo', () => {
    const texto = visaoGeralDoProduto();
    for (const familia of FAMILIAS) expect(texto).toContain(familia.titulo);
  });

  it('visão geral mantém as regras da assinatura e proíbe inventar', () => {
    const texto = visaoGeralDoProduto();
    expect(texto).toContain('Não existe plano gratuito nem teste grátis.');
    expect(texto).toContain('apenas Assinatura, Configurações, Ajuda e Suporte');
    expect(texto).toContain('Atendimento humano');
    expect(texto).toContain('Não invente funcionalidades, preços ou prazos que não estejam neste texto.');
  });

  it('visão geral explica o cancelamento (D-11), a carência (D-12) e a renovação recusada', () => {
    const texto = visaoGeralDoProduto();
    expect(texto).toContain('o acesso continua até o fim do período já pago');
    expect(texto).toContain(`mais ${DIAS_DE_CARENCIA} dias de carência`);
    expect(texto).toContain('atualize a forma de pagamento na Cakto, pelo link do e-mail da compra');
  });
});
