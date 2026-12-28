// Leitura de extratos (OFX 1.x/2.x e linhas de CSV/planilha), ids estáveis, sugestão de categoria e duplicados.
// Pura e testada em ofx.test.ts; o front a reexporta em src/shared/lib/ofx.ts.
//
// Regra de valor (uma só, para OFX e CSV): "1.234,56", "1,234.56", "1234.56", "12,5", "R$ 10,00" e "(50,00)" são lidos;
// separador único seguido de exatamente 3 dígitos ("1.234", "1,234") é AMBÍGUO (1234 ou 1,234?) e é recusado, assim
// como agrupamento malformado e mais de 2 casas significativas. Recusar é melhor do que gravar um valor errado.
import { arredondarReais, paraCentavos } from './dinheiro.ts';
import { diferencaEmDias, ehDataISO, type DataISO } from './datas.ts';

export interface TransacaoLida {
  idExterno: string;
  /** AAAA-MM-DD, sem fuso. */
  data: string;
  /** Com sinal: positivo é entrada, negativo é saída. */
  valor: number;
  descricao: string;
}

/** Linha do arquivo que não pôde ser lida com segurança (nunca é importada em silêncio). */
export interface LeituraInvalida {
  /** FITID, descrição ou número da linha, para o usuário achar o problema. */
  referencia: string;
  motivo: string;
}

// --- Texto ---------------------------------------------------------------------------------------------------------

const CHARSET_1252 = /^(1252|windows-?1252|cp-?1252|iso-?8859-?\d+|latin-?1)$/i;
const CHARSET_UTF8 = /^utf-?8$/i;

