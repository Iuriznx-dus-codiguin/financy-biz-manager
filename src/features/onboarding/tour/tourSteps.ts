import { BARRA_INFERIOR, MENU_ITEMS, MENU_POR_MODO, rotuloDoMenu, type Modo } from '@/app/rotas';
import type { TipoPlano } from '@/features/assinatura/regras';
import { planosComRecurso } from '@/features/ia/resumoDoMes';

export type TourPosition = 'top' | 'bottom' | 'left' | 'right' | 'center';

export interface TourStep {
  id: string;
  target: string | null; // CSS selector, ou null para tooltip centralizado
  title: string;
  content: string;
  position: TourPosition;
  badge?: string;
  /** Item do menu de que o passo fala, quando o alvo não é o próprio item (no celular o menu está fechado). */
  secao?: string;
}

export type TourId =
  | 'general'
  | 'dashboard'
  | 'lancamentos'
  | 'contas'
  | 'orcamento'
  | 'metas'
  | 'relatorios'
  | 'fluxo-caixa'
  | 'dre'
  | 'impostos'
  | 'cadastros'
  | 'categorias'
  | 'agentes-ia';

// Tours de um modo só. Precisam acompanhar o menu (rotas.ts): no outro modo a tela não existe ou é outra.
export const BUSINESS_ONLY_TOURS: TourId[] = ['fluxo-caixa', 'dre', 'impostos', 'cadastros'];
export const PERSONAL_ONLY_TOURS: TourId[] = ['orcamento', 'metas', 'relatorios'];

const ancora = (nome: string) => `[data-tutorial="${nome}"]`;

/** Passo de tour de seção; sem âncora, o balão fica no centro. */
const passo = (id: string, alvo: string | null, title: string, content: string, position: TourPosition = 'bottom'): TourStep => ({
  id,
  target: alvo ? ancora(alvo) : null,
  title,
  content,
  position: alvo ? position : 'center',
});

// ─────────────────────────────────────────────────────────────────
// Tour geral. Pode começar em qualquer página (botão da Ajuda ou após o onboarding), então só aponta para o
// que o shell mostra em todas: a barra lateral e o "+ Lançar" no desktop; cabeçalho e barra inferior no celular.
// ─────────────────────────────────────────────────────────────────
interface TextoDoItem {
  emoji: string;
  content: string;
  badge?: string;
}

const textoDoItem = (id: string, modo: Modo): TextoDoItem => {
  const pessoal = modo === 'personal';
  const textos: Record<string, TextoDoItem> = {
    painel: {
      emoji: '🏠',
      content: pessoal
        ? 'Lançamento rápido, o que sobrou no mês, orçamento e próximas contas em uma só tela.'
        : 'Caixa, a receber e a pagar, lucro da DRE, fluxo projetado e vencimentos em uma só tela.',
    },
    lancamentos: { emoji: '💸', content: 'Entradas e gastos na mesma lista, com filtros, parcelas e recorrência.' },
    contas: { emoji: '🏦', content: 'Veja saldos e faturas, transfira entre contas, pague o cartão e importe o extrato.' },
    orcamento: { emoji: '🧮', content: 'Defina quanto quer gastar por categoria no mês e acompanhe o que já foi.' },
    metas: { emoji: '🎯', content: 'Crie um objetivo com valor e prazo e registre o que você guardar.' },
    relatorios: { emoji: '📈', content: 'Gráficos da sua evolução, com exportação para PDF ou planilha.' },
    'fluxo-caixa': { emoji: '🌊', content: 'O que entrou, o que saiu e a projeção de 30, 60 e 90 dias.' },
    dre: { emoji: '📊', content: 'O resultado do mês por competência, com comparação entre meses.' },
    impostos: { emoji: '🧾', content: 'Informe o perfil fiscal e use as ferramentas do seu regime. Os valores são estimativas.' },
    cadastros: { emoji: '🗂️', content: 'Clientes, fornecedores e as pessoas da folha de pagamento.' },
    'agentes-ia': {
      emoji: '🤖',
      content: 'Pergunte em português sobre seu dinheiro ou peça para registrar um gasto.',
      badge: 'Destaque',
    },
    assinatura: { emoji: '💎', content: 'Veja seu plano, o que ele libera e troque quando quiser.' },
    configuracoes: { emoji: '⚙️', content: 'Dados da conta, preferências e categorias personalizadas.' },
  };
  return textos[id];
};

