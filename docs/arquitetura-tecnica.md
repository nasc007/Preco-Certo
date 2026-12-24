# Aplicativo Inteligente de Compras — Planejamento Técnico

## 1. Objetivo e escopo

Este documento define a arquitetura proposta para a primeira versão do aplicativo. O produto será uma aplicação web mobile-first, instalável como PWA, sem conta, login, servidor ou banco de dados externo. Os dados pertencem ao perfil local do navegador/dispositivo.

Esta etapa é somente de planejamento. Não implementa telas nem funcionalidades. A implementação deve começar após aprovação deste documento.

### Princípios

- Funcionalidade principal disponível sem conexão.
- Dados locais por padrão e compartilhamento/exportação somente por ação explícita.
- Separação entre catálogo, planejamento, preços observados e despesas realizadas.
- Valores e unidades explícitos, com cálculos reproduzíveis.
- Módulos pequenos para permitir evolução sem acoplar domínio à interface ou ao armazenamento.
- Sem dados de exemplo apresentados como dados reais.

### Limites da primeira versão

- Sem sincronização entre dispositivos: IndexedDB é local ao perfil do navegador.
- Sem coleta automática de preços, integração com supermercados ou APIs externas.
- Compartilhar significa exportar/enviar arquivos usando os recursos do dispositivo; não há colaboração sincronizada em tempo real.
- Perda dos dados do navegador/dispositivo só pode ser mitigada por backup exportado pelo usuário.
- PDF, XLSX e arquivo `.mercado` para listas fazem parte da primeira versão; a geração e a leitura ocorrem localmente.

## 2. Arquitetura geral

Aplicação SPA em React e TypeScript, empacotada pelo Vite. A interface chama casos de uso da aplicação; estes aplicam regras do domínio e usam repositórios para persistência. A implementação local usa Dexie.js sobre IndexedDB.

```text
Interface React
    ↓
Casos de uso / serviços da aplicação
    ↓
Domínio (entidades, validação, unidades e cálculos)
    ↓
Interfaces de repositório
    ↓
Adaptadores Dexie / IndexedDB

Adaptadores laterais: importação/exportação de arquivos e recursos PWA
```

- **Interface:** páginas e componentes responsivos, navegação e estados de carregamento/erro.
- **Aplicação:** operações como salvar lista, registrar preço, finalizar lista em vários estabelecimentos, comparar cestas e importar/restaurar arquivos.
- **Domínio:** regras independentes de React e IndexedDB, incluindo apresentações de produto, cálculo de preço equivalente e cobertura de comparação.
- **Infraestrutura:** tabelas Dexie, migrações, leitura e escrita de arquivos (JSON, `.mercado`, PDF e XLSX) e registro do service worker.
- **PWA:** manifesto, ícones e cache dos recursos estáticos necessários para abrir a aplicação offline. O cache não é fonte de dados do usuário.

Para a primeira versão, manter uma aplicação única e modular, sem separar em serviços ou introduzir backend. Tailwind CSS pode ser usado na interface. A geração local de PDF e XLSX é requisito da primeira versão; planejar adaptadores de exportação com bibliotecas gratuitas adequadas, avaliando jsPDF (e complemento de tabelas, se necessário) e SheetJS/XLSX, suas licenças, tamanho do bundle e funcionamento offline. Carregar essas dependências sob demanda. Recharts continua opcional até a priorização de gráficos.

## 3. Estrutura de diretórios proposta

```text
src/
  app/                 # composição da aplicação, rotas e inicialização
  components/          # componentes visuais reutilizáveis
  features/
    products/          # interface e casos de uso do catálogo
    stores/            # supermercados
    lists/             # listas e itens planejados
    purchases/         # compras realizadas e itens comprados
    prices/             # observações e comparação de preços
    exports/            # PDF, XLSX, .mercado e compartilhamento de arquivos
    settings/           # preferências
    backup/             # backup, restauração e importação/exportação
  domain/
    entities/           # tipos e invariantes do domínio
    value-objects/      # dinheiro, unidades e quantidades
    services/           # cálculos puros, como preço equivalente
  application/
    use-cases/          # operações que coordenam domínio e repositórios
    ports/              # contratos dos repositórios e relógio, se necessário
  infrastructure/
    db/                 # configuração Dexie, tabelas e migrações
    repositories/       # adaptadores dos contratos para IndexedDB
    files/              # formatos .mercado/JSON, validação e transferência
    exports/            # geração local de PDF e XLSX
  pwa/                  # configuração e ciclo de vida do service worker
  styles/
tests/
  unit/                 # domínio e casos de uso
  integration/          # repositórios e migrações IndexedDB
  e2e/                  # fluxos críticos no navegador
public/
  icons/                # ícones do manifesto PWA
```

