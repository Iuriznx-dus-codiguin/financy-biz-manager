// Perguntas e guias da Central de Ajuda, por modo. Cada texto cita só telas e botões do menu daquele modo
// (conferido em conteudoAjuda.test.ts). Os guias vão para PDF: usar só caracteres Latin-1.
import type { Modo } from '@/app/rotas';
import { DIAS_DE_CARENCIA } from '@/features/assinatura/regras';

export interface Pergunta {
  pergunta: string;
  resposta: string;
}

export interface Guia {
  id: string;
  titulo: string;
  passos: string[];
}

const LANCAR: Pergunta = {
  pergunta: 'Como faço um lançamento?',
  resposta: 'Pelo formulário: em Lançamentos, clique em "Novo lançamento". '
    + 'Pelo lançamento rápido: na barra do Início ou no botão "+ Lançar", escreva uma frase (ex.: "almoço 35 no pix") ou fotografe o comprovante, confira e salve. '
    + 'Pelo WhatsApp: cadastre seu telefone em Configurações e envie texto, áudio ou foto.',
};

const contaAPagar = (ondeMarcar: string): Pergunta => ({
  pergunta: 'Como registro uma conta a pagar e marco como paga?',
  resposta: 'Faça um lançamento com a situação "A pagar" e a data do vencimento. '
    + `Quando pagar, use "Marcar como pago" ${ondeMarcar}. Para entradas, use "A receber" e "Marcar como recebido".`,
});

const CARTAO: Pergunta = {
  pergunta: 'Como funcionam o cartão e a fatura?',
  resposta: 'Em Contas e cartões, cadastre o cartão com limite, dia de fechamento e dia de vencimento. '
    + 'A compra no cartão já entra como paga, na fatura da data informada; para parcelar, abra "Mais opções". '
    + 'Para quitar a fatura, use "Pagar fatura".',
};

const IMPORTAR: Pergunta = {
  pergunta: 'Posso importar o extrato do banco (OFX ou CSV)?',
  resposta: 'Sim. Em Contas e cartões, clique em "Importar extrato", escolha a conta e o arquivo (.ofx, .csv ou .xlsx) e revise antes de confirmar.',
};

const CATEGORIAS: Pergunta = {
  pergunta: 'Onde crio ou altero categorias?',
  resposta: 'Em Configurações, na parte de categorias. Uma categoria que já tem lançamentos não pode ser removida.',
};

const trocarDe = (o: 'perfil' | 'empresa'): Pergunta => ({
  pergunta: o === 'perfil' ? 'Como faço para trocar de perfil?' : 'Como faço para trocar de empresa ou de perfil?',
  resposta: 'Use o seletor no topo do Início. Nele você troca de perfil ou empresa e pode criar outros, conforme o seu plano.',
});

const ASSINATURA: Pergunta = {
  pergunta: 'Como funciona a assinatura?',
  resposta: 'Não existe plano gratuito nem teste grátis. A contratação é feita em Assinatura, e o acesso é liberado assim que o pagamento é confirmado. '
    + 'Sem assinatura ativa, ficam liberados Assinatura, Configurações, Central de Ajuda e Suporte.',
};

const CANCELAMENTO: Pergunta = {
  pergunta: 'O que acontece se eu cancelar ou a renovação atrasar?',
  resposta: 'Ao cancelar, o acesso continua até o fim do período já pago. '
    + `Se a cobrança da renovação não chegar no vencimento, o acesso continua por mais ${DIAS_DE_CARENCIA} dias de carência, com um aviso na tela. `
    + 'Se a renovação foi recusada, atualize a forma de pagamento na Cakto, pelo link do e-mail da compra.',
};

const CELULAR: Pergunta = {
  pergunta: 'Posso usar o Financy no celular?',
  resposta: 'Sim, pelo navegador do celular ou tablet. A barra de baixo tem o "+ Lançar" e o botão "Mais", com o menu completo.',
};

