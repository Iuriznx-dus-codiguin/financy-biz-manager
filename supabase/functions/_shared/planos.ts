// Catálogo único de planos da Financy. Fonte de verdade para:
//  - o webhook da Cakto (identificação do plano, duração e limites gravados em user_subscriptions.features);
//  - o front (tela de planos, nome comercial, recursos e limites por plan_id).
// Regras puras, sem dependências. Preços e limites dos 12 planos novos são os aprovados na spec §6.2; os 10 planos
// antigos continuam reconhecidos (webhook e registros gravados) e recebem os limites do plano novo equivalente.

export type TipoPlano = 'personal' | 'business';
export type PeriodoPlano = 'monthly' | 'quarterly' | 'yearly';
export type FamiliaId = 'pessoal' | 'pessoal_plus' | 'empresa' | 'empresa_pro';

/** Recursos que a aplicação bloqueia por plano (todo o resto vale para qualquer plano do tipo). */
export type Recurso = 'ia_avancada' | 'exportacao_contador';

/** Nome de venda de cada recurso: as telas leem daqui. */
export const NOMES_DOS_RECURSOS: Record<Recurso, string> = {
  ia_avancada: 'IA avançada',
  exportacao_contador: 'Exportação para o contador',
};

/** Limites gravados em user_subscriptions.features (-1 = sem limite, uso interno; nunca vira texto de venda). */
export interface LimitesPlano {
  /** Soma dos dois limites abaixo, mantida por compatibilidade com o gatilho antigo. */
  max_dashboards: number;
  max_perfis_pessoais: number;
  max_empresas: number;
  ai_requests_per_month: number;
  team_members: number;
  whatsapp_integration: boolean;
}

export interface Plano {
  /** plan_id gravado em user_subscriptions (ex.: pessoal_plus_quarterly). */
  id: string;
  /** Chave usada nos metadados da Cakto (ex.: pessoal_mais_trimestral). */
  chaveCakto: string;
  /** Família à venda; nos planos antigos, a do plano novo equivalente. */
  familia: FamiliaId;
  /** Nome comercial curto exibido ao usuário (ex.: "Pessoal Plus"). */
  nome: string;
  /** plan_name gravado em user_subscriptions (ex.: "Pessoal Plus - Trimestral"). */
  nomeCompleto: string;
  tipo: TipoPlano;
  periodo: PeriodoPlano;
  duracaoDias: number;
  /** Preço em reais cobrado no período. */
  preco: number;
  /** Vazio até o dono enviar o link da oferta na Cakto: a tela mostra "Em breve". */
  checkoutUrl: string;
  /** Identificadores da oferta na Cakto (trecho final da URL de checkout). */
  ofertasCakto: string[];
  limites: LimitesPlano;
  recursos: Recurso[];
  /** Plano antigo: reconhecido, mas escondido da venda. */
  legado: boolean;
  /** Só nos antigos: id do plano novo cujos limites e recursos ele recebe. */
  equivalente?: string;
}

export interface FamiliaPlano {
  id: FamiliaId;
  tipo: TipoPlano;
  /** Nome exibido no card da tela de planos. */
  titulo: string;
  descricao: string;
  selo?: string;
  destaque?: 'recomendado' | 'popular';
  itens: { nome: string; valor: string }[];
}

export const PERIODOS: readonly { id: PeriodoPlano; rotulo: string; meses: number }[] = [
  { id: 'monthly', rotulo: 'Mensal', meses: 1 },
  { id: 'quarterly', rotulo: 'Trimestral', meses: 3 },
  { id: 'yearly', rotulo: 'Anual', meses: 12 },
];

const DURACAO_DIAS: Record<PeriodoPlano, number> = { monthly: 30, quarterly: 90, yearly: 365 };
const SUFIXO_CAKTO: Record<PeriodoPlano, string> = { monthly: 'mensal', quarterly: 'trimestral', yearly: 'anual' };
const NOME_DO_PERIODO: Record<PeriodoPlano, string> = { monthly: 'Mensal', quarterly: 'Trimestral', yearly: 'Anual' };

