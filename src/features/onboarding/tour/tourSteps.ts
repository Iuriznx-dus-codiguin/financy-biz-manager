import { MENU_CONTA, MENU_POR_MODO, type Modo } from '@/app/rotas';

export type TourPosition = 'top' | 'bottom' | 'left' | 'right' | 'center';

export interface TourStep {
  id: string;
  target: string | null; // CSS selector, ou null para tooltip centralizado
  title: string;
  content: string;
  position: TourPosition;
  badge?: string;
  /** Item do menu de que o passo fala, quando o alvo não é o próprio item (ver doModo). */
  secao?: string;
}

export type TourId =
  | 'general'
  | 'dashboard'
  | 'lancamentos'
  | 'categorias'
  | 'metas'
  | 'relatorios'
  | 'agentes-ia'
  | 'impostos'
  | 'equipe'
  | 'fechamento';

// Tours that should only appear for business-type dashboards. Must mirror the
// menu-level access rules: Equipe e Fechamento são só empresariais, e no pessoal
// /impostos redireciona para Lançamentos.
export const BUSINESS_ONLY_TOURS: TourId[] = ['equipe', 'fechamento', 'impostos'];

// ─────────────────────────────────────────────────────────────────
// General tour — adaptativo (desktop destaca itens da sidebar,
// mobile destaca o botão do menu e elementos do header).
// ─────────────────────────────────────────────────────────────────
const generalDesktop: TourStep[] = [
  {
    id: 'g-welcome',
    target: null,
    title: 'Bem-vindo ao Financy! 👋',
    content:
      'Em 1 minuto vamos te mostrar os principais botões da plataforma e o que cada um faz. Use as setas do teclado ou os botões abaixo para navegar.',
    position: 'center',
  },
  {
    id: 'g-dashboard-selector',
    target: '[data-tutorial="dashboard-selector"]',
    title: '🗂️ Seletor de Dashboards',
    content:
      'Aqui você troca entre seus perfis e empresas — e cria novos. Útil para separar finanças da família, setores do negócio (vendas, transporte, marketing…) ou misturar pessoal e empresarial num só plano.',
    position: 'bottom',
    badge: 'Importante',
  },
  {
    id: 'g-painel',
    target: '[data-tutorial="nav-painel"]',
    title: '🏠 Início',
    content:
      'Seu ponto de partida: lançamento rápido, saldo em contas, faturas, o que vence nos próximos dias e alertas.',
    position: 'right',
  },
  {
    id: 'g-lancamentos',
    target: '[data-tutorial="nav-lancamentos"]',
    title: '💸 Lançamentos',
    content:
      'Entradas e gastos na mesma lista, com filtros, parcelas, recorrência e "marcar como pago". Use o botão de novo lançamento para registrar.',
    position: 'right',
  },
  {
    id: 'g-contas',
    target: '[data-tutorial="nav-contas"]',
    title: '🏦 Contas e cartões',
    content:
      'Cadastre contas e cartões, veja saldos e faturas, transfira entre contas, pague a fatura e importe o extrato do banco.',
    position: 'right',
  },
  {
    id: 'g-metas',
    target: '[data-tutorial="nav-metas"]',
    title: '🎯 Metas',
    content:
      'Defina objetivos com valor alvo e prazo. O progresso é calculado automaticamente.',
    position: 'right',
  },
  {
    id: 'g-relatorios',
    target: '[data-tutorial="nav-relatorios"]',
    title: '📈 Relatórios',
    content:
      'Gráficos, tendências e exportação em PDF/Excel para acompanhar sua evolução.',
    position: 'right',
  },
  {
    id: 'g-ia',
    target: '[data-tutorial="nav-agentes-ia"]',
    title: '🤖 Assistente',
    content:
      'Seu assistente em português. Pergunte "quanto gastei este mês?" ou peça "registra R$150 em alimentação". Ele também substitui o suporte por WhatsApp para dúvidas do dia a dia.',
    position: 'right',
    badge: 'Destaque',
  },
  {
    id: 'g-lancar',
    target: '[data-tutorial="lancar-flutuante"]',
    title: '➕ Lançar em qualquer tela',
    content:
      'O botão "+ Lançar" registra uma entrada ou um gasto: escreva uma frase ("almoço 35 no pix") ou fotografe o comprovante. Você confere antes de salvar.',
    position: 'top',
    badge: 'Dica',
  },
  {
    id: 'g-assinatura',
    target: '[data-tutorial="nav-assinatura"]',
    title: '💎 Assinatura',
    content:
      'Veja seu plano, recursos liberados e faça upgrade para desbloquear múltiplos dashboards e IA avançada.',
    position: 'right',
  },
  {
    id: 'g-config',
    target: '[data-tutorial="nav-configuracoes"]',
    title: '⚙️ Configurações',
    content:
      'Perfil, preferências, categorias personalizadas, notificações e gerenciamento da conta.',
    position: 'right',
  },
  {
    id: 'g-finish',
    target: null,
    title: 'Pronto para começar! 🎉',
    content:
      'Em cada seção um mini-guia aparece na primeira visita. Para rever qualquer tour, clique no ícone de ajuda (?) ao lado do título da página, ou abra a Central de Ajuda.',
    position: 'center',
  },
];

