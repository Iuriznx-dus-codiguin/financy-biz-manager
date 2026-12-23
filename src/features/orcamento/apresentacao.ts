// Textos do orçamento e do mês, usados pela tela Orçamento e pelos Relatórios.
import { dataLocal } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';

export const nomeDoMes = (mes: string, comAno = true) =>
  new Intl.DateTimeFormat('pt-BR', { month: 'long', ...(comAno && { year: 'numeric' }) }).format(dataLocal(mes));

export const textoDoSaldo = (percentual: number, restante: number) =>
  `${percentual}% · ${restante < 0 ? `passou ${formatarBRL(-restante)}` : `faltam ${formatarBRL(restante)}`}`;
