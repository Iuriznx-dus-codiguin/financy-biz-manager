import { describe, expect, it } from 'vitest';
import {
  decodificarCsv, decodificarOfx, idExternoCsv, lerDataExtrato, lerOfx, lerValorExtrato, possivelDuplicado,
  sugerirCategoria, transacoesDeLinhas,
} from './ofx.ts';

const OFX_SGML = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
CHARSET:1252
ENCODING:USASCII

<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKACCTFROM><BANKID>0260<ACCTID>12345-6<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261130
<TRNAMT>1200.00
<FITID>F1
<MEMO>Pix recebido  Maria   Silva
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261201120000[-3:BRT]
<TRNAMT>-35,90
<FITID>F2
<NAME>PADARIA SÃO JOÃO
</STMTTRN>
</BANKTRANLIST>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`;

const OFX_XML = `<?xml version="1.0" encoding="UTF-8"?>
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKACCTFROM><BANKID>0260</BANKID><ACCTID>12345-6</ACCTID></BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20261130000000</DTPOSTED><TRNAMT>1200.00</TRNAMT><FITID>F1</FITID><MEMO>Pix recebido Maria Silva</MEMO></STMTTRN>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261201120000[-3:BRT]</DTPOSTED><TRNAMT>-35.90</TRNAMT><FITID>F2</FITID><NAME>PADARIA S&#195;O JO&#195;O</NAME></STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

// Codifica em windows-1252 sem depender de Buffer (o mesmo código roda no navegador e no Deno).
function emWindows1252(texto: string): Uint8Array {
  return Uint8Array.from(Array.from(texto, (c) => c.charCodeAt(0) & 0xff));
}

describe('lerOfx', () => {
  it('lê OFX 1.x (SGML) com crédito, débito com vírgula e data com fuso', () => {
    const { transacoes, contaOfx, invalidas } = lerOfx(OFX_SGML);
    expect(transacoes).toEqual([
      { idExterno: 'F1', data: '2026-11-30', valor: 1200, descricao: 'Pix recebido Maria Silva' },
      { idExterno: 'F2', data: '2026-12-01', valor: -35.9, descricao: 'PADARIA SÃO JOÃO' },
    ]);
    expect(contaOfx).toEqual({ banco: '0260', numero: '12345-6' });
    expect(invalidas).toEqual([]);
  });

  it('lê OFX 2.x (XML) equivalente', () => {
    const sgml = lerOfx(OFX_SGML).transacoes;
    const xml = lerOfx(OFX_XML).transacoes;
    expect(xml[0]).toEqual(sgml[0]);
    expect(xml[1].idExterno).toBe('F2');
    expect(xml[1].valor).toBe(-35.9);
    expect(xml[1].data).toBe('2026-12-01');
  });

  it('data com [-3:BRT] usa só a parte da data, sem converter fuso', () => {
    const ofx = '<STMTTRN><DTPOSTED>20261231235959[-3:BRT]<TRNAMT>-1.00<FITID>X<MEMO>Teste</STMTTRN>'
      + '<STMTTRN><DTPOSTED>20260101000000.000[+9:JST]<TRNAMT>-2.00<FITID>Y<MEMO>Teste</STMTTRN>';
    expect(lerOfx(ofx).transacoes.map((t) => t.data)).toEqual(['2026-12-31', '2026-01-01']);
  });

  it('o mesmo arquivo lido duas vezes gera os mesmos ids (sem FITID também)', () => {
    const semFitid = OFX_SGML.replace(/<FITID>F\d\n/g, '');
    const a = lerOfx(semFitid).transacoes.map((t) => t.idExterno);
    const b = lerOfx(semFitid).transacoes.map((t) => t.idExterno);
    expect(a).toEqual(b);
    expect(a.every((id) => id.startsWith('csv:'))).toBe(true);
    expect(new Set(a).size).toBe(2);
  });

  it('duas transações idênticas sem FITID recebem ids diferentes e estáveis', () => {
    const t = '<STMTTRN><DTPOSTED>20261201<TRNAMT>-10.00<MEMO>Café</STMTTRN>';
    const ids = lerOfx(t + t).transacoes.map((x) => x.idExterno);
    expect(new Set(ids).size).toBe(2);
    expect(lerOfx(t + t).transacoes.map((x) => x.idExterno)).toEqual(ids);
  });

  it('FITID repetido no mesmo arquivo não faz uma transação sumir', () => {
    const t = (v: string) => `<STMTTRN><DTPOSTED>20261201<TRNAMT>${v}<FITID>MESMO<MEMO>Item</STMTTRN>`;
    const ids = lerOfx(t('-1.00') + t('-2.00')).transacoes.map((x) => x.idExterno);
    expect(ids).toEqual(['MESMO', 'MESMO#2']);
  });

  it('valores ambíguos ou datas inválidas são recusados e contados, não adivinhados', () => {
    const ofx = '<STMTTRN><DTPOSTED>20261201<TRNAMT>1.234<FITID>A<MEMO>Ambíguo</STMTTRN>'
      + '<STMTTRN><DTPOSTED>20261301<TRNAMT>5.00<FITID>B<MEMO>Data ruim</STMTTRN>'
      + '<STMTTRN><DTPOSTED>20261201<TRNAMT>-1.234,56<FITID>C<MEMO>Bom</STMTTRN>';
    const r = lerOfx(ofx);
    expect(r.transacoes.map((t) => [t.idExterno, t.valor])).toEqual([['C', -1234.56]]);
    expect(r.invalidas.map((i) => i.referencia)).toEqual(['A', 'B']);
  });

  it('MEMO vence NAME; sem nenhum dos dois usa um texto padrão', () => {
    const ofx = '<STMTTRN><DTPOSTED>20261201<TRNAMT>-1.00<FITID>A<NAME>Nome<MEMO>Memo</STMTTRN>'
      + '<STMTTRN><DTPOSTED>20261201<TRNAMT>-1.00<FITID>B</STMTTRN>';
    expect(lerOfx(ofx).transacoes.map((t) => t.descricao)).toEqual(['Memo', 'Sem descrição']);
  });

  it('arquivo sem transações devolve listas vazias', () => {
    expect(lerOfx('<OFX></OFX>')).toEqual({ transacoes: [], contaOfx: {}, invalidas: [] });
  });
});