function oferta(url: string): string[] {
  const trecho = url.split('/').pop() ?? '';
  const [curto] = trecho.split('_');
  return Array.from(new Set([trecho, curto].filter(Boolean)));
}

function plano(p: Omit<Plano, 'ofertasCakto'>): Plano {
  return { ...p, ofertasCakto: oferta(p.checkoutUrl) };
}

// ---------------------------------------------------------------------------------------------
// Planos novos (spec §6.2)
// ---------------------------------------------------------------------------------------------

interface DefinicaoFamilia {
  id: FamiliaId;
  /** Prefixo do id (plan_id). */
  prefixo: string;
  /** Prefixo da chave da Cakto (diferente do id para não colidir com as chaves antigas). */
  chave: string;
  nome: string;
  tipo: TipoPlano;
  pessoais: number;
  empresas: number;
  /** Preços: mensal, trimestral, anual. */
  precos: Record<PeriodoPlano, number>;
  recursos: Recurso[];
  descricao: string;
  selo?: string;
  destaque?: 'recomendado' | 'popular';
}

const DEFINICOES: readonly DefinicaoFamilia[] = [
  {
    id: 'pessoal', prefixo: 'pessoal', chave: 'pessoal', nome: 'Pessoal', tipo: 'personal', pessoais: 1, empresas: 0,
    precos: { monthly: 24.9, quarterly: 59.9, yearly: 179.9 }, recursos: [],
    descricao: 'Controle financeiro pessoal completo',
  },
  {
    id: 'pessoal_plus', prefixo: 'pessoal_plus', chave: 'pessoal_mais', nome: 'Pessoal Plus', tipo: 'personal', pessoais: 3, empresas: 0,
    precos: { monthly: 39.9, quarterly: 97.9, yearly: 299.9 }, recursos: ['ia_avancada'],
    descricao: 'Para casais e famílias, com IA avançada', selo: 'Popular', destaque: 'popular',
  },
  {
    id: 'empresa', prefixo: 'empresa', chave: 'empresa', nome: 'Empresa', tipo: 'business', pessoais: 1, empresas: 1,
    precos: { monthly: 59.9, quarterly: 149.9, yearly: 499.9 }, recursos: [],
    descricao: 'Gestão da empresa e das finanças pessoais', selo: 'Recomendado', destaque: 'recomendado',
  },
  {
    id: 'empresa_pro', prefixo: 'empresa_pro', chave: 'empresa_pro', nome: 'Empresa Pro', tipo: 'business', pessoais: 1, empresas: 3,
    precos: { monthly: 119.9, quarterly: 299.9, yearly: 999.9 }, recursos: ['ia_avancada', 'exportacao_contador'],
    descricao: 'Várias empresas, IA avançada e pacote para o contador',
  },
];

function limitesDe(d: DefinicaoFamilia): LimitesPlano {
  return {
    max_dashboards: d.pessoais + d.empresas,
    max_perfis_pessoais: d.pessoais,
    max_empresas: d.empresas,
    ai_requests_per_month: -1,
    // Uso interno: equipe só nas famílias empresariais. Nunca aparece como "ilimitado" nos textos de venda.
    team_members: d.tipo === 'business' ? -1 : 1,
    whatsapp_integration: true,
  };
}

const NOVOS: Plano[] = DEFINICOES.flatMap((d) =>
  PERIODOS.map(({ id: periodo }) =>
    plano({
      id: `${d.prefixo}_${periodo}`, chaveCakto: `${d.chave}_${SUFIXO_CAKTO[periodo]}`, familia: d.id, nome: d.nome,
      nomeCompleto: `${d.nome} - ${NOME_DO_PERIODO[periodo]}`, tipo: d.tipo, periodo, duracaoDias: DURACAO_DIAS[periodo],
      preco: d.precos[periodo], checkoutUrl: '', limites: limitesDe(d), recursos: [...d.recursos], legado: false,
    }),
  ),
);

