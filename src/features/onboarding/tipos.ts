// Onboarding em 3 passos: tipos e regras puras (tipos de perfil oferecidos, validação e corpo de concluir_onboarding).
import type { Plano } from '@/features/assinatura/regras';
import { ehDataISO, somarMeses, type DataISO } from '@/shared/lib/datas';
import { interpretarValor } from '@/shared/lib/dinheiro';
import type { AnexoSimples, AtividadeMei, Regime } from '@/shared/lib/fiscal';
import type { CorpoDoOnboarding } from '@/shared/lib/rpcNovas';

/** Linha de onboarding_data lida pelo app (as faixas e a origem só existem em cadastros antigos). */
export interface OnboardingData {
  whatsapp: string;
  user_type: string;
  how_did_you_know: string;
  salary_range?: string;
  revenue_range?: string;
  nome_preferido?: string;
  termos_aceitos?: boolean;
  saldo_conta?: number;
  saldo_carteira?: number;
  dividas_atuais?: number;
}

export type TipoDePerfil = 'personal' | 'business';

export const PRAZOS_DO_OBJETIVO = [
  { valor: '3-meses', rotulo: '3 meses', meses: 3 },
  { valor: '6-meses', rotulo: '6 meses', meses: 6 },
  { valor: '1-ano', rotulo: '1 ano', meses: 12 },
  { valor: '2-anos', rotulo: '2 anos', meses: 24 },
  { valor: '5-anos', rotulo: '5 anos', meses: 60 },
] as const;

export type PrazoDoObjetivo = (typeof PRAZOS_DO_OBJETIVO)[number]['valor'];

/** O que o formulário guarda (e o rascunho salva): valores como foram digitados. */
export interface RespostasDoOnboarding {
  tipo: TipoDePerfil | '';
  nomePreferido: string;
  nomeEmpresa: string;
  whatsapp: string;
  aceitouTermos: boolean;
  saldo: string;
  temCartao: boolean;
  cartao: { nome: string; limite: string; diaFechamento: string; diaVencimento: string };
  objetivo: { titulo: string; valor: string; prazo: PrazoDoObjetivo };
  /** Só a empresa responde; regime vazio ("Ainda não sei") não grava nada. */
  perfilFiscal: { regime: Regime | ''; anexo: AnexoSimples | ''; atividade: AtividadeMei | ''; uf: string; inicio: string };
}

export const RESPOSTAS_INICIAIS: RespostasDoOnboarding = {
  tipo: '',
  nomePreferido: '',
  nomeEmpresa: '',
  whatsapp: '',
  aceitouTermos: false,
  saldo: '',
  temCartao: false,
  cartao: { nome: '', limite: '', diaFechamento: '', diaVencimento: '' },
  objetivo: { titulo: '', valor: '', prazo: '1-ano' },
  perfilFiscal: { regime: '', anexo: '', atividade: '', uf: '', inicio: '' },
};

export type CampoDoOnboarding =
  | 'tipo' | 'nome' | 'termos'
  | 'saldo' | 'cartaoNome' | 'cartaoLimite' | 'diaFechamento' | 'diaVencimento'
  | 'anexo' | 'atividade' | 'inicio'
  | 'objetivoTitulo' | 'objetivoValor';

export type ErrosDoPasso = Partial<Record<CampoDoOnboarding, string>>;

const VALOR_MAXIMO = 99_999_999;

/** Sem plano, os dois tipos; plano sem empresa, só pessoal. */
export function tiposPermitidos(plano: Plano | null): TipoDePerfil[] {
  return plano && plano.limites.max_empresas === 0 ? ['personal'] : ['personal', 'business'];
}

/** Passos do fluxo: a empresa termina no 2 (o objetivo é só do perfil pessoal). */
export function passosDoTipo(tipo: TipoDePerfil | ''): number[] {
  return tipo === 'business' ? [1, 2] : [1, 2, 3];
}

function diaValido(texto: string): boolean {
  const dia = Number(texto.trim());
  return /^\d{1,2}$/.test(texto.trim()) && dia >= 1 && dia <= 31;
}