/** Um passo por item do menu; no desktop aponta para ele, no celular (menu fechado) fica no centro. */
function passoDoItem(secao: string, modo: Modo, mobile: boolean): TourStep {
  const item = MENU_ITEMS.find((i) => i.id === secao)!;
  const { emoji, content, badge } = textoDoItem(secao, modo);
  const base = {
    id: `${mobile ? 'gm' : 'g'}-${secao === 'agentes-ia' ? 'ia' : secao === 'configuracoes' ? 'config' : secao}`,
    title: `${emoji} ${rotuloDoMenu(item, modo)}`,
    content,
    badge,
  };
  return mobile
    ? { ...base, secao, target: null, position: 'center' }
    : { ...base, target: ancora(`nav-${secao}`), position: 'right' };
}

const nomesDoMenu = (ids: string[], modo: Modo): string => {
  const nomes = ids.map((id) => rotuloDoMenu(MENU_ITEMS.find((i) => i.id === id)!, modo));
  return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
};

function tourGeral(mobile: boolean, modo: Modo): TourStep[] {
  const p = mobile ? 'gm' : 'g';
  const item = (secao: string) => passoDoItem(secao, modo, mobile);
  const boasVindas = passo(
    `${p}-welcome`, null, 'Bem-vindo ao Financy! 👋',
    'Vamos mostrar rapidamente onde fica cada coisa. Use os botões abaixo para avançar.',
  );
  const atalhos: TourStep[] = mobile
    ? [
        passo('gm-menu', 'mobile-menu-trigger', '☰ Menu principal', 'Abre o menu completo, com todas as telas e a sua conta.'),
        passo(
          'gm-barra', 'barra-inferior', '📱 Barra inferior',
          `Atalhos para ${nomesDoMenu(BARRA_INFERIOR[modo], modo)}. "+ Lançar" registra por texto ou foto, e "Mais" abre o menu.`,
          'top',
        ),
        passo('gm-tema', 'mobile-theme-toggle', '🌗 Tema', 'Alterne entre o modo claro e o escuro.'),
      ]
    : [];
  // O seletor só existe no Início: sem alvo, para o passo valer em qualquer página.
  const perfil = passo(
    `${p}-perfil`, null, '🔀 Seletor de perfil',
    'No topo do Início você troca entre perfis pessoais e empresas. O menu acompanha o perfil escolhido.',
  );
  const lancar: TourStep[] = mobile
    ? []
    : [passo(
        'g-lancar', 'lancar-flutuante', '➕ Lançar',
        'O botão "+ Lançar" registra uma entrada ou um gasto por frase ou foto. Você confere antes de salvar.',
        'top',
      )];
  const fim = passo(
    `${p}-finish`, null, 'Pronto para começar! 🎉',
    'Para rever um tour, use o ícone de ajuda ao lado do título da tela. O tour geral fica na Central de Ajuda.',
  );
  return [
    boasVindas,
    ...atalhos,
    perfil,
    ...MENU_POR_MODO[modo].map(item),
    ...lancar,
    item('assinatura'),
    item('configuracoes'),
    fim,
  ];
}

// ─────────────────────────────────────────────────────────────────
// Tours de seção (iguais no desktop e no celular; se a âncora não está na tela, o balão fica no centro).
// ─────────────────────────────────────────────────────────────────
type SecaoId = Exclude<TourId, 'general'>;