// ---------------------------------------------------------------------------------------------
// Planos antigos: id, chave, nome completo, URL e oferta de produção; limites e nome do equivalente
// ---------------------------------------------------------------------------------------------

interface DefinicaoLegado {
  id: string;
  chaveCakto: string;
  nomeCompleto: string;
  periodo: PeriodoPlano;
  preco: number;
  checkoutUrl: string;
  /** Plano novo cujos limites ele recebe. */
  equivalente: string;
  /** Recursos que o plano antigo já liberava e o equivalente não (nenhum plano antigo perde recurso). */
  recursosExtras?: Recurso[];
}

const DEFINICOES_LEGADAS: readonly DefinicaoLegado[] = [
  { id: 'personal_plus_monthly', chaveCakto: 'pessoal_plus_mensal', nomeCompleto: 'Plus Pessoal - Mensal', periodo: 'monthly', preco: 19.9, checkoutUrl: 'https://pay.cakto.com.br/gbmkspq_506803', equivalente: 'pessoal_monthly' },
  { id: 'personal_plus_yearly', chaveCakto: 'pessoal_plus_anual', nomeCompleto: 'Plus Pessoal - Anual', periodo: 'yearly', preco: 159.9, checkoutUrl: 'https://pay.cakto.com.br/39r822v', equivalente: 'pessoal_yearly' },
  { id: 'personal_pro_monthly', chaveCakto: 'pessoal_pro_mensal', nomeCompleto: 'Pro Pessoal - Mensal', periodo: 'monthly', preco: 34.9, checkoutUrl: 'https://pay.cakto.com.br/rtfgu9x_511525', equivalente: 'pessoal_plus_monthly' },
  { id: 'personal_pro_yearly', chaveCakto: 'pessoal_pro_anual', nomeCompleto: 'Pro Pessoal - Anual', periodo: 'yearly', preco: 279.9, checkoutUrl: 'https://pay.cakto.com.br/jtvtbzy', equivalente: 'pessoal_plus_yearly' },
  { id: 'business_plus_monthly', chaveCakto: 'empresarial_plus_mensal', nomeCompleto: 'Plus Empresarial - Mensal', periodo: 'monthly', preco: 44.9, checkoutUrl: 'https://pay.cakto.com.br/izhudpq_590408', equivalente: 'empresa_monthly', recursosExtras: ['ia_avancada'] },
  { id: 'business_plus_yearly', chaveCakto: 'empresarial_plus_anual', nomeCompleto: 'Plus Empresarial - Anual', periodo: 'yearly', preco: 360, checkoutUrl: 'https://pay.cakto.com.br/cx7b7r6_590691', equivalente: 'empresa_yearly', recursosExtras: ['ia_avancada'] },
  { id: 'business_pro_monthly', chaveCakto: 'empresarial_pro_mensal', nomeCompleto: 'PRO Empresarial - Mensal', periodo: 'monthly', preco: 97, checkoutUrl: 'https://pay.cakto.com.br/f7d9hvg_506809', equivalente: 'empresa_pro_monthly' },
  { id: 'business_pro_yearly', chaveCakto: 'empresarial_pro_anual', nomeCompleto: 'PRO Empresarial - Anual', periodo: 'yearly', preco: 770, checkoutUrl: 'https://pay.cakto.com.br/36ffsgo_590699', equivalente: 'empresa_pro_yearly' },
  { id: 'business_enterprise_monthly', chaveCakto: 'empresarial_enterprise_mensal', nomeCompleto: 'Super Company - Mensal', periodo: 'monthly', preco: 147, checkoutUrl: 'https://pay.cakto.com.br/3ei5eox_590705', equivalente: 'empresa_pro_monthly' },
  { id: 'business_enterprise_yearly', chaveCakto: 'empresarial_enterprise_anual', nomeCompleto: 'Super Company - Anual', periodo: 'yearly', preco: 1170, checkoutUrl: 'https://pay.cakto.com.br/t2cpi2a_590702', equivalente: 'empresa_pro_yearly' },
];

