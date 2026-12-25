import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Download, HelpCircle, PlayCircle } from 'lucide-react';
import { CarregandoPagina } from '@/app/CarregandoPagina';
import { ICONES_DO_MENU } from '@/app/navegacao/iconesDoMenu';
import { useProductTour } from '@/features/onboarding/tour/useProductTour';
import { useUserContext } from '@/features/dashboards/useUserContext';
import { useToast } from '@/hooks/use-toast';
import { mensagemDeErro } from '@/shared/lib/erros';
import { secoesDoModo } from '@/shared/lib/produto';
import { type Guia, guiasDoModo, perguntasDoModo } from './conteudoAjuda';

const BOTAO = 'h-11 sm:h-10';
const DESCRICAO_DOS_GUIAS: Record<string, string> = {
  'primeiros-passos': 'O caminho para começar a usar o Financy',
  'orcamento': 'Limites por categoria e acompanhamento do mês',
  'contas-e-cartoes': 'Saldos, faturas, transferências e extrato',
  'fluxo-de-caixa-e-dre': 'Quando o dinheiro se move e qual foi o resultado',
  'impostos': 'Perfil fiscal, calendário e estimativas',
};
const ICONE_DOS_GUIAS: Record<string, string> = {
  'primeiros-passos': '🚀',
  'orcamento': '💰',
  'contas-e-cartoes': '💳',
  'fluxo-de-caixa-e-dre': '📈',
  'impostos': '🧾',
};

