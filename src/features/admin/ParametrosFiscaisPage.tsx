// Parâmetros fiscais com vigência (só admin). Não há exclusão: a história fica, e o cálculo escolhe a linha pela data.
import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useParametrosFiscais, useSalvarParametro } from '@/features/impostos/useParametrosFiscais';
import { formatarDataBR } from '@/shared/lib/datas';
import type { ParametroFiscal } from '@/shared/lib/fiscal';
import { deEdicao, mensagemAoSalvar, paraEdicao, TAMANHO_DA_FONTE, type EdicaoParametro } from './parametros';

/** Sem `id`, salvar cria uma vigência nova. */
interface Aberto {
  id?: string;
  inicial: EdicaoParametro;
}

const textoDaVigencia = (p: ParametroFiscal) => (p.vigencia_fim
  ? `${formatarDataBR(p.vigencia_inicio)} a ${formatarDataBR(p.vigencia_fim)}`
  : `desde ${formatarDataBR(p.vigencia_inicio)}`);

export default function ParametrosFiscaisPage() {
  const consulta = useParametrosFiscais();
  const [aberto, setAberto] = useState<Aberto | null>(null);

  const porChave = new Map<string, NonNullable<typeof consulta.data>>();
  for (const p of consulta.data ?? []) porChave.set(p.chave, [...(porChave.get(p.chave) ?? []), p]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-bold">Parâmetros fiscais</h1>
        <p className="text-sm text-muted-foreground">
          Valores usados nas estimativas de todas as empresas. Cada linha vale a partir do início da vigência.
        </p>
      </div>

      {consulta.isLoading && (
        <div role="status" className="flex justify-center py-12">
          <Loader2 aria-hidden="true" className="h-6 w-6 animate-spin text-muted-foreground" />
          <span className="sr-only">Carregando</span>
        </div>
      )}
      {consulta.isError && (
        <div role="alert" className="space-y-2">
          <p className="text-sm font-medium text-red-600 dark:text-red-400">{consulta.error.message}</p>
          <Button variant="outline" className="h-11 sm:h-10" onClick={() => void consulta.refetch()}>Tentar de novo</Button>
        </div>
      )}
      {consulta.indisponivel && (
        <p role="alert" className="text-sm font-medium">Atualização do banco pendente. Tente novamente em instantes.</p>
      )}
      {consulta.isSuccess && !consulta.indisponivel && porChave.size === 0 && (
        <p className="text-sm text-muted-foreground">Nenhum parâmetro cadastrado.</p>
      )}

      {[...porChave].map(([chave, linhas]) => (
        <Card key={chave}>
          <CardHeader className="pb-2">
            <h2 className="break-words font-mono text-base font-semibold">{chave}</h2>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {linhas.map((p) => (
                <li key={p.id ?? p.vigencia_inicio} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {textoDaVigencia(p)}
                      {p.provisorio && <Badge variant="outline">Provisório</Badge>}
                    </p>
                    <p className="break-words text-xs text-muted-foreground">Fonte: {p.fonte}</p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button
                      variant="outline" className="h-11 sm:h-9" aria-label={`Editar ${chave}, vigência ${textoDaVigencia(p)}`}
                      onClick={() => setAberto({ id: p.id, inicial: paraEdicao(p) })}
                    >
                      Editar
                    </Button>
                    <Button
                      variant="outline" className="h-11 sm:h-9"
                      aria-label={`Nova vigência de ${chave} a partir da vigência ${textoDaVigencia(p)}`}
                      // Valor, fonte e selo vêm da linha escolhida; as datas são as da norma nova.
                      onClick={() => setAberto({ inicial: { ...paraEdicao(p), vigencia_inicio: '', vigencia_fim: '' } })}
                    >
                      Nova vigência
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}

      {aberto && <ParametroDialog aberto={aberto} aoFechar={() => setAberto(null)} />}
    </div>
  );
}

function ParametroDialog({ aberto, aoFechar }: { aberto: Aberto; aoFechar: () => void }) {
  const { toast } = useToast();
  const salvar = useSalvarParametro();
  const [edicao, setEdicao] = useState(aberto.inicial);
  const [erro, setErro] = useState<string | null>(null);
  const mudar = (parte: Partial<EdicaoParametro>) => {
    setEdicao((atual) => ({ ...atual, ...parte }));
    setErro(null);
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const resultado = deEdicao(edicao);
    if ('erro' in resultado) return setErro(resultado.erro);
    try {
      await salvar.mutateAsync({ id: aberto.id, ...resultado.parametro });
      toast({ title: 'Parâmetro salvo' });
      aoFechar();
    } catch (err) {
      setErro(mensagemAoSalvar(err as Error, edicao.chave));
    }
  };

  return (
    <Dialog open onOpenChange={(a) => { if (!a && !salvar.isPending) aoFechar(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{aberto.id ? 'Editar vigência' : 'Nova vigência'}</DialogTitle>
          <DialogDescription className="break-words">Parâmetro {edicao.chave}. O valor vale para todas as empresas.</DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="vigencia-inicio">Início da vigência</Label>
              <Input
                id="vigencia-inicio" type="date" required className="h-11 sm:h-10" value={edicao.vigencia_inicio}
                onChange={(e) => mudar({ vigencia_inicio: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="vigencia-fim">Fim da vigência (opcional)</Label>
              <Input
                id="vigencia-fim" type="date" className="h-11 sm:h-10" value={edicao.vigencia_fim}
                onChange={(e) => mudar({ vigencia_fim: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="fonte">Fonte</Label>
            <Input
              id="fonte" required maxLength={TAMANHO_DA_FONTE} className="h-11 sm:h-10" value={edicao.fonte}
              onChange={(e) => mudar({ fonte: e.target.value })}
            />
          </div>
          <Label htmlFor="provisorio" className="flex min-h-11 cursor-pointer items-center gap-3">
            <Checkbox id="provisorio" checked={edicao.provisorio} onCheckedChange={(m) => mudar({ provisorio: m === true })} />
            Valor provisório
          </Label>
          <div className="space-y-2">
            <Label htmlFor="valor">Valor (JSON)</Label>
            <Textarea
              id="valor" rows={10} spellCheck={false} className="font-mono" value={edicao.valorJson}
              onChange={(e) => mudar({ valorJson: e.target.value })}
            />
          </div>
          {erro && <p role="alert" className="break-words text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" className="h-11 sm:h-10" disabled={salvar.isPending} onClick={aoFechar}>Cancelar</Button>
            <Button type="submit" className="h-11 sm:h-10" disabled={salvar.isPending}>{salvar.isPending ? 'Salvando...' : 'Salvar'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