/** Sem BOM, sem acento, minúsculas e espaços colapsados. */
function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Só letras e espaços: tira dígitos e símbolos ("UBER *TRIP 1234" → "uber trip"). */
function soLetras(texto: string): string {
  return normalizar(texto).replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

const colapsar = (texto: string): string => texto.replace(/\s+/g, ' ').trim();

function decodificarEntidades(texto: string): string {
  return texto
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** UTF-8 estrito; se os bytes não forem UTF-8 válido, windows-1252 (arquivos de banco sem charset declarado). */
function decodificarUtf8OuAnsi(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/**
 * Bytes do OFX → texto. `CHARSET:1252`/ISO-8859-x (cabeçalho SGML) ou `encoding="..."` (XML) usam windows-1252;
 * `CHARSET:UTF-8` usa UTF-8; sem charset (ou `NONE`), UTF-8 — e windows-1252 se os bytes não forem UTF-8 válido.
 */
export function decodificarOfx(bytes: Uint8Array): string {
  const cabecalho = new TextDecoder('windows-1252').decode(bytes.subarray(0, 2048));
  const declarado = /CHARSET:\s*([^\s<]+)/i.exec(cabecalho)?.[1] ?? /encoding=["']([^"']+)["']/i.exec(cabecalho)?.[1] ?? null;
  if (declarado && CHARSET_1252.test(declarado)) return new TextDecoder('windows-1252').decode(bytes);
  if (declarado && CHARSET_UTF8.test(declarado)) return new TextDecoder('utf-8').decode(bytes);
  return decodificarUtf8OuAnsi(bytes);
}

/** Bytes de CSV → texto: UTF-8 (com ou sem BOM) ou, se não for UTF-8 válido, windows-1252 (Excel brasileiro). */
export function decodificarCsv(bytes: Uint8Array): string {
  return decodificarUtf8OuAnsi(bytes);
}

// --- Valor e data ---------------------------------------------------------------------------------------------------

const AGRUPAMENTO_MILHAR = /^\d{1,3}([.,]\d{3})+$/;

/** Ver a regra no cabeçalho do arquivo. Devolve reais com 2 casas, ou null se vazio, inválido ou ambíguo. */
export function lerValorExtrato(entrada: unknown): number | null {
  if (typeof entrada === 'number') {
    if (!Number.isFinite(entrada)) return null;
    const arredondado = arredondarReais(entrada);
    // `+ 0` troca -0 por 0.
    return Math.abs(arredondado - entrada) < 1e-9 ? arredondado + 0 : null;
  }
  if (typeof entrada !== 'string') return null;
  let texto = entrada.replace(/R\$|\s|\u00a0/gi, '');
  if (!texto) return null;
  let negativo = false;
  if (texto.startsWith('(') && texto.endsWith(')')) {
    negativo = true;
    texto = texto.slice(1, -1);
  }
  if (texto.startsWith('-')) { negativo = true; texto = texto.slice(1); }
  else if (texto.startsWith('+')) texto = texto.slice(1);
  if (!/^\d[\d.,]*$/.test(texto)) return null;

  const ultimoPonto = texto.lastIndexOf('.');
  const ultimaVirgula = texto.lastIndexOf(',');
  let inteiro: string;
  let fracao = '';

  if (ultimoPonto >= 0 && ultimaVirgula >= 0) {
    const sepDecimal = ultimaVirgula > ultimoPonto ? ',' : '.';
    const parteInteira = texto.slice(0, texto.lastIndexOf(sepDecimal));
    fracao = texto.slice(texto.lastIndexOf(sepDecimal) + 1);
    const outro = sepDecimal === ',' ? '.' : ',';
    // A parte inteira só pode ter o outro separador, como milhar bem formado.
    if (parteInteira.includes(sepDecimal) || !AGRUPAMENTO_MILHAR.test(parteInteira) || parteInteira.split(outro).length < 2) return null;
    inteiro = parteInteira.split(outro).join('');
  } else if (ultimoPonto >= 0 || ultimaVirgula >= 0) {
    const sep = ultimoPonto >= 0 ? '.' : ',';
    const partes = texto.split(sep);
    if (partes.length > 2) {
      // Repetido: só pode ser milhar ("1.234.567"), sem decimais.
      if (!AGRUPAMENTO_MILHAR.test(texto)) return null;
      inteiro = partes.join('');
    } else {
      [inteiro, fracao] = partes;
      if (fracao.length === 0 || fracao.length === 3) return null; // "12." e "1.234" (ambíguo)
    }
  } else {
    inteiro = texto;
  }

  if (fracao.length > 2 && /[1-9]/.test(fracao.slice(2))) return null; // mais de 2 casas significativas
  const numero = Number(`${inteiro}.${fracao.slice(0, 2) || '0'}`);
  if (!Number.isFinite(numero)) return null;
  return negativo && numero !== 0 ? -numero : numero;
}

/** AAAA-MM-DD (com ou sem hora), DD/MM/AAAA, DD-MM-AAAA ou DD.MM.AAAA (ano de 2 dígitos = 20AA); inexistente → null. */
export function lerDataExtrato(entrada: unknown): DataISO | null {
  if (entrada instanceof Date) {
    return Number.isNaN(entrada.getTime()) ? null : entrada.toISOString().slice(0, 10);
  }
  if (typeof entrada !== 'string') return null;
  const texto = entrada.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s]|$)/.exec(texto);
  if (iso) {
    const data = `${iso[1]}-${iso[2]}-${iso[3]}`;
    return ehDataISO(data) ? data : null;
  }
  const br = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(texto);
  if (br) {
    const ano = br[3].length === 2 ? `20${br[3]}` : br[3];
    const data = `${ano}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`;
    return ehDataISO(data) ? data : null;
  }
  return null;
}

// --- Ids ------------------------------------------------------------------------------------------------------------

/** FNV-1a de 64 bits em hexadecimal (16 caracteres). */
function fnv1a64(texto: string): string {
  const mascara = 0xffffffffffffffffn;
  const primo = 0x100000001b3n;
  let h = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(texto)) {
    h ^= BigInt(byte);
    h = (h * primo) & mascara;
  }
  return h.toString(16).padStart(16, '0');
}

/**
 * Id estável para extrato sem identificador próprio: `csv:` + FNV-1a de data|centavos|descrição normalizada|ocorrência.
 * A ocorrência (0, 1, ...) diferencia duas linhas idênticas do mesmo arquivo; importar o arquivo de novo gera os mesmos ids.
 */
export function idExternoCsv(t: { data: string; valor: number; descricao: string }, ocorrencia: number): string {
  return `csv:${fnv1a64(`${t.data}|${paraCentavos(t.valor)}|${normalizar(t.descricao)}|${ocorrencia}`)}`;
}

