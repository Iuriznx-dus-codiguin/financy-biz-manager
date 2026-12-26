// Resumo do mês com IA (cartão do Início; ResumoDoMes.tsx).
// Contrato mantido: corpo { dashboardId, dashboardType, timeFilter, forceRefresh, mes? } → { insights, metrics, fromCache }.
// Exige assinatura ativa e o recurso `ia_avancada` (402/403 antes de ler qualquer dado) e posse do dashboard. O modo
// vem de user_dashboards.type; `dashboardType` continua aceito, mas não decide nada. Os números (`metrics`) são os das
// telas (resumoIA.ts). Só as chamadas à IA (não as respostas do cache) contam no limite diário 'ai_insights'.
import { consumirLimite, exigirRecurso } from '../_shared/acesso.ts';
import { usuarioDaRequisicao } from '../_shared/auth.ts';
import { dadosParaIA, perfilDoUsuario } from '../_shared/consultasIA.ts';
import { type DataISO, hojeISO, inicioDoMes, somarMeses } from '../_shared/datas.ts';
import { json, lerJson, requisicaoInvalida, servir } from '../_shared/http.ts';
import { chamarIA } from '../_shared/ia.ts';
import { resumoParaIA, textoDoResumoParaIA } from '../_shared/resumoIA.ts';
import { clienteServico } from '../_shared/supabase.ts';

const LIMITE_DIARIO_IA = 40;
const TIPOS_INSIGHT = ['alerta', 'sucesso', 'dica', 'info'] as const;

interface Insight {
  tipo: (typeof TIPOS_INSIGHT)[number];
  titulo: string;
  descricao: string;
  acao: string;
}

interface Corpo {
  dashboardId?: unknown;
  dashboardType?: unknown;
  timeFilter?: unknown;
  forceRefresh?: unknown;
  mes?: unknown;
}

// Hash simples para detectar mudança nos dados.
function hashSimples(texto: string): string {
  let hash = 0;
  for (let i = 0; i < texto.length; i++) {
    hash = (hash << 5) - hash + texto.charCodeAt(i);
    hash |= 0;
  }
  return hash.toString(36);
}

/** `mes` (AAAA-MM-01) do corpo; sem ele, o filtro antigo: `mes-passado` é o mês anterior, o resto é o atual. */
function mesDoPedido(corpo: Corpo, hoje: DataISO): DataISO {
  if (typeof corpo.mes === 'string' && /^\d{4}-(0[1-9]|1[0-2])-01$/.test(corpo.mes)) return corpo.mes;
  const atual = inicioDoMes(hoje);
  return corpo.timeFilter === 'mes-passado' ? somarMeses(atual, -1) : atual;
}

function insightsValidos(bruto: unknown): Insight[] {
  const lista = (bruto as { insights?: unknown })?.insights;
  if (!Array.isArray(lista)) return [];
  return lista
    .filter((i) => i && typeof i === 'object')
    .map((i) => ({
      tipo: (TIPOS_INSIGHT as readonly string[]).includes(i.tipo) ? i.tipo : 'info',
      titulo: String(i.titulo ?? '').slice(0, 80),
      descricao: String(i.descricao ?? '').slice(0, 400),
      acao: String(i.acao ?? '').slice(0, 200),
    }))
    .filter((i) => i.titulo && i.descricao)
    .slice(0, 6);
}

const FERRAMENTA = {
  type: 'function',
  function: {
    name: 'generate_insights',
    description: 'Gerar insights financeiros',
    parameters: {
      type: 'object',
      properties: {
        insights: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              tipo: { type: 'string', enum: [...TIPOS_INSIGHT] },
              titulo: { type: 'string' },
              descricao: { type: 'string' },
              acao: { type: 'string' },
            },
            required: ['tipo', 'titulo', 'descricao', 'acao'],
            additionalProperties: false,
          },
        },
      },
      required: ['insights'],
      additionalProperties: false,
    },
  },
};