A estrutura é uma convenção inicial: diretórios de recursos podem ser ajustados ao volume real, mantendo domínio e persistência independentes da interface.

## 4. Modelo de dados

IDs internos estáveis (UUID) são a referência entre registros. Datas devem ser gravadas em ISO 8601 e valores monetários em centavos inteiros de BRL, evitando erros de ponto flutuante. Quantidades de medida podem usar decimal validado e precisão definida pelo domínio.

| Entidade | Campos principais | Observações |
|---|---|---|
| **Produto comercial** | `id`, `name`, `brand?`, `categoryId?`, `createdAt`, `updatedAt` | Identidade do produto comercial, sem fixar um tamanho de embalagem. Ex.: “Café Marca X”. |
| **Apresentação do produto** | `id`, `productId`, `label`, `packageQuantity`, `packageUnit`, `barcode?`, `createdAt`, `updatedAt` | Variante comercializável do produto, com tamanho/unidade próprios. Ex.: Café Marca X 250 g, 500 g e 1 kg são três apresentações do mesmo produto. Código de barras pertence à apresentação. |
| **Categoria** | `id`, `name`, `parentId?` | Hierarquia opcional; excluir/editar deve preservar referências ou solicitar tratamento. |
| **Supermercado** | `id`, `name`, `locationLabel?`, `notes?`, `createdAt` | Estabelecimento informado pelo usuário, sem integração externa. |
| **Lista de compras** | `id`, `name`, `status`, `createdAt`, `updatedAt`, `completedAt?` | `status`: aberta ou arquivada/concluída conforme fluxo definido. A lista não é uma compra nem uma despesa. |
| **Item da lista** | `id`, `listId`, `productId?`, `presentationId?`, `description`, `plannedQuantity`, `plannedUnit?`, `checked`, `notes?`, `createdAt` | Planejamento; pode apontar para o produto comercial e, opcionalmente, uma apresentação preferida. `productId` pode ser vazio para itens ainda não cadastrados. A quantidade planejada precisa declarar sua unidade/modo (quantidade de pacotes da apresentação ou quantidade equivalente de medida). Não participa do histórico de gastos. |
| **Compra realizada** | `id`, `listId?`, `createdAt`, `completedAt?`, `notes?` | Agrupa o fechamento de uma lista ou registro independente. Não tem um único supermercado: itens de uma mesma lista podem vir de mercados diferentes. |
| **Item da compra** | `id`, `purchaseId`, `listItemId?`, `presentationId?`, `storeId`, `purchasedAt`, `descriptionSnapshot`, `quantity`, `unitPriceCents?`, `lineTotalCents`, `packageQuantitySnapshot?`, `packageUnitSnapshot?` | Única fonte das despesas. `storeId` é obrigatório por item, permitindo atribuição financeira por estabelecimento. Mantém descrição, data e embalagem como snapshots para preservar o histórico. |
| **Observação de preço** | `id`, `presentationId`, `storeId`, `observedAt`, `priceCents`, `packageQuantitySnapshot`, `packageUnitSnapshot`, `isPromotion?`, `notes?` | Preço encontrado para uma apresentação específica, não compra. Nunca entra no total de despesas. Snapshot da embalagem preserva comparações históricas. |
| **Configuração** | `key`, `value` | Preferências locais como moeda (BRL), tema e lembrete de backup. `lastFullBackupAt` registra a data da última geração bem-sucedida de backup completo; `backupReminderIntervalDays` define o intervalo do lembrete. Evitar guardar dados derivados. |

### Relacionamentos e regras

```text
Categoria 1 ── N Produto comercial
Produto comercial 1 ── N Apresentação do produto
Apresentação 1 ── N Observação de preço ── N:1 Supermercado
Lista 1 ── N Item da lista ── 0..1 Produto comercial
Item da lista ── 0..1 Apresentação preferida
Lista 1 ── 0..N Compra (registros de compra/fechamento)
Compra 1 ── N Item da compra ── N:1 Supermercado
Item da compra ── 0..1 Item da lista (origem opcional)
Item da compra ── 0..1 Apresentação comprada
```