describe('decodificarOfx', () => {
  it('CHARSET:1252 decodifica como windows-1252', () => {
    const bytes = emWindows1252('OFXHEADER:100\nCHARSET:1252\n\n<MEMO>PADARIA SÃO JOÃO\n');
    expect(decodificarOfx(bytes)).toContain('PADARIA SÃO JOÃO');
  });

  it('ISO-8859-1 também é windows-1252', () => {
    const bytes = emWindows1252('OFXHEADER:100\nCHARSET:ISO-8859-1\n\n<MEMO>AÇÚCAR\n');
    expect(decodificarOfx(bytes)).toContain('AÇÚCAR');
  });

  it('CHARSET:UTF-8 e ausência de charset decodificam como UTF-8', () => {
    const enc = new TextEncoder();
    expect(decodificarOfx(enc.encode('OFXHEADER:100\nCHARSET:UTF-8\n\n<MEMO>PADARIA SÃO JOÃO\n'))).toContain('SÃO JOÃO');
    expect(decodificarOfx(enc.encode('<OFX><MEMO>PADARIA SÃO JOÃO</MEMO></OFX>'))).toContain('SÃO JOÃO');
  });

  it('sem charset e com bytes que não são UTF-8 válido, recorre a windows-1252', () => {
    expect(decodificarOfx(emWindows1252('<OFX><MEMO>AÇÚCAR</MEMO></OFX>'))).toContain('AÇÚCAR');
  });

  it('ignora o BOM do UTF-8', () => {
    const corpo = new TextEncoder().encode('<OFX></OFX>');
    expect(decodificarOfx(Uint8Array.from([0xef, 0xbb, 0xbf, ...corpo])).startsWith('<OFX>')).toBe(true);
  });
});

describe('decodificarCsv', () => {
  it('UTF-8 válido fica como está; senão cai em windows-1252', () => {
    expect(decodificarCsv(new TextEncoder().encode('descrição;valor'))).toBe('descrição;valor');
    expect(decodificarCsv(emWindows1252('descrição;valor'))).toBe('descrição;valor');
  });
});