const LEGADOS: Plano[] = DEFINICOES_LEGADAS.map((d) => {
  const novo = NOVOS.find((p) => p.id === d.equivalente);
  if (!novo) throw new Error(`Plano equivalente inexistente: ${d.equivalente}`);
  return plano({
    id: d.id, chaveCakto: d.chaveCakto, familia: novo.familia, nome: novo.nome, nomeCompleto: d.nomeCompleto, tipo: novo.tipo,
    periodo: d.periodo, duracaoDias: DURACAO_DIAS[d.periodo], preco: d.preco, checkoutUrl: d.checkoutUrl,
    limites: { ...novo.limites }, recursos: Array.from(new Set([...novo.recursos, ...(d.recursosExtras ?? [])])),
    legado: true, equivalente: novo.id,
  });
});

/** Os 12 planos novos seguidos dos 10 antigos (reconhecidos, mas fora da venda). */
export const PLANOS: readonly Plano[] = [...NOVOS, ...LEGADOS];
export const PLANOS_A_VENDA: readonly Plano[] = NOVOS;

// ---------------------------------------------------------------------------------------------
// Cards da tela de planos
// ---------------------------------------------------------------------------------------------

function itensDaFamilia(d: DefinicaoFamilia): { nome: string; valor: string }[] {
  const itens = [{ nome: 'Perfis pessoais', valor: String(d.pessoais) }];
  if (d.empresas > 0) itens.push({ nome: 'Empresas', valor: String(d.empresas) });
  itens.push(
    { nome: 'WhatsApp', valor: 'lance por texto, áudio ou foto' },
    { nome: 'Assistente de IA', valor: 'incluído (uso justo)' },
  );
  if (d.recursos.includes('ia_avancada')) itens.push({ nome: NOMES_DOS_RECURSOS.ia_avancada, valor: 'resumo do mês e insights' });
  if (d.recursos.includes('exportacao_contador')) itens.push({ nome: NOMES_DOS_RECURSOS.exportacao_contador, valor: 'planilha do mês + PDF da DRE' });
  return itens;
}

export const FAMILIAS: readonly FamiliaPlano[] = DEFINICOES.map((d) => ({
  id: d.id, tipo: d.tipo, titulo: d.nome, descricao: d.descricao, selo: d.selo, destaque: d.destaque, itens: itensDaFamilia(d),
}));

/**
 * Títulos das famílias à venda cuja definição inclui o recurso, na ordem do catálogo. `tipo` é o da assinatura atual:
 * quem assina empresa só vê planos de empresa (ir para um pessoal perderia o perfil da empresa).
 */
export function familiasComRecurso(recurso: Recurso, tipo?: TipoPlano): string[] {
  return DEFINICOES
    .filter((d) => d.recursos.includes(recurso) && (tipo !== 'business' || d.tipo === 'business'))
    .map((d) => d.nome);
}

const POR_ID = new Map(PLANOS.map((p) => [p.id, p]));
const POR_CHAVE_CAKTO = new Map(PLANOS.map((p) => [p.chaveCakto, p]));
const POR_NOME_COMPLETO = new Map(PLANOS.map((p) => [p.nomeCompleto.toLowerCase(), p]));

export function planoPorId(id: string | null | undefined): Plano | null {
  return (id && POR_ID.get(id)) || null;
}

export function planoPorChaveCakto(chave: string | null | undefined): Plano | null {
  return (chave && POR_CHAVE_CAKTO.get(chave)) || null;
}

/** Busca pelo plan_name exato gravado pelo webhook (compatibilidade com registros sem plan_id). */
export function planoPorNomeCompleto(nome: string | null | undefined): Plano | null {
  return (nome && POR_NOME_COMPLETO.get(nome.trim().toLowerCase())) || null;
}