- Produto comercial identifica o item de catálogo; cada apresentação guarda tamanho, unidade e código de barras próprios. Café Marca X 250 g, 500 g e 1 kg são apresentações distintas do mesmo produto comercial.
- Observações de preço e itens comprados referenciam a apresentação específica e preservam snapshots. Alterar um cadastro não altera o histórico.
- Item da lista expressa intenção de comprar; marcar como selecionado não registra despesa.
- Item da compra registra o que foi efetivamente comprado. Ao concluir uma lista, os itens comprados devem ser copiados/criados como itens de compra; os dois registros continuam semanticamente distintos.
- Cada item de compra exige um supermercado e uma data próprios. Uma lista pode gerar itens associados a supermercados distintos; nenhum supermercado único deve ser inferido para toda a compra. O estabelecimento precisa existir no catálogo local, podendo ser cadastrado durante o registro.
- Observação de preço registra uma oferta vista e não cria compra nem item de compra.
- Despesas por supermercado são derivadas dos `lineTotalCents` dos itens atribuídos àquele `storeId`; totais de compra/lista são derivados dos itens, não duplicados como valores editáveis no cabeçalho.
- Exclusões devem respeitar histórico. Recomenda-se impedir exclusão física de produto/loja/categoria referenciados, ou oferecer arquivamento; a política final deve ser definida na implementação.

### Preço comparável por unidade

Cada apresentação/observação/compra deve identificar a dimensão e quantidade da embalagem: massa, volume ou contagem. Converter apenas unidades compatíveis (por exemplo, g ↔ kg e ml ↔ L; contagem somente com contagem). Calcular o preço normalizado a partir do preço e do conteúdo da apresentação para exibição (R$/kg, R$/L ou R$/unidade), sem substituir o preço original. Assim, tamanhos diferentes do mesmo produto podem ser comparados em uma unidade equivalente.

Não comparar automaticamente massa com volume ou embalagens com quantidade desconhecida. Mostrar “não comparável” quando faltarem dados ou as dimensões forem incompatíveis. Definir regras de arredondamento e exibição em testes de domínio; manter o valor armazenado original em centavos.

### Comparação da cesta completa

Para cada supermercado, o comparador deve apresentar o subtotal parcial estimado dos itens com preço válido, a quantidade de produtos/itens da lista considerados e a quantidade sem preço (contando linhas da lista, não unidades de embalagem), além da data de cada observação utilizada, acessível por item. Comparar preços da apresentação escolhida ou normalizar apresentações do mesmo produto comercial para unidades compatíveis; nunca misturar produtos ou dimensões incompatíveis.

O subtotal deve ser rotulado como parcial sempre que houver itens sem preço e não pode ser mostrado como total definitivo da cesta. Mesmo com cobertura completa, indicar quando o valor é estimado a partir de preço unitário e quantidade planejada, em vez de compra efetiva. Não incluir itens sem quantidade/unidade comparável no total conhecido; contabilizá-los na cobertura como não comparáveis/sem preço.

A economia potencial deve ser calculada somente sobre os mesmos itens com preços comparáveis em pelo menos dois supermercados. Exibir quais itens e datas sustentam a estimativa; não comparar subtotais com coberturas diferentes como se fossem uma cesta equivalente. Se não houver itens em comum comparáveis, informar que não há base suficiente para estimar economia.

## 5. Persistência local

- IndexedDB é o armazenamento principal; Dexie.js fornece schema, índices e migrações.
- Índices iniciais devem cobrir chaves estrangeiras e consultas usuais: produto comercial por nome/categoria, apresentação por produto/código de barras, preços por apresentação/data/loja, itens por lista/compra e compras por data.
- Atualizações relacionadas (por exemplo, criar compra e seus itens) devem usar transações IndexedDB para evitar registros parciais.
- Migrações Dexie versionadas preservam dados existentes. Migrações destrutivas não devem ser executadas sem estratégia de compatibilidade e backup.
- Solicitar persistência do armazenamento do navegador quando suportada, sem prometer que o navegador nunca removerá os dados.
- Tratar quota excedida, falha de leitura/escrita, arquivo inválido e versão de backup incompatível como erros visíveis; não apresentar sucesso falso.
- Exibir aviso claro de que dados locais podem ser perdidos ao limpar dados do navegador, trocar de dispositivo/perfil ou por remoção de armazenamento. A persistência do navegador não é garantia de backup.
- Mostrar a data do último backup completo (ou “nunca realizado”) e lembrar o usuário quando o intervalo configurado for excedido. Proposta inicial: intervalo padrão de 30 dias, ajustável; o lembrete deve ser dispensável/adiável.
- Atualizar `lastFullBackupAt` apenas após gerar com sucesso um backup completo. Exportar PDF, XLSX ou uma lista `.mercado` não conta como backup integral. A aplicação só pode registrar a geração/download iniciado, não confirmar que o arquivo foi guardado em local seguro.
- Não armazenar credenciais. Os arquivos exportados não são criptografados na primeira versão e podem conter dados pessoais/domésticos; alertar antes do compartilhamento. A privacidade depende também da segurança do dispositivo e do perfil do navegador.