const generalMobile: TourStep[] = [
  {
    id: 'gm-welcome',
    target: null,
    title: 'Bem-vindo ao Financy! 👋',
    content:
      'Vamos te mostrar rapidamente como usar a plataforma no celular. Toque em "Próximo" para começar.',
    position: 'center',
  },
  {
    id: 'gm-menu',
    target: '[data-tutorial="mobile-menu-trigger"]',
    title: '☰ Menu principal',
    content:
      'Toque aqui, ou em "Mais" na barra inferior, para abrir o menu completo. Lá estão Contas e cartões, Assistente, Assinatura, Configurações, Ajuda e Suporte.',
    position: 'bottom',
  },
  {
    id: 'gm-barra',
    target: '[data-tutorial="barra-inferior"]',
    title: '📱 Barra inferior',
    content:
      'Os atalhos principais ficam a um toque. O botão "+ Lançar" registra um gasto ou entrada por texto ou foto, e "Mais" abre o menu completo.',
    position: 'top',
  },
  {
    id: 'gm-theme',
    target: '[data-tutorial="mobile-theme-toggle"]',
    title: '🌗 Tema',
    content:
      'Alterne entre modo claro e escuro com um toque.',
    position: 'bottom',
  },
  {
    id: 'gm-painel-info',
    target: null,
    title: '🏠 Início',
    content:
      'A primeira tela após o login. Mostra o saldo em contas, as faturas, o que vence nos próximos dias e os alertas, e tem a barra para lançar por texto ou foto.',
    position: 'center',
  },
  {
    id: 'gm-fluxo-info',
    target: null,
    title: '💸 Lançamentos',
    content:
      'Na barra inferior você acessa Lançamentos, com entradas e gastos na mesma lista. O botão de novo lançamento registra novas transações.',
    position: 'center',
  },
  {
    id: 'gm-metas-info',
    target: null,
    secao: 'metas',
    title: '🎯 Metas e 📈 Relatórios',
    content:
      'Defina objetivos com prazo e acompanhe o progresso. Os relatórios mostram tendências e podem ser exportados em PDF.',
    position: 'center',
  },
  {
    id: 'gm-ia',
    target: null,
    title: '🤖 Assistente',
    content:
      'No menu acesse "Assistente". Pergunte em português: "quanto gastei este mês?" ou peça "registra R$150 em alimentação". Também é seu canal de suporte do dia a dia.',
    position: 'center',
    badge: 'Destaque',
  },
  {
    id: 'gm-dashboard-selector',
    target: '[data-tutorial="dashboard-selector"]',
    title: '🗂️ Seletor de Dashboards',
    content:
      'Toque aqui para alternar entre perfis e empresas — ou criar novos. Ideal para família, setores do negócio ou misturar pessoal e empresarial.',
    position: 'bottom',
    badge: 'Importante',
  },
  {
    id: 'gm-finish',
    target: null,
    title: 'Pronto! 🎉',
    content:
      'Em cada seção um mini-guia aparece na primeira visita. Para rever um tour, toque no ícone de ajuda (?) ao lado do título da página ou abra a Central de Ajuda.',
    position: 'center',
  },
];

