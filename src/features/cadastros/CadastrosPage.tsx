// Cadastros do perfil empresarial: clientes e fornecedores e a folha. A aba fica na URL (?aba=).
import { useSearchParams } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SectionTourTrigger } from '@/features/onboarding/tour/SectionTourTrigger';
import { ContatosAba } from './ContatosAba';
import { FolhaAba } from './FolhaAba';
import { useContatos } from './useContatos';

export default function CadastrosPage() {
  const [parametros, setParametros] = useSearchParams();
  const aba = parametros.get('aba') === 'folha' ? 'folha' : 'contatos';
  // Contatos e folha chegam na mesma atualização do banco: sem a tabela nova, nenhuma das abas grava.
  const { indisponivel } = useContatos();

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-1">
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Cadastros</h1>
          <SectionTourTrigger tourId="cadastros" />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Clientes, fornecedores e as pessoas da folha.</p>
      </div>

      {indisponivel ? (
        <Card>
          <CardContent className="p-6">
            <p className="font-medium" role="status">Cadastros indisponíveis até a atualização do banco.</p>
          </CardContent>
        </Card>
      ) : (
        <Tabs value={aba} onValueChange={(v) => setParametros({ aba: v }, { replace: true })} className="space-y-4">
          <TabsList className="flex h-auto w-full sm:inline-flex sm:w-auto" data-tutorial="cadastros-abas">
            <TabsTrigger value="contatos" className="h-auto min-h-11 flex-1 whitespace-normal sm:min-h-8 sm:flex-none sm:whitespace-nowrap">Clientes e fornecedores</TabsTrigger>
            <TabsTrigger value="folha" className="h-auto min-h-11 flex-1 whitespace-normal sm:min-h-8 sm:flex-none sm:whitespace-nowrap">Folha</TabsTrigger>
          </TabsList>
          <TabsContent value="contatos"><ContatosAba /></TabsContent>
          <TabsContent value="folha"><FolhaAba /></TabsContent>
        </Tabs>
      )}
    </div>
  );
}
