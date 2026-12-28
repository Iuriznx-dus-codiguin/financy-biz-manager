import { describe, expect, it } from 'vitest';
import { textoDoSaldo } from './apresentacao';

const semEspacoEspecial = (t: string) => t.replace(/\s/g, ' ');

describe('textoDoSaldo', () => {
  it('abaixo do limite diz quanto falta', () => {
    expect(semEspacoEspecial(textoDoSaldo(80, 20))).toBe('80% · faltam R$ 20,00');
  });
  it('em exatamente 100% diz que atingiu o limite', () => {
    expect(textoDoSaldo(100, 0)).toBe('100% · atingiu o limite');
  });
  it('acima do limite diz quanto passou', () => {
    expect(semEspacoEspecial(textoDoSaldo(100, -0.1))).toBe('100% · passou R$ 0,10');
  });
});