describe('lerValorExtrato', () => {
  it('aceita ponto ou vírgula decimais, com ou sem milhar bem formado', () => {
    expect(lerValorExtrato('1200.00')).toBe(1200);
    expect(lerValorExtrato('-35,90')).toBe(-35.9);
    expect(lerValorExtrato('-1.234,56')).toBe(-1234.56);
    expect(lerValorExtrato('1,234.56')).toBe(1234.56);
    expect(lerValorExtrato('R$ 1.234,56')).toBe(1234.56);
    expect(lerValorExtrato('12,5')).toBe(12.5);
    expect(lerValorExtrato('1.234.567')).toBe(1234567);
    expect(lerValorExtrato('(50,00)')).toBe(-50);
    expect(lerValorExtrato('10.5000')).toBe(10.5);
    expect(lerValorExtrato(-12.34)).toBe(-12.34);
  });

  it('recusa o que poderia virar outro número', () => {
    expect(lerValorExtrato('1.234')).toBeNull(); // 1234 ou 1,234?
    expect(lerValorExtrato('1,234')).toBeNull();
    expect(lerValorExtrato('1.23.4')).toBeNull();
    expect(lerValorExtrato('1.234,567')).toBeNull();
    expect(lerValorExtrato('10.5001')).toBeNull();
    expect(lerValorExtrato('12.')).toBeNull();
    expect(lerValorExtrato('abc')).toBeNull();
    expect(lerValorExtrato('')).toBeNull();
    expect(lerValorExtrato(null)).toBeNull();
    expect(lerValorExtrato(Number.NaN)).toBeNull();
  });

  it('não devolve zero negativo', () => {
    expect(Object.is(lerValorExtrato('-0,00'), 0)).toBe(true);
  });
});

describe('lerDataExtrato', () => {
  it('aceita AAAA-MM-DD, DD/MM/AAAA e DD/MM/AA e recusa datas que não existem', () => {
    expect(lerDataExtrato('2026-12-01')).toBe('2026-12-01');
    expect(lerDataExtrato('2026-12-01T10:00:00Z')).toBe('2026-12-01');
    expect(lerDataExtrato('01/12/2026')).toBe('2026-12-01');
    expect(lerDataExtrato('1/2/26')).toBe('2026-02-01');
    expect(lerDataExtrato('31/02/2026')).toBeNull();
    expect(lerDataExtrato('')).toBeNull();
    expect(lerDataExtrato('ontem')).toBeNull();
  });
});

describe('idExternoCsv', () => {
  const t = { data: '2026-12-01', valor: -35.9, descricao: 'Padaria São João' };

  it('é igual para a mesma linha e ocorrência, ignorando acento, caixa e espaços', () => {
    expect(idExternoCsv(t, 0)).toBe(idExternoCsv({ ...t, descricao: '  PADARIA   SAO JOAO ' }, 0));
    expect(idExternoCsv(t, 0)).toMatch(/^csv:[0-9a-f]{16}$/);
  });

  it('muda com outra ocorrência, data, valor ou descrição', () => {
    const base = idExternoCsv(t, 0);
    expect(idExternoCsv(t, 1)).not.toBe(base);
    expect(idExternoCsv({ ...t, data: '2026-12-02' }, 0)).not.toBe(base);
    expect(idExternoCsv({ ...t, valor: -35.91 }, 0)).not.toBe(base);
    expect(idExternoCsv({ ...t, descricao: 'Padaria' }, 0)).not.toBe(base);
  });
});

