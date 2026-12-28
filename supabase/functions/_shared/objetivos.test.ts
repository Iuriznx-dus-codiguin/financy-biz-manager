import { describe, expect, it } from 'vitest';
import {
  mesesAtePrazo,
  type ObjetivoRegra,
  progressoDoObjetivo,
  situacaoDoObjetivo,
  somaDosAportes,
  sugestaoMensal,
} from './objetivos.ts';

const hoje = '2026-12-22';

const objetivo = (parcial: Partial<ObjetivoRegra> = {}): ObjetivoRegra => ({
  valor_meta: 1200,
  valor_atual: 300,
  prazo: '2027-06-30',
  ...parcial,
});

describe('objetivos', () => {
  it('situação e progresso', () => {
    const emDia = objetivo();
    expect(situacaoDoObjetivo(emDia, hoje)).toBe('em_andamento');
    expect(progressoDoObjetivo(emDia)).toBe(25);
    expect(mesesAtePrazo(hoje, emDia.prazo)).toBe(6);
    expect(sugestaoMensal(emDia, hoje)).toBe(150);

    const nesteMes = objetivo({ prazo: '2026-12-31' });
    expect(mesesAtePrazo(hoje, nesteMes.prazo)).toBe(1);
    expect(sugestaoMensal(nesteMes, hoje)).toBe(900);

    const vencido = objetivo({ prazo: '2026-12-21' });
    expect(situacaoDoObjetivo(vencido, hoje)).toBe('atrasado');
    expect(mesesAtePrazo(hoje, vencido.prazo)).toBe(0);
    expect(sugestaoMensal(vencido, hoje)).toBeNull();

    const completo = objetivo({ valor_atual: 1200 });
    expect(situacaoDoObjetivo(completo, hoje)).toBe('concluido');
    expect(progressoDoObjetivo(completo)).toBe(100);
    expect(sugestaoMensal(completo, hoje)).toBe(0);

    const completoVencido = objetivo({ valor_atual: 1300, prazo: '2026-12-21' });
    expect(situacaoDoObjetivo(completoVencido, hoje)).toBe('concluido');
    expect(progressoDoObjetivo(completoVencido)).toBe(100);
    expect(sugestaoMensal(completoVencido, hoje)).toBe(0);
  });

  it('prazo hoje ainda está em andamento', () => {
    const o = objetivo({ prazo: hoje });
    expect(situacaoDoObjetivo(o, hoje)).toBe('em_andamento');
    expect(mesesAtePrazo(hoje, hoje)).toBe(1);
  });

  it('progresso arredonda para baixo e fica entre 0 e 100', () => {
    expect(progressoDoObjetivo(objetivo({ valor_meta: 3, valor_atual: 2 }))).toBe(66);
    expect(progressoDoObjetivo(objetivo({ valor_atual: -50 }))).toBe(0);
    expect(progressoDoObjetivo(objetivo({ valor_meta: 0 }))).toBe(0);
  });

  it('sugestão arredonda para cima', () => {
    const o = objetivo({ valor_meta: 1000, valor_atual: 0, prazo: '2027-03-31' });
    expect(sugestaoMensal(o, hoje)).toBe(333.34);
  });

  it('soma dos aportes', () => {
    expect(somaDosAportes([{ valor: 0.1 }, { valor: 0.2 }, { valor: -0.05 }])).toBe(0.25);
    expect(somaDosAportes([])).toBe(0);
  });
});
