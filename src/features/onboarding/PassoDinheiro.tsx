// Passo 2, "Seu dinheiro hoje": saldo da conta principal, cartão de crédito e, na empresa, perfil fiscal (opcionais).
import { Wallet } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Campo, TituloDoPasso } from './comuns';
import { PerfilFiscalCampos } from './PerfilFiscalCampos';
import type { ErrosDoPasso, RespostasDoOnboarding } from './tipos';

interface Props {
  respostas: RespostasDoOnboarding;
  mudar: (parte: Partial<RespostasDoOnboarding>) => void;
  erros: ErrosDoPasso;
}

export function PassoDinheiro({ respostas, mudar, erros }: Props) {
  const { cartao } = respostas;
  const mudarCartao = (parte: Partial<typeof cartao>) => mudar({ cartao: { ...cartao, ...parte } });
  return (
    <div className="space-y-5 sm:space-y-6">
      <TituloDoPasso icone={<Wallet className="w-6 h-6" />} titulo="Seu dinheiro hoje" descricao="Um ponto de partida para o seu saldo. Dá para ajustar depois em Contas." />

      <div className="space-y-4 max-w-md mx-auto">
        <Campo
          id="saldo"
          rotulo="Saldo da conta principal (R$)"
          value={respostas.saldo}
          onChange={(e) => mudar({ saldo: e.target.value })}
          inputMode="decimal"
          placeholder="0,00"
          ajuda="Quanto há na conta hoje. Em branco, começa em zero."
          erro={erros.saldo}
        />

        <Label htmlFor="temCartao" className="flex min-h-11 items-center gap-3 cursor-pointer text-sm font-medium">
          <Checkbox id="temCartao" checked={respostas.temCartao} onCheckedChange={(marcado) => mudar({ temCartao: marcado === true })} />
          Tenho cartão de crédito
        </Label>

        {respostas.temCartao && (
          <fieldset className="space-y-4 rounded-xl border border-border/60 p-4">
            <legend className="px-1 text-sm font-semibold">Seu cartão</legend>
            <Campo
              id="cartaoNome"
              rotulo="Nome do cartão"
              value={cartao.nome}
              onChange={(e) => mudarCartao({ nome: e.target.value })}
              maxLength={60}
              placeholder="Ex.: Cartão do banco"
              required
              erro={erros.cartaoNome}
            />
            <Campo
              id="cartaoLimite"
              rotulo="Limite (R$)"
              value={cartao.limite}
              onChange={(e) => mudarCartao({ limite: e.target.value })}
              inputMode="decimal"
              placeholder="0,00"
              required
              erro={erros.cartaoLimite}
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Campo
                id="diaFechamento"
                rotulo="Dia do fechamento"
                value={cartao.diaFechamento}
                onChange={(e) => mudarCartao({ diaFechamento: e.target.value })}
                inputMode="numeric"
                maxLength={2}
                placeholder="1 a 31"
                required
                erro={erros.diaFechamento}
              />
              <Campo
                id="diaVencimento"
                rotulo="Dia do vencimento"
                value={cartao.diaVencimento}
                onChange={(e) => mudarCartao({ diaVencimento: e.target.value })}
                inputMode="numeric"
                maxLength={2}
                placeholder="1 a 31"
                required
                erro={erros.diaVencimento}
              />
            </div>
          </fieldset>
        )}

        {respostas.tipo === 'business' && <PerfilFiscalCampos respostas={respostas} mudar={mudar} erros={erros} />}
      </div>
    </div>
  );
}