// ─────────────────────────────────────────────────────────────────
// Section tours (compartilhados desktop/mobile; fallback central
// quando o seletor não existe na viewport).
// ─────────────────────────────────────────────────────────────────
const sectionTours: Record<Exclude<TourId, 'general'>, TourStep[]> = {
  dashboard: [
    {
      id: 'dashboard-lancar',
      target: '[data-tutorial="inicio-lancamento-rapido"]',
      title: 'Lance em uma frase',
      content: 'Digite "almoço 35 no pix" ou fotografe o comprovante. A IA monta o lançamento e você confere antes de salvar.',
      position: 'bottom',
    },
    {
      id: 'dashboard-metrics',
      target: '[data-tutorial="metric-cards"]',
      title: 'Seu resumo financeiro',
      content: 'Saldo em contas, faturas abertas e o resultado do mês.',
      position: 'bottom',
    },
    {
      id: 'dashboard-proximas',
      target: '[data-tutorial="proximas-contas"]',
      title: 'Próximas contas',
      content: 'As contas que vencem nos próximos 7 dias. Use "Marcar como pago" para informar a data e a conta.',
      position: 'top',
    },
  ],
  lancamentos: [
    {
      id: 'lancamentos-add',
      target: '[data-tutorial="add-lancamento-btn"]',
      title: 'Registre entradas e gastos',
      content: 'Informe valor, descrição, categoria, data e conta. Em "Mais opções" ficam parcelas, recorrência e competência.',
      position: 'bottom',
    },
    {
      id: 'lancamentos-filter',
      target: '[data-tutorial="filter-lancamentos"]',
      title: 'Filtre a lista',
      content: 'Escolha o mês e filtre por tipo, situação (pendentes e vencidas), conta, categoria ou busca.',
      position: 'bottom',
    },
    {
      id: 'lancamentos-tip',
      target: null,
      title: 'Contas a pagar e a receber',
      content: 'Lançamentos pendentes aparecem com o selo "Pendente" ou "Vencida". Use "Marcar como pago" com a data e a conta.',
      position: 'center',
    },
  ],
  categorias: [
    {
      id: 'categorias-add',
      target: '[data-tutorial="add-categoria-btn"]',
      title: 'Crie categorias',
      content: 'Categorias personalizadas tornam relatórios e IA muito mais úteis.',
      position: 'bottom',
    },
    {
      id: 'categorias-tip',
      target: null,
      title: 'Dica',
      content: 'Edite ou exclua categorias a qualquer momento — as mudanças refletem em todas as transações.',
      position: 'center',
    },
  ],
  metas: [
    {
      id: 'metas-add',
      target: '[data-tutorial="add-meta-btn"]',
      title: 'Defina objetivos',
      content: 'Defina quanto quer juntar e até quando. O progresso avança a cada valor guardado.',
      position: 'bottom',
    },
    {
      id: 'metas-tip',
      target: null,
      title: 'Metas + IA',
      content: 'Pergunte ao assistente: "como estou indo nas minhas metas?" e receba uma análise personalizada.',
      position: 'center',
    },
  ],
  relatorios: [
    {
      id: 'relatorios-charts',
      target: '[data-tutorial="charts"]',
      title: 'Evolução visual',
      content: 'Os gráficos mostram tendências ao longo do tempo. Passe o mouse para ver valores exatos.',
      position: 'top',
    },
    {
      id: 'relatorios-export',
      target: null,
      title: 'Exporte seus dados',
      content: 'Baixe relatórios em PDF ou Excel para contadores, investidores ou arquivo pessoal.',
      position: 'center',
    },
  ],
  'agentes-ia': [
    {
      id: 'ia-input',
      target: '[data-tutorial="ai-input"]',
      title: 'Converse em português',
      content: 'Digite aqui sua pergunta ou comando. Ex.: "Qual meu saldo?", "Registra R$200 de supermercado" ou "Quais meus maiores gastos?".',
      position: 'top',
    },
    {
      id: 'ia-tip',
      target: null,
      title: 'Quanto mais dados, melhor',
      content: 'A IA conhece suas transações — quanto mais você registra, mais precisas as respostas.',
      position: 'center',
    },
  ],
  impostos: [
    {
      id: 'impostos-add',
      target: '[data-tutorial="add-imposto-btn"]',
      title: 'Obrigações fiscais',
      content: 'Registre impostos com vencimento e tipo (DAS, IRPJ, ISS, etc.).',
      position: 'bottom',
    },
    {
      id: 'impostos-tip',
      target: null,
      title: 'Recorrência automática',
      content: 'Impostos mensais recorrentes são gerados automaticamente todo mês.',
      position: 'center',
    },
  ],
  equipe: [
    {
      id: 'equipe-add',
      target: '[data-tutorial="add-membro-btn"]',
      title: 'Cadastre sua equipe',
      content: 'Adicione colaboradores com cargo, salário e periodicidade de pagamento.',
      position: 'bottom',
    },
    {
      id: 'equipe-tip',
      target: null,
      title: 'Custo no painel',
      content: 'O custo total da equipe entra automaticamente nas despesas do dashboard.',
      position: 'center',
    },
  ],
  fechamento: [
    {
      id: 'fechamento-tip',
      target: null,
      title: 'Fechamento do período',
      content: 'Visualize receitas, despesas e impostos do mês em uma única tela e exporte para o contador.',
      position: 'center',
    },
  ],
};