describe('transacoesDeLinhas (CSV/planilha)', () => {
  const mapa = { data: 'Data', descricao: 'Histórico', valor: 'Valor' } as const;

  it('lê linhas, numera ocorrências repetidas e conta as inválidas', () => {
    const linhas = [
      { Data: '01/12/2026', Histórico: 'Café', Valor: '-10,00' },
      { Data: '01/12/2026', Histórico: 'Café', Valor: '-10,00' },
      { Data: '32/12/2026', Histórico: 'Data ruim', Valor: '-1,00' },
      { Data: '02/12/2026', Histórico: 'Ambíguo', Valor: '1.234' },
      { Data: '', Histórico: '', Valor: '' },
    ];
    const r = transacoesDeLinhas(linhas, mapa);
    expect(r.transacoes).toHaveLength(2);
    expect(r.transacoes[0].idExterno).not.toBe(r.transacoes[1].idExterno);
    expect(r.transacoes[0]).toMatchObject({ data: '2026-12-01', valor: -10, descricao: 'Café' });
    expect(r.invalidas).toHaveLength(2);
    // Linha completamente vazia não conta como inválida.
    expect(transacoesDeLinhas(linhas, mapa).transacoes.map((x) => x.idExterno))
      .toEqual(r.transacoes.map((x) => x.idExterno));
  });

  it('com colunas Entrada e Saída, saída vira negativa mesmo se vier positiva', () => {
    const linhas = [
      { D: '2026-12-01', H: 'Salário', E: '3.000,00', S: '' },
      { D: '2026-12-02', H: 'Mercado', E: '', S: '150,00' },
      { D: '2026-12-03', H: 'Estorno', E: '', S: '-20,00' },
    ];
    const r = transacoesDeLinhas(linhas, { data: 'D', descricao: 'H', entrada: 'E', saida: 'S' });
    expect(r.transacoes.map((x) => x.valor)).toEqual([3000, -150, -20]);
  });
});

describe('sugerirCategoria', () => {
  const historico = [
    { descricao: 'Uber trip 998', categoria: 'transporte' },
    { descricao: 'Uber trip 123', categoria: 'transporte' },
    { descricao: 'Uber Eats pedido', categoria: 'alimentacao' },
    { descricao: 'Padaria São João', categoria: 'alimentacao' },
  ];

  it('descrição igual (sem dígitos, acento ou caixa) devolve a categoria', () => {
    expect(sugerirCategoria('UBER *TRIP 1234', historico)).toBe('transporte');
    expect(sugerirCategoria('padaria sao joao', historico)).toBe('alimentacao');
  });

  it('prefixo vale nos dois sentidos e a categoria mais frequente vence', () => {
    expect(sugerirCategoria('Uber', [...historico, { descricao: 'Uber', categoria: 'transporte' }])).toBe('transporte');
    expect(sugerirCategoria('Padaria São João Centro 02', historico)).toBe('alimentacao');
  });

  it('sem histórico parecido (ou texto curto demais) devolve null', () => {
    expect(sugerirCategoria('Farmácia Popular', historico)).toBeNull();
    expect(sugerirCategoria('Pi', [{ descricao: 'Pix recebido', categoria: 'outros' }])).toBeNull();
    expect(sugerirCategoria('1234', historico)).toBeNull();
    expect(sugerirCategoria('Uber', [])).toBeNull();
  });
});

describe('possivelDuplicado', () => {
  const lancs = [{ data: '2026-12-10', valor: 35.9, tipo: 'despesa' as const, contaId: 'c1' }];
  const t = { data: '2026-12-10', valor: -35.9, contaId: 'c1' };

  it('mesmo valor, conta e data a até 2 dias é duplicado', () => {
    expect(possivelDuplicado(t, lancs, 'p')).toBe(true);
    expect(possivelDuplicado({ ...t, data: '2026-12-12' }, lancs, 'p')).toBe(true);
    expect(possivelDuplicado({ ...t, data: '2026-12-08' }, lancs, 'p')).toBe(true);
  });

  it('3 dias, outro valor, outra conta ou sinal trocado não são', () => {
    expect(possivelDuplicado({ ...t, data: '2026-12-13' }, lancs, 'p')).toBe(false);
    expect(possivelDuplicado({ ...t, valor: -35.8 }, lancs, 'p')).toBe(false);
    expect(possivelDuplicado({ ...t, contaId: 'c2' }, lancs, 'p')).toBe(false);
    expect(possivelDuplicado({ ...t, valor: 35.9 }, lancs, 'p')).toBe(false);
  });

  it('lançamento sem conta vale como o da conta principal', () => {
    const semConta = [{ ...lancs[0], contaId: null }];
    expect(possivelDuplicado({ ...t, contaId: 'p' }, semConta, 'p')).toBe(true);
    expect(possivelDuplicado(t, semConta, 'p')).toBe(false);
  });
});