/** Numera as ocorrências de linhas idênticas (mesma data, valor e descrição) dentro de um arquivo. */
function contadorDeOcorrencias() {
  const vistas = new Map<string, number>();
  return (t: { data: string; valor: number; descricao: string }): number => {
    const chave = `${t.data}|${paraCentavos(t.valor)}|${normalizar(t.descricao)}`;
    const n = vistas.get(chave) ?? 0;
    vistas.set(chave, n + 1);
    return n;
  };
}

// --- OFX ------------------------------------------------------------------------------------------------------------

const SEM_DESCRICAO = 'Sem descrição';

/** Valor das tags-folha de um bloco (`<TAG>valor`, com ou sem `</TAG>`); a primeira ocorrência de cada tag vale. */
function folhas(bloco: string): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const m of bloco.matchAll(/<([A-Z][A-Z0-9.]*)>([^<\r\n]*)/gi)) {
    const tag = m[1].toUpperCase();
    if (!mapa.has(tag)) mapa.set(tag, decodificarEntidades(m[2]).trim());
  }
  return mapa;
}

/**
 * Lê um OFX 1.x (SGML, tags sem fechamento) ou 2.x (XML): cada STMTTRN com FITID, DTPOSTED, TRNAMT e MEMO ou NAME.
 * Data: só os 8 primeiros dígitos (AAAAMMDD), sem converter o fuso de `[-3:BRT]`. Sem FITID, o id vem de `idExternoCsv`;
 * FITID repetido no arquivo ganha `#2`, `#3`... para nenhuma transação sumir. Linhas ilegíveis vão para `invalidas`.
 */
export function lerOfx(texto: string): {
  transacoes: TransacaoLida[];
  contaOfx: { banco?: string; numero?: string };
  invalidas: LeituraInvalida[];
} {
  const transacoes: TransacaoLida[] = [];
  const invalidas: LeituraInvalida[] = [];
  const ocorrencia = contadorDeOcorrencias();
  const fitids = new Map<string, number>();

  const blocos = texto.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>|<\/CCSTMTRS>|<\/STMTRS>|$)/gi);
  let posicao = 0;
  for (const bloco of blocos) {
    posicao++;
    const campos = folhas(bloco[1]);
    const fitid = campos.get('FITID') || null;
    const descricao = colapsar(campos.get('MEMO') || campos.get('NAME') || '') || SEM_DESCRICAO;
    const referencia = fitid ?? (descricao === SEM_DESCRICAO ? `transação ${posicao}` : descricao);

    const bruta = /^(\d{4})(\d{2})(\d{2})/.exec(campos.get('DTPOSTED') ?? '');
    const data = bruta ? `${bruta[1]}-${bruta[2]}-${bruta[3]}` : null;
    if (!data || !ehDataISO(data)) { invalidas.push({ referencia, motivo: 'Data inválida' }); continue; }
    const valor = lerValorExtrato(campos.get('TRNAMT'));
    if (valor === null) { invalidas.push({ referencia, motivo: 'Valor inválido ou ambíguo' }); continue; }

    let idExterno: string;
    if (fitid) {
      const n = fitids.get(fitid) ?? 0;
      fitids.set(fitid, n + 1);
      idExterno = n === 0 ? fitid : `${fitid}#${n + 1}`;
    } else {
      idExterno = idExternoCsv({ data, valor, descricao }, ocorrencia({ data, valor, descricao }));
    }
    transacoes.push({ idExterno, data, valor, descricao });
  }

  const contaOfx: { banco?: string; numero?: string } = {};
  const banco = /<BANKID>([^<\r\n]*)/i.exec(texto)?.[1]?.trim();
  const numero = /<ACCTID>([^<\r\n]*)/i.exec(texto)?.[1]?.trim();
  if (banco) contaOfx.banco = banco;
  if (numero) contaOfx.numero = numero;
  return { transacoes, contaOfx, invalidas };
}

// --- CSV / planilha ---------------------------------------------------------------------------------------------------

/** Nomes das colunas escolhidas pelo usuário: Valor com sinal, ou Entrada e Saída em colunas separadas. */
export interface MapaDeColunas {
  data: string;
  descricao: string;
  valor?: string;
  entrada?: string;
  saida?: string;
}

const vazio = (v: unknown): boolean => v === null || v === undefined || String(v).trim() === '';

