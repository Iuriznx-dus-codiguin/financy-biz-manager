// Capturas de tela das rotas do app com o Supabase simulado (dados falsos de fixtures.mjs).
// Uso: npm run build && node scripts/ui/capturas.mjs [rota ...]    (padrão: /contas)
// Opcional: CAPTURAS_CLIQUE="Importar extrato" clica no botão ou na aba com esse nome (regex, sem diferenciar maiúsculas) antes de capturar,
// para fotografar diálogos; o arquivo ganha o sufixo -clique.
// Opcional: CAPTURAS_PERFIL=personal|business escolhe o perfil atual das fixtures (padrão: business); o arquivo ganha o sufixo -<perfil>.
// Opcional: CAPTURAS_ONBOARDING=1|2|3 responde sem onboarding_data e abre o onboarding nesse passo (rascunho preenchido, do tipo
// de CAPTURAS_PERFIL); o arquivo ganha o sufixo -passo<n>.
// Opcional: CAPTURAS_PLANO=<plan_id> troca o plano da assinatura falsa (padrão: empresa_pro_monthly, com IA avançada); ex.:
// pessoal_monthly ou empresa_monthly fotografam o que o plano sem o recurso vê. O nome do arquivo não muda: use outro CAPTURAS_DIR.
// Opcional: CAPTURAS_ASSINATURA=carencia|cancelada|renovando|recusada|recusada-carencia fotografa os avisos de assinatura
// (vencida ontem, cancelada com acesso por mais 12 dias, a 2 dias de renovar, renovação recusada a 5 dias do vencimento
// ou recusada e vencida ontem). O nome do arquivo não muda: use outro CAPTURAS_DIR.
// Saída: $CAPTURAS_DIR (padrão /tmp/financy-capturas)/<rota>-<claro|escuro>-<desktop|celular>.png
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHAVE_SESSAO, SUPABASE_URL, criarFixtures, rascunhoDoOnboarding, sessaoFalsa } from './fixtures.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const raiz = resolve(fileURLToPath(import.meta.url), '../../..');
const saida = process.env.CAPTURAS_DIR || '/tmp/financy-capturas';
const porta = Number(process.env.CAPTURAS_PORTA || 4173);
const origem = `http://127.0.0.1:${porta}`;
const clique = process.env.CAPTURAS_CLIQUE || '';
if (process.env.CAPTURAS_PERFIL && !['personal', 'business'].includes(process.env.CAPTURAS_PERFIL)) {
  console.error('CAPTURAS_PERFIL deve ser "personal" ou "business".');
  process.exit(1);
}
const perfilDados = process.env.CAPTURAS_PERFIL === 'personal' ? 'personal' : 'business';
const sufixoPerfil = process.env.CAPTURAS_PERFIL ? `-${perfilDados}` : '';
const passoDoOnboarding = Number(process.env.CAPTURAS_ONBOARDING || 0);
const sufixoPasso = passoDoOnboarding ? `-passo${passoDoOnboarding}` : '';
const rotas = process.argv.slice(2).length ? process.argv.slice(2) : ['/contas'];

if (!existsSync(join(raiz, 'dist/index.html'))) {
  console.error('dist/ não existe: rode `npm run build` antes.');
  process.exit(1);
}
mkdirSync(saida, { recursive: true });

const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const { tabelas, rpcs, funcoes } = criarFixtures(hoje, perfilDados);
if (passoDoOnboarding) tabelas.onboarding_data = [];
const rascunho = passoDoOnboarding ? JSON.stringify(rascunhoDoOnboarding(passoDoOnboarding, perfilDados)) : null;
const naoSimuladas = new Set();

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
  'access-control-expose-headers': 'content-range',
};
const json = (route, corpo, status = 200, extra = {}) =>
  route.fulfill({ status, contentType: 'application/json', headers: { ...CORS, ...extra }, body: JSON.stringify(corpo) });

/** Filtro `coluna=eq.valor` simples; colunas que a linha não tem são ignoradas. */
function filtrar(linhas, parametros) {
  return linhas.filter((linha) => {
    for (const [coluna, valor] of parametros) {
      if (!valor.startsWith('eq.') || !(coluna in linha)) continue;
      if (String(linha[coluna]) !== valor.slice(3)) return false;
    }
    return true;
  });
}