/** Onde mora cada âncora usada nos tours de seção (conferido em tourSteps.test.ts). */
export const ANCORAS_DO_TOUR: Record<SecaoId, { arquivo: string; ancoras: string[] }> = {
  dashboard: {
    arquivo: 'src/features/inicio/InicioPage.tsx',
    ancoras: ['inicio-lancamento-rapido', 'metric-cards', 'proximas-contas', 'inicio-fluxo', 'inicio-vencimentos'],
  },
  lancamentos: { arquivo: 'src/features/lancamentos/LancamentosPage.tsx', ancoras: ['add-lancamento-btn', 'filter-lancamentos'] },
  contas: { arquivo: 'src/features/contas/ContasPage.tsx', ancoras: ['contas-saldo', 'contas-acoes'] },
  orcamento: { arquivo: 'src/features/orcamento/OrcamentoPage.tsx', ancoras: ['orcamento-mes', 'orcamento-acoes'] },
  metas: { arquivo: 'src/features/metas/ObjetivosPage.tsx', ancoras: ['add-meta-btn'] },
  relatorios: { arquivo: 'src/features/relatorios/RelatoriosPessoais.tsx', ancoras: ['charts'] },
  'fluxo-caixa': { arquivo: 'src/features/fluxo/FluxoDeCaixaPage.tsx', ancoras: ['fluxo-abas', 'fluxo-exportar'] },
  dre: { arquivo: 'src/features/dre/DrePage.tsx', ancoras: ['dre-comparar', 'dre-tabela', 'dre-pacote'] },
  impostos: { arquivo: 'src/features/impostos/ImpostosEmpresariais.tsx', ancoras: ['impostos-perfil', 'impostos-ferramentas'] },
  cadastros: { arquivo: 'src/features/cadastros/CadastrosPage.tsx', ancoras: ['cadastros-abas'] },
  categorias: { arquivo: 'src/features/categorias/Categorias.tsx', ancoras: ['add-categoria-btn'] },
  'agentes-ia': { arquivo: 'src/features/ia/FinancyAIChat.tsx', ancoras: ['ai-input'] },
};

const inicio: Record<Modo, TourStep[]> = {
  personal: [
    passo('dashboard-lancar', 'inicio-lancamento-rapido', 'Lance em uma frase', 'Digite "almoço 35 no pix" ou fotografe o comprovante. Você confere antes de salvar.'),
    passo('dashboard-metrics', 'metric-cards', 'Seu resumo do mês', 'Saldo em contas, faturas abertas e "Sobrou no mês".'),
    passo('dashboard-proximas', 'proximas-contas', 'Próximas contas', 'O que vence nos próximos 7 dias. Use "Marcar como pago" para dar baixa.', 'top'),
  ],
  business: [
    passo('dashboard-metrics', 'metric-cards', 'Caixa, prazos e lucro', 'Saldo em caixa, a receber e a pagar em 30 dias. O lucro do mês vem da DRE, por competência.'),
    passo('dashboard-fluxo', 'inicio-fluxo', 'Fluxo projetado', 'O saldo projetado para os próximos 90 dias, com aviso se o caixa ficar negativo.', 'top'),
    passo('dashboard-vencimentos', 'inicio-vencimentos', 'Vencimentos', 'Atrasados e o que há para pagar e receber nos próximos 7 dias.', 'top'),
  ],
};