const FORMATO = '{"insights":[{"tipo":"alerta|sucesso|dica|info","titulo":"max 5 palavras","descricao":"max 2 frases","acao":"max 1 frase"}]}';
const REGRAS = `Gere de 3 a 4 itens curtos em português do Brasil. JSON: ${FORMATO}. Use só os números do resumo: não invente nem calcule número que não esteja nele. Valor "—" não tem base: não o trate como zero. Com poucos dados, dê dicas práticas para começar.`;
const PROMPT_PESSOAL = `Você é o consultor de finanças pessoais da Financy. Fale sobre o que sobrou no mês, o orçamento, as faturas dos cartões e os objetivos. ${REGRAS}`;
const PROMPT_EMPRESARIAL = `Você é o consultor de pequena empresa da Financy. Fale sobre o lucro e a margem da DRE, o caixa, o que há a receber e o que há a pagar. ${REGRAS}`;

servir('ai-financial-insights', async (req) => {
  if (req.method !== 'POST') throw requisicaoInvalida('Método não suportado');
  const usuario = await usuarioDaRequisicao(req);
  const corpo = await lerJson<Corpo>(req);
  const supabase = clienteServico();
  const pedido = typeof corpo.dashboardId === 'string' && corpo.dashboardId ? corpo.dashboardId : null;

  // Antes de dados, cache e limite: plano sem o recurso não lê nada, não chama a IA e não gasta a cota do dia.
  await exigirRecurso(supabase, usuario.id, 'ia_avancada');
  // Confere o dono do dashboard informado (403) ou usa o principal.
  const { dashboardId, modo } = await perfilDoUsuario(supabase, usuario.id, pedido);
  const pessoal = modo === 'personal';

  const hoje = hojeISO();
  const mes = mesDoPedido(corpo, hoje);
  const metrics = resumoParaIA(await dadosParaIA(supabase, usuario.id, dashboardId, modo, mes, hoje));
  const chave = `resumo_${dashboardId}_${mes}_${hashSimples(JSON.stringify(metrics))}`;

  if (corpo.forceRefresh !== true) {
    const { data: cache } = await supabase
      .from('query_cache')
      .select('cached_data')
      .eq('user_id', usuario.id)
      .eq('query_key', chave)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();
    const emCache = insightsValidos(cache?.cached_data);
    if (emCache.length) return json(req, { insights: emCache, metrics, fromCache: true });
  }

  await consumirLimite(supabase, usuario.id, 'ai_insights', LIMITE_DIARIO_IA, 1440);

  const escolha = await chamarIA({
    messages: [
      { role: 'system', content: pessoal ? PROMPT_PESSOAL : PROMPT_EMPRESARIAL },
      { role: 'user', content: textoDoResumoParaIA(metrics) },
    ],
    tools: [FERRAMENTA],
    tool_choice: { type: 'function', function: { name: 'generate_insights' } },
    temperature: 0.5,
    max_tokens: 800,
  });

  let insights: Insight[] = [];
  const chamada = escolha.message?.tool_calls?.[0];
  if (chamada) {
    try {
      insights = insightsValidos(JSON.parse(chamada.function.arguments));
    } catch {
      insights = [];
    }
  }
  if (!insights.length) {
    insights = [{
      tipo: 'info',
      titulo: pessoal ? 'Comece a registrar' : 'Configure suas finanças',
      descricao: pessoal
        ? 'Registre entradas e gastos para receber análises personalizadas.'
        : 'Adicione receitas e despesas para analisar o desempenho da empresa.',
      acao: pessoal ? 'Registre sua primeira transação' : 'Cadastre seu faturamento',
    }];
  } else {
    await supabase.from('query_cache').upsert(
      { user_id: usuario.id, query_key: chave, cached_data: { insights }, expires_at: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString() },
      { onConflict: 'user_id,query_key' },
    );
  }

  return json(req, { insights, metrics, fromCache: false });
});