export interface TourContext {
  hasAdvancedIA?: boolean;
  hasBasicIA?: boolean;
  hasMultiDashboard?: boolean;
  /** Perfil atual: o tour geral não fala de itens fora do menu dele. */
  modo?: Modo;
}

/** Tira os passos sobre itens que o menu do modo não tem. */
function doModo(steps: TourStep[], modo?: Modo): TourStep[] {
  if (!modo) return steps;
  const noMenu = new Set([...MENU_POR_MODO[modo], ...MENU_CONTA]);
  return steps.filter((s) => {
    const secao = s.secao ?? s.target?.match(/"nav-([a-z-]+)"/)?.[1];
    return !secao || noMenu.has(secao);
  });
}

function applyContext(steps: TourStep[], ctx?: TourContext): TourStep[] {
  if (!ctx) return steps;
  return steps.map((s) => {
    // IA step: marca como recurso de upgrade quando o plano não inclui IA avançada
    if ((s.id === 'g-ia' || s.id === 'gm-ia') && ctx.hasAdvancedIA === false) {
      const upgradeNote = ctx.hasBasicIA
        ? ' (a versão avançada com análises preditivas é um recurso do plano Pro ou superior).'
        : ' (disponível em qualquer plano pago — faça upgrade para liberar).';
      return {
        ...s,
        badge: 'Upgrade',
        content: s.content.replace(/\.$/, '') + upgradeNote,
      };
    }
    // Assinatura: tom neutro já é adequado
    return s;
  });
}

export function getTourSteps(tourId: TourId, isMobile = false, ctx?: TourContext): TourStep[] {
  const base = tourId === 'general'
    ? doModo(isMobile ? generalMobile : generalDesktop, ctx?.modo)
    : (sectionTours[tourId] || []);
  return applyContext(base, ctx);
}
