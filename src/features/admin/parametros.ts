// Formulário de parâmetro fiscal: da linha gravada para os campos e de volta, recusando antes o que o banco recusaria.
import { ehDataISO } from '@/shared/lib/datas';
import { validarParametro, type ParametroFiscal } from '@/shared/lib/fiscal';

export interface EdicaoParametro {
  chave: string;
  vigencia_inicio: string;
  vigencia_fim: string;
  fonte: string;
  provisorio: boolean;
  valorJson: string;
}

/** O mesmo limite do CHECK da coluna. */
export const TAMANHO_DA_FONTE = 500;

export function paraEdicao(p: ParametroFiscal): EdicaoParametro {
  return {
    chave: p.chave,
    vigencia_inicio: p.vigencia_inicio,
    vigencia_fim: p.vigencia_fim ?? '',
    fonte: p.fonte,
    provisorio: p.provisorio,
    valorJson: JSON.stringify(p.valor, null, 2),
  };
}

export function deEdicao(e: EdicaoParametro): { parametro: ParametroFiscal } | { erro: string } {
  if (!ehDataISO(e.vigencia_inicio)) return { erro: 'Informe o início da vigência.' };
  if (e.vigencia_fim && !ehDataISO(e.vigencia_fim)) return { erro: 'Fim de vigência inválido.' };
  if (e.vigencia_fim && e.vigencia_fim < e.vigencia_inicio) {
    return { erro: 'O fim da vigência não pode ser antes do início.' };
  }
  const fonte = e.fonte.trim();
  if (!fonte) return { erro: 'Informe a fonte.' };
  if (fonte.length > TAMANHO_DA_FONTE) return { erro: `A fonte tem no máximo ${TAMANHO_DA_FONTE} caracteres.` };

  let valor: unknown;
  try {
    valor = JSON.parse(e.valorJson);
  } catch {
    return { erro: 'JSON inválido: confira aspas, vírgulas e chaves. Use ponto nas casas decimais.' };
  }
  if (valor === null) return { erro: 'Informe o valor.' };
  const motivo = validarParametro(e.chave, valor);
  if (motivo) return { erro: motivo };

  return {
    parametro: {
      chave: e.chave,
      vigencia_inicio: e.vigencia_inicio,
      vigencia_fim: e.vigencia_fim || null,
      valor,
      fonte,
      provisorio: e.provisorio,
    },
  };
}

/** O erro do hook já vem traduzido; só a vigência repetida (chave e início únicos) ganha uma frase própria. */
export function mensagemAoSalvar(erro: Error, chave: string): string {
  const codigo = (erro as Error & { causa?: { code?: string } }).causa?.code;
  return codigo === '23505' ? `Já existe uma vigência de ${chave} começando nesse dia.` : erro.message;
}