### Privacidade e LGPD na v1

- A v1 não possui conta, login, servidor do aplicativo, anúncios, analytics, rastreamento ou cookies próprios; portanto, não exibe banner de cookies. Não adicionar ferramenta de medição, publicidade ou chamada externa sem revisar o aviso de privacidade e obter aprovação do dono do projeto.
- Registros de catálogo, listas, preços, compras e gastos ficam no IndexedDB; preferências simples (tema, dicas e avisos dispensados) ficam no armazenamento local do navegador. O desenvolvedor não recebe esses dados e não consegue acessá-los ou apagá-los remotamente.
- Dados só saem do aparelho por ação explícita da pessoa usuária: backup completo, arquivo `.mercado`, PDF, Excel, texto ou compartilhamento com aplicativo escolhido por ela. O backup completo não é criptografado e deve ser tratado como arquivo privado.
- A hospedagem no GitHub Pages pode registrar tecnicamente o IP da visita por segurança ao abrir/atualizar a página. O aviso deve distinguir esse registro da hospedagem dos dados locais do aplicativo, que não são enviados ao GitHub.
- O service worker guarda apenas arquivos do aplicativo para uso offline; não deve guardar listas, compras ou outros registros do IndexedDB no cache HTTP.
- **Configurações → Privacidade e LGPD** apresenta o aviso completo e os controles locais de direitos: baixar todos os dados em backup e apagar todos os dados do aparelho após confirmação. A exclusão limpa as tabelas e preferências locais do Preço Certo, preserva apenas as marcas internas que impedem o retorno automático dos seeds e não apaga arquivos já baixados ou enviados.
- O texto público equivalente fica em `PRIVACIDADE.md`, com data de atualização e canal de contato do projeto. O canal atual é público (issues do GitHub), então o aviso deve orientar a nunca publicar backup ou informação pessoal nele.
- Conta, servidor, sincronização ou preços compartilhados (Etapa 7) exigem atualização prévia do aviso, definição de finalidades/bases legais, retenção, compartilhamentos, segurança, canal do encarregado/responsável e escolhas da pessoa usuária antes da ativação.

## 6. Backup e restauração

Backup completo em JSON versionado, contendo versão do formato, data de exportação e registros de todas as tabelas necessárias para restaurar o estado local. É distinto do `.mercado`, que transporta uma lista, e dos relatórios PDF/XLSX, que não podem restaurar o banco.

Fluxo de restauração:

1. Selecionar arquivo e validar tamanho, formato, versão, tipos, IDs, referências e valores antes de alterar o banco.
2. Apresentar um resumo e explicar que a restauração integral substituirá os dados atuais.
3. Executar a restauração em transação; falha deve deixar os dados atuais intactos.
4. Confirmar o resultado e orientar o usuário a manter o arquivo de backup.

Para a primeira versão, usar **substituição integral** após confirmação explícita, por ser mais simples e evitar conflitos silenciosos. A combinação de dados pode ser acrescentada depois com regras claras de conflito e deduplicação. O formato deve permitir migração entre versões de backup.

## 7. Funcionamento offline e PWA

- Vite gera os ativos da aplicação; um plugin PWA (por exemplo, `vite-plugin-pwa`, a avaliar na implementação) gera manifesto e service worker.
- Pré-cache do shell e dos ativos estáticos necessários à inicialização. Sem chamadas de rede obrigatórias para recursos principais.
- Toda leitura/gravação de dados usa IndexedDB local. Ausência de internet não deve impedir criar listas, registrar preços ou compras, consultar histórico ou exportar dados.
- Não armazenar nem servir dados pessoais do IndexedDB por meio do cache HTTP do service worker.
- Indicar quando uma versão nova está disponível e permitir atualização sem perda de dados; testar atualização e migrações com o banco preenchido.
- Instalação depende do suporte e dos critérios do navegador. Validar manifesto, ícones, HTTPS na publicação e experiência de instalação em Android, iOS e desktop; não prometer comportamento idêntico em todas as plataformas.

## 8. Compartilhamento e formatos de arquivo

