// Importar extrato: escolhe a conta e o arquivo (.ofx, .csv ou .xlsx), mapeia as colunas das planilhas e envia as
// transações para a revisão. Nada vira lançamento aqui: a confirmação é feita na RevisaoImportacao.
import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useDashboard } from '@/features/dashboards/useDashboard';
import type { Lancamento } from '@/features/financeiro/modelo';
import { formatarDataBR } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import {
  decodificarCsv, decodificarOfx, lerOfx, transacoesDeLinhas, type LeituraInvalida, type MapaDeColunas, type TransacaoLida,
} from '@/shared/lib/ofx';
import { parseSpreadsheetFile, type LinhaPlanilha } from '@/shared/lib/spreadsheetIO';
import type { ContaFinanceira } from '@/shared/lib/tabelasNovas';
import { contasDePagamento } from '../tipos';
import { historicoDeCategorias, sugerirParaTransacao, sugestaoValida } from './sugestoes';
import { textoDoEnvio, useImportacao } from './useImportacao';

const CAMPO = 'h-11 sm:h-10';
const LIMITE_BYTES = 5 * 1024 * 1024;
const NENHUMA = 'nenhuma';

type Modo = 'valor' | 'entradaSaida';
interface Colunas { data: string; descricao: string; valor: string; entrada: string; saida: string; modo: Modo }
type Arquivo =
  | { tipo: 'ofx'; nome: string; transacoes: TransacaoLida[]; invalidas: LeituraInvalida[] }
  | { tipo: 'planilha'; nome: string; linhas: LinhaPlanilha[]; cabecalhos: string[] };