/** Erros dos campos de um passo, na ordem da tela (o primeiro recebe o foco). O WhatsApp é validado na tela. */
export function errosDoPasso(passo: number, r: RespostasDoOnboarding): ErrosDoPasso {
  const erros: ErrosDoPasso = {};
  if (passo === 1) {
    if (!r.tipo) erros.tipo = 'Escolha o tipo do perfil.';
    const nome = r.tipo === 'business' ? r.nomeEmpresa : r.nomePreferido;
    if (!nome.trim()) erros.nome = r.tipo === 'business' ? 'Informe o nome da empresa.' : 'Informe como devemos te chamar.';
    if (!r.aceitouTermos) erros.termos = 'Aceite os termos para continuar.';
  }
  if (passo === 2) {
    const saldo = interpretarValor(r.saldo);
    if (r.saldo.trim() && (saldo === null || Math.abs(saldo) > VALOR_MAXIMO)) {
      erros.saldo = 'Informe um valor, como 1.500,00.';
    }
    if (r.temCartao) {
      const nome = r.cartao.nome.trim();
      if (!nome || nome.length > 60) erros.cartaoNome = 'Informe o nome do cartão, com até 60 caracteres.';
      const limite = interpretarValor(r.cartao.limite);
      if (limite === null || limite < 0 || limite > VALOR_MAXIMO) {
        erros.cartaoLimite = 'Informe o limite, de 0 a 99.999.999.';
      }
      if (!diaValido(r.cartao.diaFechamento)) erros.diaFechamento = 'Informe um dia de 1 a 31.';
      if (!diaValido(r.cartao.diaVencimento)) erros.diaVencimento = 'Informe um dia de 1 a 31.';
    }
    const { regime, anexo, atividade, inicio } = r.perfilFiscal;
    if (r.tipo === 'business' && regime) {
      if (regime === 'simples' && !anexo) erros.anexo = 'Escolha o anexo do Simples.';
      if (regime === 'mei' && !atividade) erros.atividade = 'Escolha a atividade do MEI.';
      if (inicio && !ehDataISO(inicio)) erros.inicio = 'Informe uma data válida.';
    }
  }
  if (passo === 3) {
    const titulo = r.objetivo.titulo.trim();
    const valor = interpretarValor(r.objetivo.valor);
    // Tudo em branco = pular. Preenchido pela metade, pede o resto.
    if (titulo || r.objetivo.valor.trim()) {
      if (!titulo) erros.objetivoTitulo = 'Dê um nome ao objetivo.';
      if (valor === null || valor <= 0 || valor > VALOR_MAXIMO) {
        erros.objetivoValor = 'Informe um valor maior que zero, como 5.000,00.';
      }
    }
  }
  return erros;
}

/**
 * Primeiro passo com problema entre os informados, com o campo que recebe o foco; null se está tudo certo. O
 * WhatsApp (passo 1) é validado na tela, que informa o resultado em `telefoneValido`.
 */
export function primeiraFalha(
  passos: number[], r: RespostasDoOnboarding, telefoneValido: boolean,
): { passo: number; erros: ErrosDoPasso; campo: string } | null {
  for (const passo of passos) {
    const erros = errosDoPasso(passo, r);
    const campo = Object.keys(erros)[0] ?? (passo === 1 && !telefoneValido ? 'whatsapp' : undefined);
    if (campo) return { passo, erros, campo };
  }
  return null;
}

/** Corpo de concluir_onboarding a partir de respostas já validadas. `whatsapp` vem normalizado (E.164) ou vazio. */
export function dadosParaRpc(
  r: RespostasDoOnboarding,
  { hoje, whatsapp }: { hoje: DataISO; whatsapp: string },
): CorpoDoOnboarding {
  const empresa = r.tipo === 'business';
  const corpo: CorpoDoOnboarding = {
    user_type: empresa ? 'empresarial' : 'pessoal',
    nome_preferido: empresa ? null : r.nomePreferido.trim() || null,
    nome_empresa: empresa ? r.nomeEmpresa.trim() || null : null,
    termos_aceitos: r.aceitouTermos,
    whatsapp: whatsapp || null,
    saldo_conta: interpretarValor(r.saldo),
  };
  if (r.temCartao) {
    corpo.cartao = {
      nome: r.cartao.nome.trim(),
      limite: interpretarValor(r.cartao.limite) ?? 0,
      dia_fechamento: Number(r.cartao.diaFechamento),
      dia_vencimento: Number(r.cartao.diaVencimento),
    };
  }
  const { regime, anexo, atividade, uf, inicio } = r.perfilFiscal;
  if (empresa && regime) {
    corpo.perfil_fiscal = {
      regime,
      anexo_simples: regime === 'simples' ? anexo || null : null,
      atividade_mei: regime === 'mei' ? atividade || null : null,
      uf: uf || null,
      inicio_atividade: inicio || null,
    };
  }
  const titulo = r.objetivo.titulo.trim();
  const valor = interpretarValor(r.objetivo.valor);
  if (!empresa && titulo && valor) {
    const { meses } = PRAZOS_DO_OBJETIVO.find((p) => p.valor === r.objetivo.prazo) ?? PRAZOS_DO_OBJETIVO[2];
    corpo.meta_financeira = titulo;
    corpo.valor_meta = valor;
    corpo.prazo_meta = r.objetivo.prazo;
    corpo.prazo = somarMeses(hoje, meses);
  }
  return corpo;
}