- **PDF:** exportar listas com nome, itens, quantidades/unidades e espaço útil para consulta/impressão. Gerar localmente, com paginação e acentos legíveis.
- **XLSX:** exportar listas em planilha com colunas tipadas e cabeçalhos claros. Valores fornecidos pelo usuário devem ser gravados como texto/células seguras, nunca interpretados como fórmulas.
- **`.mercado`:** formato versionado para exportação e importação de listas, serializado como JSON UTF-8 com extensão `.mercado` e MIME próprio quando suportado. Incluir versão do schema, metadados da lista e snapshots suficientes para importar sem depender de IDs do dispositivo de origem. O arquivo não contém código executável.
- **Importação `.mercado`:** selecionar arquivo, validar versão, estrutura, limites, unidades e valores antes de gravar; mostrar prévia e pedir confirmação. Criar uma lista local nova, sem sincronização ou sobrescrita automática de listas existentes. Importações devem ser transacionais e falhas não podem deixar registros parciais.
- **Compartilhamento nativo:** após ação explícita, usar Web Share API para compartilhar arquivos quando suportado, verificando suporte a arquivos com `navigator.canShare({ files })` antes de chamar. Se não disponível, oferecer download/compartilhamento manual pelo seletor nativo do sistema ou alternativa do navegador. Não enviar arquivos automaticamente para serviços externos.
- **Backup completo:** manter JSON versionado como formato de restauração de todos os dados locais; não confundir com intercâmbio de uma lista `.mercado`, PDF ou XLSX.
- Nomes de arquivo e conteúdo devem ser legíveis, com UTF-8, datas explícitas e validação de entrada. Limitar tamanho/quantidade de registros importados e tratar erros sem alterar dados existentes.
- PDF e XLSX são requisitos da primeira versão. A implementação deve usar bibliotecas gratuitas compatíveis com geração local e funcionamento offline (avaliar jsPDF e SheetJS/XLSX), carregadas sob demanda para reduzir o bundle inicial. Confirmar licença e comportamento em navegadores-alvo antes de fixar versões.

## 9. Plano de testes

1. **Domínio (unitários):** conversões permitidas e proibidas; comparação de apresentações de tamanhos distintos; preço normalizado; arredondamento; cálculo de subtotal/cobertura/economia somente sobre itens em comum; preço observado nunca contabilizado como despesa.
2. **Casos de uso (unitários):** lista e compra permanecem distintas; finalizar lista em mais de um supermercado cria itens de compra com loja/data próprios sem corromper o planejamento; registro de preço não cria compra; despesas agregadas pela loja do item.
3. **Persistência (integração):** CRUD essencial, índices, transações e migrações Dexie; verificar que falha de operação não deixa estado parcial.
4. **Arquivos (integração):** exportar/importar `.mercado`; validar arquivo truncado, malformado, incompatível, excessivo ou com unidades/valores inválidos; confirmar ausência de gravação parcial; testar conteúdo e segurança de células XLSX e paginação/acentos PDF.
5. **Backup (integração/interface):** restaurar dados relacionados; testar falhas mantendo dados atuais intactos; validar atualização de `lastFullBackupAt` somente no backup integral, estado “nunca realizado”, lembrete após o intervalo e adiamento.
6. **Fluxos de interface (E2E):** criar produto com três apresentações, lista, observações de preço e compra em dois mercados; comparar cesta incompleta exibindo cobertura, datas e subtotal parcial; verificar que nenhuma cesta parcial aparece como total definitivo; exportar PDF/XLSX/`.mercado`, importar `.mercado` e restaurar backup.
7. **Compartilhamento nativo (E2E/manual):** testar compartilhamento de arquivo quando suportado e fallback de download em Android, iOS e desktop; confirmar que nenhuma transferência ocorre sem ação explícita.
8. **PWA/offline (E2E em navegador):** primeira carga online, recarga sem rede, acesso aos dados locais, geração dos arquivos, atualização do service worker e persistência após reiniciar o navegador.
9. **Responsividade e instalação:** verificar viewport mobile e desktop, acessibilidade básica e instalação nas plataformas-alvo em navegadores reais quando disponível.

## 10. Etapas sugeridas de implementação

