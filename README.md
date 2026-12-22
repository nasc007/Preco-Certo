# Preço Certo

Aplicativo mobile-first para organizar compras de supermercado, acompanhar preços e entender gastos. A interface funciona sem conta; o catálogo de produtos, apresentações, categorias, supermercados, listas, preços observados e compras realizadas são salvos localmente no navegador.

## Executar localmente

### Pré-requisitos

- Node.js 22 ou superior.
- npm (incluído com o Node.js).

### Instalar dependências

Na raiz do projeto, execute:

```bash
npm install
```

### Iniciar o servidor de desenvolvimento

```bash
npm run dev
```

Abra no navegador o endereço informado pelo Vite, normalmente `http://localhost:5173`.

### Executar os testes automatizados

```bash
npm test
```

### Gerar o build de produção

```bash
npm run build
```

### Visualizar o build de produção

Após gerar o build, inicie o servidor de prévia:

```bash
npm run preview
```

Abra no navegador o endereço informado pelo Vite, normalmente `http://localhost:4173`.

Para executar somente a verificação de tipos, use `npm run typecheck`.

## Tecnologias

- React e TypeScript para interface e tipos.
- Vite para desenvolvimento e build.
- Tailwind CSS para estilos.
- Dexie.js sobre IndexedDB para persistência local.
- Vitest e fake-indexeddb para testes da camada de dados.
- Lucide React para ícones.

Não há servidor, API externa, login ou sincronização entre dispositivos.

## Organização

```text
src/
  app/                 # composição, navegação e rotas visuais
  application/         # serviços/casos de uso e contratos
  components/          # componentes visuais reutilizáveis
  domain/              # entidades e validações
  features/            # telas agrupadas por funcionalidade
  infrastructure/
    db/                # banco Dexie e migrações
    repositories/      # persistência e consultas locais
    exports/           # geração local de PDF/XLSX e compartilhamento/download
  pwa/                 # reservado para a etapa de PWA
  styles/              # estilos globais e tokens visuais
tests/                 # testes unitários, integração e navegador
```

## Persistência e privacidade

Os registros de catálogo, listas, preços observados e compras ficam no IndexedDB do perfil atual do navegador. Eles não são enviados a um servidor e não acompanham o usuário automaticamente para outro dispositivo ou perfil. Limpar os dados do navegador pode removê-los; listas podem ser exportadas/compartilhadas (Etapa 5), mas o backup completo e a restauração serão implementados em etapa posterior.

## Escopo atual

Implementados: cadastro, edição, pesquisa, filtros e arquivamento de produtos comerciais, apresentações, categorias e supermercados. Também estão disponíveis listas com itens cadastrados ou avulsos e registro local de preços por produto, apresentação e supermercado. O comparador normaliza massa, volume e unidade, indica a atualidade dos registros e estima cestas com cobertura explícita; também permite simular a divisão da lista entre dois supermercados. Registrar preço não cria compra nem despesa.

Etapa 3 (compras realizadas e dashboard financeiro): a partir de uma lista (botão “Iniciar compra”) ou como compra avulsa (Histórico → “Registrar compra”), o usuário confirma o supermercado, marca itens como comprados informando quantidade e preço pago, marca itens não encontrados e acompanha o total parcial. Ao finalizar, a compra e seus itens são gravados em transação, separados da lista e dos preços observados; itens pendentes/não encontrados podem ser transferidos para uma nova lista (a lista de origem não é alterada) e, com opt-in, os preços pagos de itens do catálogo são salvos como observações de preço, sem duplicar observação idêntica. O Histórico lista as compras, mostra detalhes e permite corrigir (mercado, data, itens, quantidades e preços) ou excluir com confirmação. O Dashboard mostra gastos do mês e do mês anterior com variação percentual, quantidade de compras, ticket médio, mercado onde mais gastou, produtos que mais consumiram dinheiro, gastos por supermercado, gráfico de evolução dos últimos 6 meses e últimas compras — sempre a partir de compras finalizadas, sem dados de exemplo.

Etapa 5 (compartilhamento, PDF e Excel): na lista aberta, o botão “Compartilhar” exporta a lista em PDF (nome, data, itens, quantidades/unidades, preços estimados com mercado/data da última observação, total estimado com cobertura explícita e espaço para observações), planilha Excel .xlsx (Produto, Marca, Quantidade, Unidade, Preço, Subtotal e Status, com preços como números formatados), arquivo `.mercado` (JSON versionado só com o necessário para reconstruir a lista, sem compras/gastos/histórico) e texto simples para colar no WhatsApp. Compartilhar usa a Web Share API com arquivo quando o aparelho suporta (seletor nativo com WhatsApp, e-mail etc.) e cai para download quando não suporta; cada formato também tem botão “Baixar”. Preço estimado vem somente do último preço observado conhecido do produto/apresentação (normalizado pelo conteúdo quando a apresentação é outra); item sem preço conhecido fica sem valor e fora do total, com a cobertura sempre indicada. Em “Minhas listas”, o botão “Importar lista” lê um arquivo `.mercado`, valida formato/versão com mensagens claras em caso de arquivo inválido, mostra prévia (nome, itens e repetições juntadas) e só grava após confirmação: cria sempre uma lista nova (nome ajustado com “(importada)” se já existir uma igual, sem sobrescrever nada), reutiliza produto/apresentação equivalentes do catálogo e cadastra os que faltarem, em uma única transação. Itens da lista ganharam campo de observação opcional, que viaja no `.mercado`, no PDF e no texto. PDF e XLSX são gerados localmente por código próprio, sem biblioteca nova (ver `docs/arquitetura-tecnica.md`, seção 12).

Ainda fora do escopo: backup completo/restauração, instalação/offline como PWA e preços compartilhados entre usuários. Esta versão não contém registros de exemplo.

O planejamento técnico aprovado está em [`docs/arquitetura-tecnica.md`](docs/arquitetura-tecnica.md).