const achar = (cabecalhos: string[], padrao: RegExp): string =>
  cabecalhos.find((c) => padrao.test(c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) ?? NENHUMA;

/** Chuta as colunas pelos nomes mais comuns nos bancos; o usuário confere e corrige. */
function adivinharColunas(cabecalhos: string[]): Colunas {
  const entrada = achar(cabecalhos, /entrada|credito/i);
  const saida = achar(cabecalhos, /saida|debito/i);
  const valor = achar(cabecalhos, /valor|amount/i);
  return {
    data: achar(cabecalhos, /^data|date/i),
    descricao: achar(cabecalhos, /descri|histor|lancamento|memo|estabelecimento/i),
    valor,
    entrada,
    saida,
    modo: valor === NENHUMA && entrada !== NENHUMA && saida !== NENHUMA ? 'entradaSaida' : 'valor',
  };
}

const mapaDe = (c: Colunas): MapaDeColunas | null => {
  if (c.data === NENHUMA || c.descricao === NENHUMA) return null;
  if (c.modo === 'valor') return c.valor === NENHUMA ? null : { data: c.data, descricao: c.descricao, valor: c.valor };
  return c.entrada === NENHUMA && c.saida === NENHUMA ? null : {
    data: c.data, descricao: c.descricao,
    ...(c.entrada !== NENHUMA ? { entrada: c.entrada } : {}), ...(c.saida !== NENHUMA ? { saida: c.saida } : {}),
  };
};

interface Props {
  aberto: boolean;
  onAberto: (aberto: boolean) => void;
  contas: ContaFinanceira[];
  /** Histórico do perfil: base das sugestões de categoria. */
  lancamentos: Lancamento[];
  /** Depois de enviar: a tela abre a revisão da conta. */
  aoEnviar: (contaId: string) => void;
}

export function ImportarExtratoDialog({ aberto, onAberto, contas, lancamentos, aoEnviar }: Props) {
  return (
    <Dialog open={aberto} onOpenChange={onAberto}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="px-6 pb-3 pt-6 pr-12">
          <DialogTitle>Importar extrato</DialogTitle>
          <DialogDescription>
            Envie o arquivo do banco (OFX, CSV ou planilha). As transações vão para uma revisão antes de virarem lançamentos.
          </DialogDescription>
        </DialogHeader>
        <Formulario contas={contasDePagamento(contas)} lancamentos={lancamentos} aoEnviar={aoEnviar} aoCancelar={() => onAberto(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ contas, lancamentos, aoEnviar, aoCancelar }: {
  contas: ContaFinanceira[]; lancamentos: Lancamento[]; aoEnviar: (contaId: string) => void; aoCancelar: () => void;
}) {
  const { toast } = useToast();
  const { currentDashboard } = useDashboard();
  const perfil = currentDashboard?.type === 'business' ? 'business' : 'personal';
  const [contaId, setContaId] = useState(contas.find((c) => c.principal)?.id ?? contas[0]?.id ?? '');
  const { enviar, ocupado } = useImportacao(contaId, false);
  const [arquivo, setArquivo] = useState<Arquivo | null>(null);
  const [colunas, setColunas] = useState<Colunas | null>(null);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const mapa = colunas ? mapaDe(colunas) : null;
  const leitura = useMemo(() => {
    if (arquivo?.tipo === 'ofx') return { transacoes: arquivo.transacoes, invalidas: arquivo.invalidas };
    if (arquivo?.tipo === 'planilha' && mapa) return transacoesDeLinhas(arquivo.linhas, mapa);
    return null;
  }, [arquivo, mapa]);

  const previa = useMemo(() => {
    if (arquivo?.tipo !== 'planilha' || !mapa) return [];
    return arquivo.linhas.slice(0, 5).map((linha, i) => {
      const r = transacoesDeLinhas([linha], mapa);
      return { chave: i, bruta: linha, lida: r.transacoes[0] ?? null, motivo: r.invalidas[0]?.motivo ?? null };
    });
  }, [arquivo, mapa]);

  const escolherArquivo = async (e: ChangeEvent<HTMLInputElement>) => {
    const arq = e.target.files?.[0];
    setErro(null);
    setArquivo(null);
    setColunas(null);
    if (!arq) return;
    if (arq.size > LIMITE_BYTES) return setErro('O arquivo é grande demais (máximo de 5 MB). Envie um período menor.');
    const nome = arq.name.toLowerCase();
    setLendo(true);
    try {
      if (nome.endsWith('.ofx')) {
        const { transacoes, invalidas } = lerOfx(decodificarOfx(new Uint8Array(await arq.arrayBuffer())));
        if (transacoes.length === 0 && invalidas.length === 0) throw new Error('Não encontramos transações neste arquivo OFX.');
        setArquivo({ tipo: 'ofx', nome: arq.name, transacoes, invalidas });
      } else if (nome.endsWith('.csv') || nome.endsWith('.xlsx')) {
        // O Excel brasileiro salva CSV em windows-1252; a leitura comum assumiria UTF-8 e estragaria os acentos.
        const pronto = nome.endsWith('.csv') ? new File([decodificarCsv(new Uint8Array(await arq.arrayBuffer()))], arq.name) : arq;
        const linhas = await parseSpreadsheetFile(pronto);
        if (linhas.length === 0) throw new Error('A planilha está vazia ou só tem o cabeçalho.');
        const cabecalhos = Object.keys(linhas[0]);
        setArquivo({ tipo: 'planilha', nome: arq.name, linhas, cabecalhos });
        setColunas(adivinharColunas(cabecalhos));
      } else {
        throw new Error('Formato não suportado. Envie um arquivo .ofx, .csv ou .xlsx.');
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível ler o arquivo.');
    } finally {
      setLendo(false);
    }
  };

  const enviarParaRevisao = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!contaId) return setErro('Escolha a conta do extrato.');
    if (!arquivo || !leitura || leitura.transacoes.length === 0) return setErro('Escolha um arquivo com transações para enviar.');
    const historico = historicoDeCategorias(lancamentos, perfil);
    const transacoes = leitura.transacoes.map((t) => ({
      ...t, categoriaSugerida: sugestaoValida(sugerirParaTransacao(t.descricao, t.valor, historico), t.valor, perfil),
    }));
    try {
      const resultado = await enviar(transacoes, arquivo.tipo === 'ofx' ? 'ofx' : 'csv');
      toast({ title: 'Extrato enviado para revisão', description: textoDoEnvio(resultado) });
      aoEnviar(contaId);
    } catch (err) {
      // Erros do hook já vêm traduzidos.
      setErro(err instanceof Error ? err.message : 'Não foi possível enviar o extrato.');
    }
  };

  if (contas.length === 0) {
    return (
      <div className="space-y-4 px-6 pb-6">
        <p className="text-sm text-muted-foreground">Cadastre uma conta (que não seja cartão) para importar o extrato nela.</p>
        <DialogFooter><Button type="button" className="h-11 sm:h-10" onClick={aoCancelar}>Entendi</Button></DialogFooter>
      </div>
    );
  }

  const datas = leitura?.transacoes.map((t) => t.data).sort() ?? [];
  const campoColuna = (id: string, rotulo: string, campo: 'data' | 'descricao' | 'valor' | 'entrada' | 'saida', opcional = false) => colunas && arquivo?.tipo === 'planilha' && (
    <div className="space-y-2">
      <Label htmlFor={id}>{rotulo}</Label>
      <Select value={colunas[campo]} onValueChange={(v) => setColunas({ ...colunas, [campo]: v })}>
        <SelectTrigger id={id} className={CAMPO}><SelectValue placeholder="Escolha a coluna" /></SelectTrigger>
        <SelectContent>
          {opcional && <SelectItem value={NENHUMA}>Nenhuma</SelectItem>}
          {arquivo.cabecalhos.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <form onSubmit={enviarParaRevisao} className="flex min-h-0 flex-1 flex-col" noValidate>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-2">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="importar-conta">Conta do extrato</Label>
          <Select value={contaId} onValueChange={setContaId}>
            <SelectTrigger id="importar-conta" className={CAMPO}><SelectValue placeholder="Escolha a conta" /></SelectTrigger>
            <SelectContent>{contas.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="importar-arquivo">Arquivo (.ofx, .csv ou .xlsx)</Label>
          <Input id="importar-arquivo" type="file" accept=".ofx,.csv,.xlsx" className="h-11 py-2 sm:h-10" onChange={escolherArquivo} />
        </div>
      </div>

      <div aria-live="polite" className="space-y-2">
        {lendo && <p className="text-sm text-muted-foreground">Lendo o arquivo...</p>}
        {leitura && arquivo && (
          <p className="text-sm">
            <span className="font-medium">{arquivo.nome}:</span>{' '}
            {leitura.transacoes.length === 0
              ? 'nenhuma transação lida com as colunas escolhidas.'
              : `${leitura.transacoes.length} ${leitura.transacoes.length === 1 ? 'transação' : 'transações'}, de ${formatarDataBR(datas[0])} a ${formatarDataBR(datas[datas.length - 1])}.`}
          </p>
        )}
        {leitura && leitura.invalidas.length > 0 && (
          <div className="rounded-md border border-amber-700 p-3 text-sm text-amber-800 dark:border-amber-400 dark:text-amber-300">
            <p className="font-medium">
              {leitura.invalidas.length} {leitura.invalidas.length === 1 ? 'linha não foi lida' : 'linhas não foram lidas'} e {leitura.invalidas.length === 1 ? 'ficará' : 'ficarão'} de fora:
            </p>
            <ul className="mt-1 list-disc pl-5">
              {leitura.invalidas.slice(0, 5).map((i, n) => <li key={n}>{i.referencia}: {i.motivo}</li>)}
              {leitura.invalidas.length > 5 && <li>e mais {leitura.invalidas.length - 5}</li>}
            </ul>
          </div>
        )}
      </div>

      {colunas && arquivo?.tipo === 'planilha' && (
        <fieldset className="space-y-3 rounded-md border p-3">
          <legend className="px-1 text-sm font-medium">Colunas da planilha</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {campoColuna('coluna-data', 'Data', 'data')}
            {campoColuna('coluna-descricao', 'Descrição', 'descricao')}
          </div>
          <div className="space-y-2">
            <Label htmlFor="coluna-modo">Como o valor aparece</Label>
            <Select value={colunas.modo} onValueChange={(v) => setColunas({ ...colunas, modo: v as Modo })}>
              <SelectTrigger id="coluna-modo" className={CAMPO}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="valor">Uma coluna de valor (negativo é saída)</SelectItem>
                <SelectItem value="entradaSaida">Colunas separadas de entrada e saída</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {colunas.modo === 'valor'
            ? campoColuna('coluna-valor', 'Valor', 'valor')
            : <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{campoColuna('coluna-entrada', 'Entrada', 'entrada', true)}{campoColuna('coluna-saida', 'Saída', 'saida', true)}</div>}

          {mapa && previa.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="pb-1 text-left text-xs text-muted-foreground">Prévia das 5 primeiras linhas</caption>
                <thead>
                  <tr className="border-b text-left"><th scope="col" className="py-1 pr-2 font-medium">Data</th><th scope="col" className="py-1 pr-2 font-medium">Descrição</th><th scope="col" className="py-1 text-right font-medium">Valor</th></tr>
                </thead>
                <tbody>
                  {previa.map((p) => (
                    <tr key={p.chave} className="border-b last:border-0">
                      {p.lida ? (
                        <>
                          <td className="py-1 pr-2 tabular-nums">{formatarDataBR(p.lida.data)}</td>
                          <td className="py-1 pr-2 break-words">{p.lida.descricao}</td>
                          <td className="py-1 text-right tabular-nums">{p.lida.valor < 0 ? '−' : '+'} {formatarBRL(Math.abs(p.lida.valor))}</td>
                        </>
                      ) : (
                        <td colSpan={3} className="py-1 text-amber-800 dark:text-amber-300">Linha {p.chave + 2} não pôde ser lida: {p.motivo}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </fieldset>
      )}

      {erro && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>}
      </div>

      <DialogFooter className="gap-2 border-t bg-background px-6 py-3 sm:gap-0">
        <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={aoCancelar}>Cancelar</Button>
        <Button type="submit" className="h-11 sm:h-10" disabled={ocupado || lendo || !leitura || leitura.transacoes.length === 0}>
          {ocupado ? 'Enviando...' : 'Enviar para revisão'}
        </Button>
      </DialogFooter>
    </form>
  );
}