1. **Fundação:** projeto React/TypeScript/Vite, navegação, estilos base, tipos de domínio, schema Dexie, migração inicial e testes do armazenamento.
2. **Catálogo e estabelecimentos:** produtos comerciais, apresentações/tamanhos, categorias e supermercados, com formulários e validações.
3. **Listas:** criar/editar listas e itens planejados, incluindo itens sem produto cadastrado e escolha opcional de apresentação/unidade desejada.
4. **Preços e comparação de cestas:** registrar observações por apresentação e mercado; comparar preço equivalente, cobertura, itens sem preço, datas, subtotal parcial e economia potencial sobre itens comuns.
5. **Compras e gastos:** finalizar uma lista com itens de vários supermercados, exigindo loja/data por item; atribuir despesas exclusivamente pelos itens comprados e apresentar histórico por estabelecimento.
6. **Exportação e compartilhamento:** gerar PDF e XLSX de listas; exportar/importar `.mercado`; compartilhar arquivos com Web Share API e fallback; validar formatos e operações offline.
7. **Backup e proteção de dados:** exportar/restaurar JSON completo; indicador de último backup, lembrete configurável e avisos sobre riscos do armazenamento local e compartilhamento.
8. **PWA e robustez:** cache offline, atualização controlada, estados de erro, testes em navegadores/plataformas e ajustes de acessibilidade.
9. **Evolução:** histórico e gráficos ou outros recursos somente após validação das necessidades e avaliação das dependências.

Cada etapa deve entregar comportamento utilizável e testado antes de iniciar a próxima. A ordem pode ser ajustada após aprovação, sem alterar as separações de domínio descritas acima.


## 11. Registro de implementação — Etapa 3 (compras e dashboard financeiro)

Implementado sobre o planejamento acima, sem alterar as separações de domínio:

- Novas tabelas Dexie na **versão 5** do schema: `purchases` e `purchaseItems`, com migração que preserva os dados das versões 1–4. Compra realizada e item comprado são registros próprios, distintos de item planejado (lista) e de observação de preço.
- Nesta etapa, cada compra finalizada pertence a **um supermercado** (o modo supermercado confirma o mercado antes de marcar os itens); compras em mercados diferentes são registradas como compras separadas. Os snapshots de mercado, produto e apresentação preservam o histórico mesmo se cadastros forem editados ou arquivados depois. O total da compra é recalculado a partir dos itens a cada gravação (nunca editado diretamente).
- Finalizar uma compra grava compra + itens em uma única transação. Itens pendentes/não encontrados podem ser transferidos para uma nova lista, sem alterar a lista de origem. Com opt-in do usuário, o preço pago de itens do catálogo também é salvo como observação de preço daquele produto naquele mercado, sem duplicar observação idêntica (mesma apresentação, mercado, preço e data); observação continua nunca sendo despesa.
- Dashboard e histórico derivam exclusivamente de compras finalizadas: total do mês/mês anterior e variação, quantidade de compras, ticket médio, gastos por supermercado, produtos que mais consumiram dinheiro, evolução mensal (gráfico em CSS próprio, sem biblioteca nova) e últimas compras. Corrigir ou excluir uma compra recalcula os indicadores.
- Continuam fora do escopo até as próximas etapas: exportação PDF/XLSX e `.mercado`, backup/restauração, PWA/offline e qualquer sincronização ou preço compartilhado entre usuários.


## 12. Registro de implementação — Etapa 5 (compartilhamento, PDF e Excel)

Implementado sobre o planejamento acima, sem backend e sem biblioteca nova:

