// Opções do perfil fiscal, usadas pelo diálogo da tela de Impostos e pelo onboarding da empresa.
import type { AnexoSimples, AtividadeMei, Regime } from '@/shared/lib/fiscal';

export const REGIMES: [Regime, string][] = [
  ['mei', 'MEI'], ['simples', 'Simples Nacional'], ['presumido', 'Lucro Presumido'], ['real', 'Lucro Real'],
];
export const ANEXOS: [AnexoSimples, string][] = [
  ['I', 'Anexo I — comércio'],
  ['II', 'Anexo II — indústria'],
  ['III', 'Anexo III — serviços em geral'],
  ['IV', 'Anexo IV — obras, limpeza, vigilância, advocacia'],
  ['V', 'Anexo V — serviços intelectuais e técnicos'],
];
export const ATIVIDADES: [AtividadeMei, string][] = [
  ['comercio_industria', 'Comércio ou indústria'], ['servicos', 'Serviços'], ['ambos', 'Comércio e serviços'],
];
export const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