const secoes: Record<Exclude<SecaoId, 'dashboard'>, TourStep[]> = {
  lancamentos: [
    passo('lancamentos-add', 'add-lancamento-btn', 'Registre entradas e gastos', 'Informe valor, descrição, categoria, data e conta. Em "Mais opções" ficam parcelas, recorrência e competência.'),
    passo('lancamentos-filter', 'filter-lancamentos', 'Filtre a lista', 'Escolha o mês e filtre por tipo, situação, conta, categoria ou busca.'),
    passo('lancamentos-pendentes', null, 'Contas a pagar e receber', 'Lançamentos em aberto aparecem como "Pendente" ou "Vencida". Use "Marcar como pago" com a data e a conta.'),
  ],
  contas: [
    passo('contas-saldo', 'contas-saldo', 'Saldo disponível', 'A soma das contas ativas, sem contar cartões.'),
    passo('contas-acoes', 'contas-acoes', 'Movimente suas contas', 'Crie contas e cartões, transfira, pague a fatura e importe o extrato do banco.'),
  ],
  orcamento: [
    passo('orcamento-acoes', 'orcamento-acoes', 'Defina seus limites', 'Escolha um limite por categoria ou parta de uma sugestão do seu histórico.'),
    passo('orcamento-mes', 'orcamento-mes', 'Acompanhe por mês', 'Troque o mês para comparar o gasto com os limites atuais.'),
  ],
  metas: [
    passo('metas-add', 'add-meta-btn', 'Crie um objetivo', 'Defina quanto quer juntar e até quando. O progresso avança a cada valor guardado.'),
    passo('metas-ia', null, 'Objetivos e assistente', 'Pergunte no Assistente de IA como estão os seus objetivos.'),
  ],
  relatorios: [
    passo('relatorios-charts', 'charts', 'Evolução visual', 'Os gráficos mostram a tendência ao longo do tempo.', 'top'),
    passo('relatorios-export', null, 'Exporte seus dados', 'Baixe o relatório em PDF ou planilha.'),
  ],
  'fluxo-caixa': [
    passo('fluxo-abas', 'fluxo-abas', 'Três visões do caixa', 'Diário e Mensal mostram o realizado e o previsto. Projeção estima 30, 60 e 90 dias.'),
    passo('fluxo-exportar', 'fluxo-exportar', 'Exporte o fluxo', 'Baixe a visão aberta em PDF ou planilha.'),
  ],
  dre: [
    passo('dre-comparar', 'dre-comparar', 'Compare os meses', 'Veja só o mês ou lado a lado com os anteriores.'),
    passo('dre-tabela', 'dre-tabela', 'Resultado por competência', 'Abra uma linha para ver os lançamentos que a formam, incluindo os pendentes.', 'top'),
    passo('dre-pacote', 'dre-pacote', 'Pacote do contador', `Reúne os dados do mês para o seu contador. Disponível em: ${planosComRecurso('exportacao_contador').join(' e ')}.`),
  ],
  impostos: [
    passo('impostos-perfil', 'impostos-perfil', 'Perfil fiscal', 'Informe o regime da empresa para ver as ferramentas certas.'),
    passo('impostos-ferramentas', 'impostos-ferramentas', 'Ferramentas do regime', 'Calendário fiscal e outros cálculos conforme o seu regime.', 'top'),
    passo('impostos-estimativa', null, 'Selo de estimativa', 'Valores marcados como estimativa não substituem a apuração oficial. Confirme com o contador.'),
  ],
  cadastros: [
    passo('cadastros-abas', 'cadastros-abas', 'Contatos e folha', 'Cadastre clientes e fornecedores em uma aba e as pessoas da folha na outra.'),
    passo('cadastros-uso', null, 'Use nos lançamentos', 'Escolha o cliente ou fornecedor ao lançar para saber de quem é cada valor.'),
  ],
  categorias: [
    passo('categorias-add', 'add-categoria-btn', 'Crie categorias', 'Categorias suas deixam os relatórios e o assistente mais úteis.'),
    passo('categorias-tip', null, 'Ajuste quando quiser', 'Edite ou exclua uma categoria a qualquer momento.'),
  ],
  'agentes-ia': [
    passo('ia-input', 'ai-input', 'Converse em português', 'Digite uma pergunta ou um pedido, como "registra R$200 de mercado".', 'top'),
    passo('ia-tip', null, 'Quanto mais dados, melhor', 'As respostas usam os seus lançamentos. Quanto mais você registra, mais precisas elas ficam.'),
  ],
};

export interface TourContext {
  hasAdvancedIA?: boolean;
  hasBasicIA?: boolean;
  hasMultiDashboard?: boolean;
  /** Perfil atual: escolhe o menu do tour geral e os tours de cada modo. */
  modo?: Modo;
  /** Tipo do plano assinado: decide quais planos a nota de upgrade oferece. Sem assinatura, fica ausente. */
  tipoDoPlano?: TipoPlano;
}

function applyContext(steps: TourStep[], ctx?: TourContext): TourStep[] {
  if (ctx?.hasAdvancedIA !== false) return steps;
  const nota = `O resumo do mês com IA faz parte dos planos ${planosComRecurso('ia_avancada', ctx.tipoDoPlano).join(' e ')}.`;
  return steps.map((s) => (s.id === 'g-ia' || s.id === 'gm-ia'
    ? { ...s, badge: 'Upgrade', content: `${s.content} ${nota}` }
    : s));
}

export function getTourSteps(tourId: TourId, isMobile = false, ctx?: TourContext): TourStep[] {
  // Sem perfil carregado, o menu completo (empresarial), como em itensDoMenu.
  if (tourId === 'general') return applyContext(tourGeral(isMobile, ctx?.modo ?? 'business'), ctx);
  if (ctx?.modo === 'personal' && BUSINESS_ONLY_TOURS.includes(tourId)) return [];
  if (ctx?.modo === 'business' && PERSONAL_ONLY_TOURS.includes(tourId)) return [];
  if (tourId === 'dashboard') return inicio[ctx?.modo ?? 'personal'];
  return secoes[tourId] ?? [];
}