/** Plano à venda de uma família num período (os antigos não entram: ficam fora da tela de planos). */
export function planoDaFamilia(familia: string, periodo: PeriodoPlano): Plano | null {
  return PLANOS_A_VENDA.find((p) => p.familia === familia && p.periodo === periodo) ?? null;
}

/** Percentual (inteiro) de desconto do período contra `meses` × o mensal da família. 0 no mensal e nos planos antigos. */
export function economiaDoPeriodo(plano: Plano): number {
  if (plano.legado) return 0;
  const meses = PERIODOS.find((p) => p.id === plano.periodo)?.meses ?? 1;
  const mensal = planoDaFamilia(plano.familia, 'monthly');
  if (!mensal || meses <= 1) return 0;
  return Math.round((1 - plano.preco / (meses * mensal.preco)) * 100);
}

/** Palavras de um texto sem acentos e em minúsculas ("PRO Empresarial - Anual" → pro, empresarial, anual). */
function palavrasDe(texto: string): Set<string> {
  return new Set(
    texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean),
  );
}

/**
 * Plano NOVO pelo nome, por palavras inteiras (nome de produto da Cakto, plan_name sem correspondência exata).
 * Empresarial por "empresa/empresarial/business/company/pj" (ou super/enterprise); topo da família por
 * "pro/plus/mais/super/enterprise"; período trimestral por "trimestral/trimestre/quarterly" e anual por
 * "anual/annual/yearly/ano". Sem nenhuma palavra de tipo ou de nível, não chuta.
 */
export function planoPorNomeAproximado(texto: string | null | undefined): Plano | null {
  if (!texto) return null;
  const palavras = palavrasDe(texto);
  const tem = (...ps: string[]) => ps.some((p) => palavras.has(p));
  const topo = tem('pro', 'plus', 'mais', 'super', 'enterprise');
  const empresarial = tem('empresarial', 'business', 'empresa', 'empresas', 'company', 'pj', 'super', 'enterprise');
  if (!topo && !empresarial && !tem('pessoal', 'personal')) return null;
  const familia: FamiliaId = empresarial ? (topo ? 'empresa_pro' : 'empresa') : topo ? 'pessoal_plus' : 'pessoal';
  const periodo: PeriodoPlano = tem('trimestral', 'trimestre', 'trimestrais', 'quarterly')
    ? 'quarterly'
    : tem('anual', 'annual', 'yearly', 'ano', 'anuais') ? 'yearly' : 'monthly';
  return planoDaFamilia(familia, periodo);
}

/** "A, B e C" */
export function listaEmPortugues(itens: string[]): string {
  return itens.length <= 1 ? itens.join('') : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
}

/** Nome exibido ao usuário, com período: "Pessoal Plus (trimestral)". */
export function nomeComercial(plano: Plano): string {
  return `${plano.nome} (${NOME_DO_PERIODO[plano.periodo].toLowerCase()})`;
}

const UNIDADE_DO_PERIODO: Record<PeriodoPlano, string> = { monthly: 'mês', quarterly: 'trimestre', yearly: 'ano' };

/** Uma linha por família à venda com preços e limite de perfis/empresas (texto para os assistentes de suporte). */
export function resumoDosPlanos(formatarPreco: (valor: number) => string): string {
  return FAMILIAS.map((familia) => {
    const planos = PLANOS_A_VENDA.filter((p) => p.familia === familia.id);
    const precos = planos.map((p) => `${formatarPreco(p.preco)}/${UNIDADE_DO_PERIODO[p.periodo]}`).join(' ou ');
    const { max_perfis_pessoais: pessoais, max_empresas: empresas } = planos[0].limites;
    const limites = empresas > 0 ? `perfis pessoais: ${pessoais}; empresas: ${empresas}` : `perfis pessoais: ${pessoais}`;
    return `- ${familia.titulo} (${familia.descricao}): ${precos}; ${limites}`;
  }).join('\n');
}
