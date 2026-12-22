// Lançamento rápido: transforma uma frase ou a foto de um comprovante em um RASCUNHO de lançamento.
// Nada é gravado aqui; o app abre o formulário preenchido para o usuário confirmar.
// Corpo: { dashboard_id, texto?, imagem? (data URL image/*, até 4 MB) } → { rascunho }.
// Exige assinatura ativa e posse do dashboard; usa o LOVABLE_API_KEY já existente (ver _shared/ia.ts).
import { consumirLimite, exigirAssinaturaAtiva, exigirDonoDoDashboard } from '../_shared/acesso.ts';
import { usuarioDaRequisicao } from '../_shared/auth.ts';
import { hojeISO } from '../_shared/datas.ts';
import { ErroHttp, json, lerJson, requisicaoInvalida, servir } from '../_shared/http.ts';
import { chamarIA, type ParteConteudo } from '../_shared/ia.ts';
import { log } from '../_shared/logger.ts';
import {
  ESQUEMA_RASCUNHO, EntradaInvalida, NOME_FERRAMENTA, promptDoSistema, rascunhoDaResposta, validarEntrada,
  type ContaDoRascunho,
} from '../_shared/rascunho.ts';
import { clienteDoUsuario, clienteServico } from '../_shared/supabase.ts';

const LIMITE_DIARIO = 60;

interface Corpo {
  dashboard_id?: unknown;
  texto?: unknown;
  imagem?: unknown;
}

servir('interpretar-lancamento', async (req) => {
  if (req.method !== 'POST') throw requisicaoInvalida('Método não suportado');
  const usuario = await usuarioDaRequisicao(req);
  const corpo = await lerJson<Corpo>(req);
  const dashboardId = typeof corpo.dashboard_id === 'string' ? corpo.dashboard_id : '';
  if (!dashboardId) throw requisicaoInvalida('Informe o perfil (dashboard_id).');
  let entrada;
  try {
    entrada = validarEntrada(corpo);
  } catch (erro) {
    if (erro instanceof EntradaInvalida) throw requisicaoInvalida(erro.message);
    throw erro;
  }

  const supabase = clienteServico();
  await exigirAssinaturaAtiva(supabase, usuario.id);
  await exigirDonoDoDashboard(supabase, usuario.id, dashboardId);
  await consumirLimite(supabase, usuario.id, 'interpretar_lancamento', LIMITE_DIARIO, 1440);

  // Leituras com o JWT do usuário: a RLS é uma segunda camada além da checagem de posse acima.
  const doUsuario = clienteDoUsuario(req);
  const [dashboard, contasRes] = await Promise.all([
    doUsuario.from('user_dashboards').select('type').eq('id', dashboardId).maybeSingle(),
    doUsuario.from('contas_financeiras').select('id, nome, tipo').eq('dashboard_id', dashboardId).eq('arquivada', false),
  ]);
  const perfil = dashboard.data?.type === 'business' ? 'business' : 'personal';
  // Sem a tabela de contas (migração pendente) o rascunho sai sem conta.
  const contas = ((contasRes.error ? [] : contasRes.data) ?? []) as ContaDoRascunho[];
  const ctx = { hoje: hojeISO(), perfil, contas, texto: entrada.texto ?? undefined } as const;

  const partes: ParteConteudo[] = [];
  partes.push({ type: 'text', text: entrada.texto ?? 'Interprete o comprovante da imagem.' });
  if (entrada.imagem) partes.push({ type: 'image_url', image_url: { url: entrada.imagem } });

  const escolha = await chamarIA({
    messages: [
      { role: 'system', content: promptDoSistema(ctx) },
      { role: 'user', content: partes },
    ],
    tools: [{
      type: 'function',
      function: { name: NOME_FERRAMENTA, description: 'Registrar o rascunho do lançamento', parameters: ESQUEMA_RASCUNHO },
    }],
    tool_choice: { type: 'function', function: { name: NOME_FERRAMENTA } },
    temperature: 0.1,
    max_tokens: 400,
  });

  const rascunho = rascunhoDaResposta(escolha, ctx);
  if (!rascunho) {
    log('warn', 'interpretar_lancamento.sem_rascunho', { usuario: usuario.id });
    throw new ErroHttp(502, 'IA_RESPOSTA_INVALIDA', 'Não foi possível entender o lançamento. Preencha manualmente.');
  }
  return json(req, { rascunho });
});