async function simularSupabase(contexto) {
  await contexto.route(`${SUPABASE_URL}/**`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const url = new URL(req.url());
    const caminho = url.pathname;

    if (caminho.startsWith('/auth/v1/')) {
      if (caminho.endsWith('/user')) return json(route, sessaoFalsa().user);
      if (caminho.endsWith('/token')) return json(route, sessaoFalsa());
      return json(route, {});
    }
    if (caminho.startsWith('/functions/v1/')) return json(route, funcoes[caminho.slice('/functions/v1/'.length)] ?? {});
    if (caminho.startsWith('/rest/v1/rpc/')) {
      const nome = caminho.slice('/rest/v1/rpc/'.length);
      if (!(nome in rpcs)) naoSimuladas.add(`rpc ${nome}`);
      return json(route, rpcs[nome] ?? null);
    }
    if (caminho.startsWith('/rest/v1/')) {
      const tabela = caminho.slice('/rest/v1/'.length);
      if (!(tabela in tabelas)) naoSimuladas.add(`tabela ${tabela}`);
      if (req.method() !== 'GET' && req.method() !== 'HEAD') return route.fulfill({ status: 204, headers: CORS });
      const linhas = filtrar(tabelas[tabela] ?? [], url.searchParams);
      const unico = (req.headers().accept ?? '').includes('vnd.pgrst.object');
      if (unico) {
        return linhas.length
          ? json(route, linhas[0])
          : json(route, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: null, hint: null }, 406);
      }
      return json(route, linhas, 200, { 'content-range': `0-${Math.max(0, linhas.length - 1)}/${linhas.length}` });
    }
    naoSimuladas.add(`${req.method()} ${caminho}`);
    return json(route, {});
  });
  // O app abre o canal em tempo real; sem ele o navegador tentaria conectar de verdade.
  await contexto.routeWebSocket(/.*/, (ws) => ws.close());
  // Nada de rede externa (fontes, analytics): a captura não depende da internet.
  await contexto.route((url) => !['127.0.0.1', new URL(SUPABASE_URL).hostname].includes(url.hostname), (route) => route.abort());
}

// Chama o vite direto com node: com `npx` o kill() pegava só o wrapper e o `vite preview` ficava vivo na porta.
const servidor = spawn(
  process.execPath,
  [join(raiz, 'node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(porta), '--strictPort'],
  { cwd: raiz, stdio: 'ignore' },
);
const encerrar = () => { if (servidor.exitCode === null) servidor.kill('SIGKILL'); };
process.on('exit', encerrar);
for (const sinal of ['SIGINT', 'SIGTERM']) process.on(sinal, () => process.exit(1));

async function aguardarServidor() {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(origem)).ok) return; } catch { /* ainda subindo */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('vite preview não respondeu em 30 s');
}

const perfis = [
  { nome: 'desktop', opcoes: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { nome: 'celular', opcoes: { ...devices['iPhone 13'] } },
];
const temas = [['claro', 'light'], ['escuro', 'dark']];

try {
  await aguardarServidor();
  const navegador = await chromium.launch();
  for (const rota of rotas) {
    for (const [temaNome, tema] of temas) {
      for (const perfil of perfis) {
        const contexto = await navegador.newContext({ ...perfil.opcoes, colorScheme: tema, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
        await contexto.addInitScript(([chave, sessao, t, r]) => {
          if (r) localStorage.setItem('financy-onboarding-draft', r);
          localStorage.setItem(chave, JSON.stringify(sessao));
          localStorage.setItem('financy-ui-theme', t);
          localStorage.setItem('financy-general-tour-done', '1');
        }, [CHAVE_SESSAO, sessaoFalsa(), tema, rascunho]);
        await simularSupabase(contexto);
        const pagina = await contexto.newPage();
        pagina.on('pageerror', (e) => console.warn(`  erro na página: ${e.message}`));
        await pagina.goto(origem + rota, { waitUntil: 'networkidle' });
        // Espera o conteúdo da rota (um título de qualquer nível): a Assinatura de quem já assina não tem h1.
        await pagina.waitForSelector('main :is(h1, h2, h3, h4, h5, h6)', { timeout: 15000 });
        await pagina.waitForTimeout(500);
        if (clique) {
          const nome = new RegExp(clique, 'i');
          await pagina.getByRole('button', { name: nome }).or(pagina.getByRole('tab', { name: nome })).first().click();
          await pagina.waitForTimeout(800);
        }
        const larguraExtra = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        const arquivo = join(saida, `${rota.replace(/^\//, '').replace(/\//g, '-') || 'inicio'}-${temaNome}-${perfil.nome}${sufixoPerfil}${sufixoPasso}${clique ? '-clique' : ''}.png`);
        await pagina.screenshot({ path: arquivo, fullPage: true });
        console.log(`${arquivo}${larguraExtra > 0 ? `  (ATENÇÃO: rolagem horizontal de ${larguraExtra}px)` : ''}`);
        await contexto.close();
      }
    }
  }
  await navegador.close();
  if (naoSimuladas.size) console.warn(`Sem simulação (responderam vazio): ${[...naoSimuladas].join(', ')}`);
} finally {
  encerrar();
}