- **Dados de exportação** (`src/domain/services/list-export.ts`, puro): monta os itens exportáveis da lista com preço estimado somente a partir do último preço observado conhecido do produto — preferindo a mesma apresentação e, sem ela, normalizando outra apresentação da mesma dimensão pelo conteúdo. Item sem observação comparável fica sem preço; o total estimado soma só itens com preço e sempre acompanha a cobertura (ex.: “1 de 2 itens com preço conhecido”), com mercado e data da observação usados como fonte. O mesmo módulo gera o texto simples (WhatsApp), as linhas da planilha e o arquivo `.mercado`.
- **PDF sem jsPDF**: compartilhar no WhatsApp exige um arquivo PDF de verdade — a janela de impressão (`window.print`) não entrega arquivo para a Web Share API — e o jsPDF pesaria centenas de KB no bundle para um documento simples. `src/infrastructure/exports/list-pdf.ts` escreve um PDF 1.4 mínimo (Helvetica/WinAnsi com acentos, várias páginas, texto selecionável, caixas de marcação, total com cobertura e linhas de observações), validado com `pdftotext`.
- **XLSX sem SheetJS**: a versão do pacote `xlsx` no npm está defasada em relação às correções do projeto e é pesada para uma aba simples. `src/infrastructure/exports/list-xlsx.ts` escreve o pacote XLSX diretamente (zip sem compressão + XML), com colunas Produto, Marca, Quantidade, Unidade, Preço, Subtotal e Status, preços/quantidades como números formatados (`R$ #,##0.00`), cabeçalho congelado e textos do usuário sempre como célula de texto (nunca fórmula). Validado com openpyxl e LibreOffice.
- **Compartilhamento** (`share-file.ts`): Web Share API com arquivo quando `navigator.canShare({ files })` confirma suporte (seletor nativo do Android com WhatsApp/e-mail), com fallback para download; texto simples compartilha ou copia. Cancelar o seletor não gera erro nem download. Nomes de arquivo legíveis com slug da lista e data.
- **Arquivo `.mercado`** (JSON versionado, `format: "preco-certo.mercado"`, `version: 1`): somente nome da lista e itens (descrição, marca, apresentação, quantidade, unidade, marcado, observação e preço estimado opcional como referência). Sem IDs de origem, compras, gastos ou histórico. Na importação, o preço estimado do arquivo **não** vira observação de preço nem despesa.
- **Importação** com validação completa antes de gravar (formato, versão — arquivo de versão mais nova pede atualização do app —, limites de tamanho/itens, tipos, unidades e valores, com mensagens claras), prévia com confirmação, deduplicação de itens repetidos no arquivo (soma quantidades) e gravação transacional: sempre cria lista nova (nome com sufixo “(importada)” se já existir uma igual, nunca sobrescreve), reutiliza produto/apresentação equivalentes do catálogo (reativando arquivados) e cadastra os que faltarem; item sem apresentação entra como avulso, sem poluir o catálogo.
- **Observação no item da lista**: novo campo opcional `notes` em `ShoppingListItem` (formulário do item, exibição na lista, PDF, texto e `.mercado`), sem migração de schema (campo opcional no registro).
- **Interface**: botão “Compartilhar” na lista aberta e “Importar lista” em Minhas listas, com modais de rodapé fixo (ações sempre visíveis no celular, lição da Etapa 3) e teste E2E em viewport mobile 390×844 baixando os quatro formatos, importando o `.mercado` de volta e rejeitando arquivo inválido.
- Continuam fora do escopo até as próximas etapas: backup completo/restauração, PWA/offline e preços compartilhados entre usuários.

## 13. Registro de implementação — Etapa 6 (PWA, offline, backup e publicação)

Implementado sobre o planejamento acima, sem backend e sem biblioteca nova:

- **Service worker próprio em vez de vite-plugin-pwa/Workbox**: o app não tem rotas de servidor nem conteúdo dinâmico (tudo é IndexedDB local), então offline é precache do app shell + fallback de navegação. Um plugin do Vite (`vite.config.ts`) gera `dist/sw.js` a partir de `src/pwa/sw-template.ts` com a lista real de arquivos do build e versão de cache derivada do conteúdo. Navegação é rede-primeiro com fallback para o `index.html` em cache; assets (com hash no nome) são cache-primeiro. O SW só é registrado em produção (`src/pwa/register.ts`), nunca no dev server.
- **Atualização segura**: a nova versão instala e aguarda; a interface mostra "Nova versão disponível" com **Atualizar/Depois** e só então envia `SKIP_WAITING` e recarrega — a sessão aberta não é quebrada. Caches antigos são apagados na ativação.
- **Instalação**: `public/manifest.webmanifest` (nome, nome curto, `display: standalone`, `lang: pt-BR`, `start_url`/`scope` relativos — funcionam na raiz e em subcaminho como `/Preco-Certo/`) e ícones 192/512 + maskable + apple-touch gerados por `scripts/generate-icons.mjs` (Node puro, sem dependência, mesmo desenho do favicon; `npm run icons`). O convite `beforeinstallprompt` é capturado na inicialização (`src/pwa/install-prompt.ts`) e o botão **Instalar aplicativo** aparece em Configurações quando o navegador oferece, junto de instruções dispensáveis para Android/Chrome e iOS/Safari.
- **Backup completo** (`src/application/services/backup-service.ts`): JSON versionado (`format: "preco-certo.backup"`, `version: 1`, `schemaVersion: 5`, data) com todas as 9 tabelas, incluindo compras e gastos — arquivo privado, distinto do `.mercado` (só uma lista). Compartilhar/baixar reutiliza os fallbacks da Etapa 5. **Restauração** valida formato, versão (arquivo mais novo pede atualização do app), estrutura, IDs únicos e relacionamentos antes de gravar; mostra prévia (data e contagens) e exige confirmação explícita de que substitui os dados atuais; a gravação é uma única transação (limpar + inserir preservando IDs), então qualquer falha mantém os dados atuais intactos.
- **Publicação**: workflow `.github/workflows/deploy-pages.yml` (testes → ícones → build com `VITE_BASE_PATH=/Preco-Certo/` → GitHub Pages). O build padrão usa base relativa e também funciona servido de subcaminho; o dev server continua na raiz. Passo único do dono: Settings → Pages → Source: GitHub Actions; URL esperada `https://nasc007.github.io/Preco-Certo/`. Em HTTPS, o compartilhamento nativo da Etapa 5 volta a ser o caminho preferido automaticamente.
- **Validação**: testes de backup ida-e-volta (exportar → apagar → restaurar → dados equivalentes com IDs preservados), substituição sem mistura, arquivo inválido/versão futura/vínculo quebrado e falha na gravação mantendo os dados atuais. E2E em Chromium headless, viewport mobile 390×844, servindo o build de produção em `/Preco-Certo/`: SW ativado com escopo no subcaminho e precache completo, manifest/ícones acessíveis, lista criada, backup baixado e conferido, recarga **offline** usando listas e restaurando o backup, zero erros de console. A instalação na tela inicial em si depende do aparelho/navegador real e é confirmada no teste manual.
- Com isso a **v1 está completa** (Etapas 1–6). Preços compartilhados (Etapa 7) seguem apenas desenhados na seção 12 do planejamento aprovado, sem implementação.