/** PDF do guia (A4): título e passos numerados. O jsPDF só é baixado no clique. */
async function baixarGuiaPdf({ id, titulo, passos }: Guia): Promise<void> {
  const { default: JsPDF } = await import('jspdf');
  const doc = new JsPDF();
  const margem = 20;
  const largura = doc.internal.pageSize.getWidth() - margem * 2;
  let y = 30;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(`Guia: ${titulo}`, margem, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  passos.forEach((passo, i) => {
    const linhas = doc.splitTextToSize(`${i + 1}. ${passo}`, largura) as string[];
    doc.text(linhas, margem, y);
    y += linhas.length * 6 + 4;
  });

  doc.setFontSize(10);
  doc.text('Gerado pelo Financy - Sistema de Gestão Financeira', margem, 285);
  doc.save(`financy-guia-${id}.pdf`);
}

const Ajuda = () => {
  const { startTour } = useProductTour();
  const { currentDashboardType, loading } = useUserContext();
  const { toast } = useToast();

  const baixarGuia = async (guia: Guia) => {
    try {
      await baixarGuiaPdf(guia);
    } catch (erro) {
      toast({
        title: 'Não foi possível gerar o PDF',
        description: mensagemDeErro(erro, 'Verifique a conexão e tente novamente.'),
        variant: 'destructive',
      });
    }
  };

  const handleWhatsAppSupport = () => {
    const message = encodeURIComponent("Gostaria de conversar com o suporte da Financy");
    window.open(`https://wa.me/5587999083662?text=${message}`, '_blank');
  };

  const handleEmailSupport = () => {
    window.open('mailto:central.financy@gmail.com', '_blank');
  };

  const handleReportProblem = () => {
    const subject = encodeURIComponent("Relatar Problema - Financy");
    const body = encodeURIComponent("Descreva o problema encontrado:\n\n");
    window.open(`mailto:central.financy@gmail.com?subject=${subject}&body=${body}`, '_blank');
  };

  // Antes de o perfil chegar, o tipo é o padrão ("personal"): esperar evita mostrar o conteúdo do modo errado.
  if (loading) return <CarregandoPagina />;
  const modo = currentDashboardType;

  return (
    <section className="space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground font-display tracking-tight">Central de Ajuda</h1>
        <p className="text-muted-foreground">Central de instruções e suporte para o Financy</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card className="rounded-2xl shadow-sm border-success/30">
          <CardContent className="p-6 text-center">
            <div className="text-4xl mb-4">💬</div>
            <h3 className="font-bold mb-2">WhatsApp</h3>
            <p className="text-sm text-muted-foreground mb-4">Suporte via WhatsApp das 8h às 18h</p>
            <Button className={`${BOTAO} w-full rounded-xl bg-green-600 hover:bg-green-700`} onClick={handleWhatsAppSupport}>
              Abrir WhatsApp
            </Button>
          </CardContent>
        </Card>
        
        <Card className="rounded-2xl shadow-sm border-primary/30">
          <CardContent className="p-6 text-center">
            <div className="text-4xl mb-4">📧</div>
            <h3 className="font-bold mb-2">Email</h3>
            <p className="text-sm text-muted-foreground mb-4">Resposta em até 24 horas</p>
            <Button variant="outline" className={`${BOTAO} w-full rounded-xl`} onClick={handleEmailSupport}>
              Enviar Email
            </Button>
          </CardContent>
        </Card>
        
        <Card className="rounded-2xl shadow-sm border-warning/30">
          <CardContent className="p-6 text-center">
            <div className="text-4xl mb-4">❓</div>
            <h3 className="font-bold mb-2">Perguntas Frequentes</h3>
            <p className="text-sm text-muted-foreground mb-4">Confira respostas para dúvidas comuns abaixo</p>
            <Button
              variant="outline"
              className={`${BOTAO} w-full rounded-xl`}
              onClick={() => document.getElementById('faq-section')?.scrollIntoView({
                behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
              })}
            >
              <HelpCircle className="mr-2 h-4 w-4" />
              Ver FAQ
            </Button>
          </CardContent>
        </Card>
        
        <Card className="rounded-2xl shadow-sm border-destructive/30">
          <CardContent className="p-6 text-center">
            <div className="text-4xl mb-4">🐛</div>
            <h3 className="font-bold mb-2">Relatar Problema</h3>
            <p className="text-sm text-muted-foreground mb-4">Reporte bugs ou problemas técnicos</p>
            <Button variant="outline" className={`${BOTAO} w-full rounded-xl`} onClick={handleReportProblem}>
              Relatar Problema
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card className="rounded-2xl shadow-sm">
        <CardHeader>
          <CardTitle>📖 Guias Essenciais do Financy</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {guiasDoModo(modo).map((guia) => (
              <div key={guia.id} className="p-6 border border-border rounded-xl hover:bg-muted/30 transition-colors">
                <div className="flex items-start space-x-4">
                  <span aria-hidden="true" className="text-3xl">{ICONE_DOS_GUIAS[guia.id]}</span>
                  <div className="flex-1">
                    <h4 className="font-semibold text-lg mb-2">{guia.titulo}</h4>
                    <p className="text-sm text-muted-foreground mb-4">{DESCRICAO_DOS_GUIAS[guia.id]}</p>
                    <Button
                      onClick={() => void baixarGuia(guia)}
                      className={`${BOTAO} rounded-lg bg-primary hover:bg-primary/90`}
                    >
                      <Download aria-hidden="true" className="mr-2 h-4 w-4" />
                      Baixar Guia em PDF
                      <span className="sr-only">: {guia.titulo}</span>
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl shadow-sm">
        <CardHeader>
          <CardTitle>🎓 Tutorial Interativo</CardTitle>
          <CardDescription>Um passeio pelos principais botões e menus da plataforma</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" className={`${BOTAO} w-full sm:w-auto`} onClick={() => startTour('general')}>
            <PlayCircle aria-hidden="true" className="mr-2 h-4 w-4" />
            Fazer o tour
          </Button>
        </CardContent>
      </Card>

      <Card className="rounded-2xl shadow-sm">
        <CardHeader>
          <CardTitle>🧭 O que tem em cada tela</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {secoesDoModo(modo).map((secao) => {
              const Icone = ICONES_DO_MENU[secao.id];
              return (
                <li key={secao.id} className="flex gap-3 rounded-md border border-border p-4">
                  <Icone className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <div>
                    <h4 className="font-semibold text-sm">{secao.nome}</h4>
                    <p className="text-xs text-muted-foreground">{secao.resumo}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      <Card id="faq-section" className="rounded-2xl shadow-sm scroll-mt-20">
        <CardHeader>
          <CardTitle>❓ Perguntas Frequentes</CardTitle>
        </CardHeader>
        <CardContent>
          <Accordion key={modo} type="single" collapsible className="w-full">
            {perguntasDoModo(modo).map((item) => (
              <AccordionItem key={item.pergunta} value={item.pergunta}>
                <AccordionTrigger className="min-h-11 rounded-sm text-left hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {item.pergunta}
                </AccordionTrigger>
                <AccordionContent className="text-muted-foreground">
                  {item.resposta}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </CardContent>
      </Card>
    </section>
  );
};

export default Ajuda;