const PERGUNTAS: Record<Modo, Pergunta[]> = {
  personal: [
    LANCAR,
    contaAPagar('em Lançamentos ou nas próximas contas do Início'),
    CARTAO,
    {
      pergunta: 'O que é o "Sobrou no mês"?',
      resposta: 'São as entradas pagas menos os gastos pagos no mês atual. O que ainda está a receber ou a pagar não entra.',
    },
    {
      pergunta: 'Como funciona o orçamento?',
      resposta: 'Em Orçamento, defina um limite mensal de gasto por categoria. Há avisos ao chegar a 80% e 100%, '
        + 'e você pode pedir sugestões pela média de 3 meses ou pelos gastos do mês passado.',
    },
    {
      pergunta: 'Como funcionam os objetivos e aportes?',
      resposta: 'Em Objetivos, informe o valor e o prazo para ver quanto guardar por mês. '
        + 'Use "Guardar" para registrar um aporte e "Resgatar" para retirar; o histórico fica em cada objetivo.',
    },
    IMPORTAR,
    CATEGORIAS,
    trocarDe('perfil'),
    ASSINATURA,
    CANCELAMENTO,
    CELULAR,
  ],
  business: [
    LANCAR,
    contaAPagar('em Lançamentos'),
    CARTAO,
    {
      pergunta: 'Qual a diferença entre o Fluxo de caixa e a DRE?',
      resposta: 'O Fluxo de caixa mostra quando o dinheiro entra e sai, com o realizado e o previsto. '
        + 'A DRE é por competência: mostra o resultado do mês com o que a empresa vendeu e gastou nele, mesmo o que ainda não foi pago.',
    },
    {
      pergunta: 'Onde ficam os clientes e fornecedores?',
      resposta: 'Em Cadastros. Lá você vê quem deve à empresa e a quem ela deve.',
    },
    {
      pergunta: 'Como funcionam a Folha e a retirada do sócio?',
      resposta: 'Em Cadastros, a Folha reúne as pessoas pagas pela empresa e cria a conta a pagar recorrente de cada uma. '
        + 'A retirada do sócio é registrada em Lançamentos, no botão "Retirada do sócio": '
        + 'cria a despesa na empresa e, se você escolher um perfil pessoal de destino, a entrada nele.',
    },
    {
      pergunta: 'Os valores de impostos são os que vou pagar?',
      resposta: 'São estimativas, calculadas a partir do perfil fiscal informado em Impostos. Confirme sempre com o seu contador.',
    },
    IMPORTAR,
    CATEGORIAS,
    trocarDe('empresa'),
    ASSINATURA,
    CANCELAMENTO,
    CELULAR,
  ],
};

const GUIAS: Record<Modo, Guia[]> = {
  personal: [
    {
      id: 'primeiros-passos',
      titulo: 'Primeiros passos',
      passos: [
        'Em Contas e cartões, cadastre suas contas com o saldo inicial e os seus cartões.',
        'Registre entradas e gastos em Lançamentos, pelo lançamento rápido ou pelo WhatsApp.',
        'Deixe o que ainda vai pagar ou receber com a situação "A pagar" ou "A receber".',
        'Acompanhe no Início o saldo, as faturas, o que sobrou no mês e as próximas contas.',
      ],
    },
    {
      id: 'orcamento',
      titulo: 'Orçamento do mês',
      passos: [
        'Abra Orçamento no menu e escolha o mês.',
        'Clique em "Definir orçamento" e informe o limite mensal de uma categoria.',
        'Se preferir, use as sugestões pela média de 3 meses ou pelos gastos do mês passado.',
        'Acompanhe as barras: há aviso ao chegar a 80% e 100% do limite.',
        'Em Relatórios, compare o orçado com o realizado.',
      ],
    },
    {
      id: 'contas-e-cartoes',
      titulo: 'Contas e cartões',
      passos: [
        'Em Contas e cartões, clique em "Nova conta" e escolha o tipo.',
        'No cartão, informe o limite, o dia de fechamento e o dia de vencimento.',
        'Use "Transferir" para mover dinheiro entre as suas contas.',
        'Use "Pagar fatura" para quitar o cartão com o saldo de uma conta.',
        'Use "Importar extrato" para trazer o arquivo do banco e revise antes de confirmar.',
      ],
    },
  ],
  business: [
    {
      id: 'primeiros-passos',
      titulo: 'Primeiros passos',
      passos: [
        'Em Contas e cartões, cadastre as contas da empresa com o saldo inicial e os cartões.',
        'Em Cadastros, inclua clientes, fornecedores e, se houver, as pessoas da Folha.',
        'Registre receitas e despesas em Lançamentos, com a situação "A receber" ou "A pagar" quando for o caso.',
        'Em Impostos, informe o perfil fiscal da empresa.',
        'Acompanhe no Início o saldo em caixa, o que há a receber e a pagar, o lucro e os vencimentos.',
      ],
    },
    {
      id: 'fluxo-de-caixa-e-dre',
      titulo: 'Fluxo de caixa e DRE',
      passos: [
        'Lance tudo com data e categoria, inclusive o que ainda está a receber ou a pagar.',
        'Em Fluxo de caixa, veja o dia a dia e o mês, com o realizado e o previsto.',
        'Na aba "Projeção", confira o saldo esperado em 30, 60 e 90 dias.',
        'Em DRE, veja o resultado do mês por competência, com margem e ponto de equilíbrio.',
        'Compare os meses e exporte os números quando precisar.',
      ],
    },
    {
      id: 'impostos',
      titulo: 'Impostos da empresa',
      passos: [
        'Abra Impostos no menu e informe o perfil fiscal da empresa.',
        'Confira o calendário e o que o seu regime mostra, como DAS, teto do MEI ou Fator R.',
        'Trate os valores como estimativas e confirme com o seu contador.',
        'No calendário, use "Lançar" para transformar a obrigação em conta a pagar.',
      ],
    },
  ],
};

export const perguntasDoModo = (modo: Modo): Pergunta[] => PERGUNTAS[modo];
export const guiasDoModo = (modo: Modo): Guia[] => GUIAS[modo];