## 14. Registro de implementação — usabilidade para quem está começando

- **Guia "Como começar"** (`src/features/guide/GettingStartedGuide.tsx`): modal com 5 passos numerados em linguagem simples (cadastrar mercado → montar lista → marcar a compra no mercado → ver quanto gastou → comparar preços), cada um com botão que leva à tela certa. Acessível de forma permanente no painel (botão no destaque) e em Configurações → Ajuda.
- **Checklist de primeiros passos** no painel (`GettingStartedChecklist` + decisão pura em `getting-started.ts`): aparece enquanto falta cadastrar mercado, criar lista ou registrar compra; marca sozinho conforme os dados reais, some quando tudo estiver feito e é dispensável (dispensa persistida no navegador).
- **Produtos comuns prontos** (`src/infrastructure/db/default-products.ts`, schema v7): 28 itens básicos nas categorias prontas, com tamanho de embalagem comum, sem marca e **sem preço** (preço nunca é inventado). Mesmo mecanismo do seed de categorias: marca de versão no `appMeta`, uma única vez por aparelho; quem já usa recebe só os que faltarem (comparação sem acento/caixa, incluindo arquivados) e item excluído/arquivado não volta. A tela de Produtos avisa que são itens prontos editáveis/arquiváveis.
- **Dicas contextuais** (`src/components/Tip.tsx`): item avulso sem cadastro prévio, preço anotado não é gasto, pendências guardadas em lista nova. Dispensáveis, com dispensa persistida por dica.
- **Estados vazios com próximo passo**: `EmptyState` ganhou ação opcional; listas, itens, produtos, supermercados, histórico e comparador dizem o que fazer em seguida com botão, em linguagem simples (ex.: "tamanho da embalagem" em vez de "apresentação" sem explicação).

## 15. Registro de implementação — modo escuro

- **Aparência em Configurações** (`src/pwa/theme.ts`): Claro / Escuro / Automático, padrão automático (`prefers-color-scheme`, reagindo à troca do sistema sem recarregar), escolha persistida em `localStorage` (`preco-certo:theme`). Script inline mínimo no `index.html` aplica o tema antes da primeira pintura (sem piscar tela clara) e o meta `theme-color` acompanha o tema; o `theme_color` do manifest continua o verde padrão.
- **Cores como variáveis**: todas as cores do `src/styles/index.css` viraram variáveis `--pc-*` (tema claro com os valores originais, idêntico ao anterior) redefinidas em `:root[data-theme="dark"]`, junto das cores do `@theme` do Tailwind. Botões/marcas verdes continuam verdes com texto branco no escuro; contrastes principais acima de 6:1. PDF/Excel/texto exportados não usam essas variáveis e continuam claros.
- **Validação**: testes da lógica de preferência/persistência; E2E mobile 390×844 nos dois temas (boas-vindas, painel, configurações com troca e persistência após recarregar, lista aberta, compartilhar, fluxo de compra com rodapé), prints conferidos e zero erros de console.