/**
 * Converte as linhas lidas de um CSV/planilha. Linha toda vazia é ignorada sem aviso; data, valor ou descrição
 * ilegíveis (ou ambíguos) vão para `invalidas`. Com Entrada/Saída, a saída vira negativa mesmo se vier positiva.
 */
export function transacoesDeLinhas(
  linhas: readonly Record<string, unknown>[], mapa: MapaDeColunas,
): { transacoes: TransacaoLida[]; invalidas: LeituraInvalida[] } {
  const transacoes: TransacaoLida[] = [];
  const invalidas: LeituraInvalida[] = [];
  const ocorrencia = contadorDeOcorrencias();
  const colunas = [mapa.data, mapa.descricao, mapa.valor, mapa.entrada, mapa.saida].filter((c): c is string => !!c);

  linhas.forEach((linha, i) => {
    if (colunas.every((c) => vazio(linha[c]))) return;
    const referencia = `linha ${i + 2}`; // a linha 1 é o cabeçalho
    const data = lerDataExtrato(linha[mapa.data]);
    if (!data) { invalidas.push({ referencia, motivo: 'Data inválida' }); return; }

    let valor: number | null;
    if (mapa.valor) {
      valor = lerValorExtrato(linha[mapa.valor]);
    } else {
      const entrada = vazio(mapa.entrada && linha[mapa.entrada]) ? 0 : lerValorExtrato(linha[mapa.entrada as string]);
      const saida = vazio(mapa.saida && linha[mapa.saida]) ? 0 : lerValorExtrato(linha[mapa.saida as string]);
      if (entrada === null || saida === null) valor = null;
      else if (entrada !== 0 && saida !== 0) valor = null;
      else valor = entrada !== 0 ? Math.abs(entrada) : -Math.abs(saida);
    }
    if (valor === null) { invalidas.push({ referencia, motivo: 'Valor inválido ou ambíguo' }); return; }

    const descricao = colapsar(String(linha[mapa.descricao] ?? '')) || SEM_DESCRICAO;
    transacoes.push({ idExterno: idExternoCsv({ data, valor, descricao }, ocorrencia({ data, valor, descricao })), data, valor, descricao });
  });
  return { transacoes, invalidas };
}

// --- Sugestão de categoria e duplicados ---------------------------------------------------------------------------------

const TAMANHO_MINIMO_SUGESTAO = 3;

/**
 * Categoria mais frequente entre as descrições do histórico iguais à da transação (ou uma prefixo da outra), comparadas
 * sem acento, caixa, dígitos e símbolos. Texto com menos de 3 letras não sugere nada. Sem parecido, null.
 */
export function sugerirCategoria(descricao: string, historico: readonly { descricao: string; categoria: string }[]): string | null {
  const alvo = soLetras(descricao);
  if (alvo.length < TAMANHO_MINIMO_SUGESTAO) return null;
  const contagem = new Map<string, number>();
  for (const h of historico) {
    const outra = soLetras(h.descricao);
    if (!h.categoria || outra.length < TAMANHO_MINIMO_SUGESTAO) continue;
    if (alvo.startsWith(outra) || outra.startsWith(alvo)) contagem.set(h.categoria, (contagem.get(h.categoria) ?? 0) + 1);
  }
  let melhor: string | null = null;
  let max = 0;
  for (const [categoria, n] of contagem) {
    if (n > max) { melhor = categoria; max = n; }
  }
  return melhor;
}

const JANELA_DUPLICADO_DIAS = 2;

/**
 * Já existe lançamento parecido? Mesma conta (sem conta = principal), mesmo valor absoluto, tipo coerente com o sinal
 * (positivo = receita, negativo = despesa) e data a até 2 dias.
 */
export function possivelDuplicado(
  t: { data: string; valor: number; contaId: string },
  lancamentos: readonly { data: string; valor: number; tipo: 'receita' | 'despesa'; contaId: string | null }[],
  contaPrincipalId: string,
): boolean {
  const tipo = t.valor > 0 ? 'receita' : 'despesa';
  const centavos = Math.abs(paraCentavos(t.valor));
  return lancamentos.some((l) => (
    l.tipo === tipo
    && (l.contaId ?? contaPrincipalId) === t.contaId
    && Math.abs(paraCentavos(l.valor)) === centavos
    && Math.abs(diferencaEmDias(l.data, t.data)) <= JANELA_DUPLICADO_DIAS
  ));
}
