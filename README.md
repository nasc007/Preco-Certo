# Preço Certo

Aplicativo mobile-first para organizar compras de supermercado, acompanhar preços e entender gastos. A interface funciona sem conta; nesta etapa, o catálogo de produtos, apresentações, categorias e supermercados é salvo localmente no navegador.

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
  pwa/                 # reservado para a etapa de PWA
  styles/              # estilos globais e tokens visuais
tests/                 # testes unitários, integração e navegador
```

## Persistência e privacidade

Os registros de catálogo e listas ficam no IndexedDB do perfil atual do navegador. Eles não são enviados a um servidor e não acompanham o usuário automaticamente para outro dispositivo ou perfil. Limpar os dados do navegador pode removê-los; exportação e restauração de backup serão implementadas em etapa posterior.

## Escopo atual

Implementados: cadastro, edição, pesquisa, filtros e arquivamento de produtos comerciais, apresentações, categorias e supermercados. Também estão disponíveis listas com itens cadastrados ou avulsos e registro local de preços por produto, apresentação e supermercado. O comparador normaliza massa, volume e unidade, indica a atualidade dos registros e estima cestas com cobertura explícita; também permite simular a divisão da lista entre dois supermercados. Registrar preço não cria compra nem despesa.

Ainda fora do escopo: fluxo de compras realizadas e despesas, relatórios com dados, backup/restauração e instalação/offline como PWA. A partir de uma lista, o usuário pode registrar um preço pago como observação, sem transformar a marcação do item em compra. Esta versão não contém registros de exemplo.

O planejamento técnico aprovado está em [`docs/arquitetura-tecnica.md`](docs/arquitetura-tecnica.md).
