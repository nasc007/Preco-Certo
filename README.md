# Preço Certo

Aplicativo mobile-first para organizar compras de supermercado, acompanhar preços e entender gastos, pensado para ser fácil de usar também por pessoas leigas. Funciona sem conta e sem servidor: produtos, categorias, supermercados, listas, preços anotados e compras realizadas ficam salvos localmente no aparelho.

**Usar agora:** <https://nasc007.github.io/Preco-Certo/> — abra no celular e instale na tela inicial (menu ⋮ → **Instalar aplicativo** no Android; **Compartilhar → Adicionar à Tela de Início** no iPhone). Depois, abra sempre pelo ícone: os dados ficam salvos naquele aparelho/navegador e o app funciona sem internet. Na primeira abertura, um guia **Como começar** e um checklist de primeiros passos mostram o caminho, e o app já vem com categorias e produtos comuns prontos para usar.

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
- Vitest, fake-indexeddb, jsdom e Testing Library para os testes automatizados.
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
  pwa/                 # service worker, registro/atualização e convite de instalação
  styles/              # estilos globais e tokens visuais
public/                # manifest do PWA e ícones
scripts/               # geração dos ícones do PWA (sem dependências)
tests/                 # testes unitários, integração e navegador
```

## Persistência, privacidade e LGPD

Os registros de catálogo, listas, preços observados e compras ficam no IndexedDB do perfil atual do navegador; preferências simples (tema, dicas e avisos dispensados) ficam no armazenamento local do navegador. Não há conta, servidor do aplicativo, anúncios, analytics, rastreamento ou cookies próprios — por isso não há banner de cookies. Os dados não são enviados automaticamente e não acompanham o usuário para outro dispositivo ou perfil; eles só saem do aparelho quando a pessoa escolhe baixar, compartilhar ou enviar um arquivo/texto. Limpar os dados do navegador pode removê-los.

Em **Configurações → Privacidade e LGPD** está o aviso completo, em linguagem simples: quais informações ficam no aparelho, para que servem, quando podem sair (backup, `.mercado`, PDF, Excel, texto e aplicativos escolhidos pela pessoa), o registro técnico de IP feito pelo GitHub Pages ao abrir/atualizar a página, retenção, segurança, canal de contato e como exercer direitos de acesso, correção, cópia/portabilidade e eliminação diretamente no aplicativo. Na mesma tela é possível **baixar todos os dados em backup** e **apagar todos os dados deste aparelho** após confirmação; a exclusão não apaga backups ou arquivos já baixados/enviados. O mesmo aviso está em [`PRIVACIDADE.md`](PRIVACIDADE.md).

Em **Configurações → Backup e restauração** é possível baixar/compartilhar um backup completo (arquivo JSON privado e não criptografado, com compras e gastos) e restaurá-lo depois — a restauração mostra um resumo e só substitui os dados atuais após confirmação. Não confunda com o arquivo `.mercado`, que leva só uma lista e pode ser compartilhado.

## Escopo atual

Implementados: cadastro, edição, pesquisa, filtros e arquivamento de produtos comerciais, apresentações, categorias e supermercados. O menu **Categorias** gerencia as categorias (criar, renomear, arquivar e excluir movendo os produtos ou deixando-os sem categoria); o app já vem com uma lista pronta das categorias de supermercado mais utilizadas, aplicada uma única vez por aparelho, e o usuário cadastra as suas quando precisar. Para quem está começando, o painel mostra um checklist de primeiros passos, há um guia **Como começar** (no painel e em Configurações) em linguagem simples, dicas curtas nos pontos de dúvida, tema claro/escuro/automático em **Configurações → Aparência** (padrão automático, seguindo o aparelho, escolha salva neste aparelho) e 28 produtos comuns já cadastrados (arroz, leite, ovos…), sem marca e sem preço, editáveis/arquiváveis — aplicados uma única vez por aparelho, sem duplicar e sem voltar se excluídos. Também estão disponíveis listas com itens cadastrados ou avulsos e registro local de preços por produto, apresentação e supermercado. O comparador normaliza massa, volume e unidade, indica a atualidade dos registros e estima cestas com cobertura explícita; também permite simular a divisão da lista entre dois supermercados. Registrar preço não cria compra nem despesa. Os preços reais pagos em compras registradas — inclusive as lançadas da nota (PDF/XML/QR/foto), mesmo antigas — alimentam a comparação como observação daquele mercado/data, sem duplicar observação já gravada; item de compra sem produto cadastrado na base fica fora e a tela do comparador avisa quantos são e o que falta. Em **Comparar lista**, o seletor próprio do app (painel inferior, sem o menu nativo do Android) mostra as listas e, em grupo separado, as **compras lançadas (da nota e do histórico)**, cada compra com mercado em destaque e data · itens · total na linha secundária — selecionar uma compra compara a cesta dela (itens e quantidades) nos mercados, incluindo o preço real pago, sem criar lista nem duplicar dados; item sem produto da base aparece marcado como fora da comparação. No detalhe de qualquer compra do Histórico (e pelo atalho no comparador), o botão “Criar lista desta compra” gera uma lista nova com os mesmos itens e quantidades (nome sugerido para o mês seguinte, editável e confirmado antes de salvar; toque repetido com o mesmo nome não duplica), com produtos ligados à base quando existem e itens avulsos quando não — nenhum preço é inventado, a estimativa usa só preço real já conhecido, inclusive para item por kg/litro/unidade. A tela de comparação é enxuta: só mercados com preço para a cesta viram cartão (total, cobertura e selo de menor custo apenas quando há outro mercado completo para comparar), mercados sem cobertura viram uma linha resumo, o detalhe item a item começa recolhido atrás de “Ver itens” e a simulação de divisão entre dois mercados só aparece quando pelo menos dois mercados têm preços para a cesta.

Etapa 3 (compras realizadas e dashboard financeiro): a partir de uma lista (botão “Iniciar compra”) ou como compra avulsa (Histórico → “Registrar compra”), o usuário confirma o supermercado, marca itens como comprados informando quantidade e preço pago, marca itens não encontrados e acompanha o total parcial. Ao finalizar, a compra e seus itens são gravados em transação, separados da lista e dos preços observados; itens pendentes/não encontrados podem ser transferidos para uma nova lista (a lista de origem não é alterada) e, com opt-in, os preços pagos de itens do catálogo são salvos como observações de preço, sem duplicar observação idêntica. O Histórico lista as compras, mostra detalhes e permite corrigir (mercado, data, itens, quantidades e preços) ou excluir com confirmação. O Dashboard mostra gastos do mês e do mês anterior com variação percentual, quantidade de compras, ticket médio, mercado onde mais gastou, produtos que mais consumiram dinheiro, gastos por supermercado, gráfico de evolução dos últimos 6 meses e últimas compras — sempre a partir de compras finalizadas, sem dados de exemplo.

Lançar da nota fiscal (Histórico → “Lançar da nota (PDF/XML/QR/foto)”): o jeito mais fácil, destacado no topo da tela, é **apontar a câmera do celular para o QR code da nota** — ela abre a consulta oficial com a lista de compras; lá, **Imprimir → Salvar como PDF** e importar o PDF no app. O caminho recomendado dentro do app é **importar o PDF da consulta da nota** (“Importar PDF ou XML da nota”, aceita também XML e .txt/.html salvos da consulta), lido só no aparelho (pdf.js do próprio site, baixado sob demanda e fora do precache) e caindo na prévia editável com mercado, itens, total, pagamento e chave (aviso de duplicidade pela chave; PDF sem texto extraível ou arquivo que não é NFC-e é recusado com explicação e dica). O app não baixa nada sozinho da SEFAZ — o navegador não deixa outro site ler a página dela e não há servidor por trás; quem salva é a pessoa, na consulta oficial aberta pelo QR code/chave: **Imprimir → Salvar como PDF** (funciona mesmo quando o estado não deixa baixar o XML sem certificado), download do XML quando a UF oferece, ou selecionar tudo na página, copiar e colar no app. O QR code da NFC-e continua disponível — escanear ao vivo pela câmera (retrato 960×1280 ideal, sem zoom forçado — zoom digital borrava a imagem — e exibição sem recorte/ampliação, foco contínuo quando o aparelho expõe, quadro-guia na tela, BarcodeDetector preferencial e jsQR com várias escalas e recortes centrais de zoom digital; em celular com várias câmeras, elas são enumeradas após a permissão, a traseira principal é preferida (nos labels genéricos, a de menor índice, ex. “camera 0, facing back”), evitando ultrawide/macro/tele pelo label, ponto de foco central é aplicado quando o aparelho expõe, e o botão “Trocar câmera” alterna entre todas as câmeras de vídeo até achar a que foca no QR pequeno — a tela mostra a câmera real em uso (lida do track ativo), a resolução e a versão do app, e o botão “Copiar diagnóstico” copia versão, câmeras enumeradas, câmera em uso, resolução, zoom/foco e capacidades (sem dados pessoais) para diagnosticar lente errada ou versão antiga em cache), fotografar/escolher a foto do QR code ou digitar/colar a chave de acesso de 44 números (dígito verificador conferido, chave inválida recusada). O QR code não contém os itens, só a URL oficial de consulta da SEFAZ com a chave; ao identificar a nota (scanner, foto/galeria do QR ou chave manual), um cartão de próximo passo aparece em destaque no topo da tela, com rolagem automática até ele: “Nota identificada! Próximo passo: abrir a consulta oficial, salvar em PDF e importar aqui”, com botão principal grande “Abrir consulta oficial” (nova aba, app preservado atrás), secundário “Já tenho o PDF — importar” levando direto ao importador e, só como tentativa honesta, “Tentar buscar os itens sozinho (a SEFAZ costuma bloquear)” — ao tocar nela, a chave é enviada ao site oficial (avisado na tela, só com o toque); as demais opções (PDF/XML, colar conteúdo, foto/OCR, chave manual) continuam visíveis. Como as SEFAZ não liberam CORS, um site estático sem servidor em geral não consegue ler a página da consulta direto — nesse caso o app diz isso claramente, oferece abrir a consulta oficial em nova aba e aceita importar o PDF, colar o conteúdo da página (texto copiado, HTML ou XML da NFC-e), interpretado no aparelho. A foto do cupom inteiro com OCR em português (Tesseract.js, arquivos do próprio site baixados sob demanda na primeira leitura — cerca de 5 MB —, depois em cache offline; a foto nunca é enviada nem guardada) continua como alternativa. Em todos os caminhos abre a mesma prévia totalmente editável: supermercado reconhecido/existente ou novo, data, itens com quantidade/unidade/preço casados com produtos por nome parecido, com resumo de quantos casaram com a base e quantos são novos e ações em lote “Cadastrar todos os produtos novos”/“Não cadastrar os novos” (ajuste fino continua item a item; item repetido na mesma nota vira um produto só, já com a observação de preço daquele mercado), desconto, total com conferência da soma e aviso de divergência, forma de pagamento e aviso se a mesma chave já foi lançada. Nada é salvo antes da confirmação; ao confirmar, cria a compra no histórico (desconto, pagamento e chave guardados) e, com opt-in, salva os preços pagos como observações.

Etapa 5 (compartilhamento, PDF e Excel): na lista aberta, o botão “Compartilhar” exporta a lista em PDF (nome, data, itens, quantidades/unidades, preços estimados com mercado/data da última observação, total estimado com cobertura explícita e espaço para observações), planilha Excel .xlsx (Produto, Marca, Quantidade, Unidade, Preço, Subtotal e Status, com preços como números formatados), arquivo `.mercado` (JSON versionado só com o necessário para reconstruir a lista, sem compras/gastos/histórico) e texto simples para colar no WhatsApp. Compartilhar usa a Web Share API com arquivo quando o aparelho suporta (seletor nativo com WhatsApp, e-mail etc.); sem suporte (por exemplo, acesso pela rede local sem HTTPS), o texto ganha botão **Enviar no WhatsApp** e copiar usa caminho alternativo, e os arquivos caem para download com aviso explicativo; cada formato também tem botão “Baixar”. Preço estimado vem somente do último preço observado conhecido do produto/apresentação (normalizado pelo conteúdo quando a apresentação é outra); item sem preço conhecido fica sem valor e fora do total, com a cobertura sempre indicada. Em “Minhas listas”, o botão “Importar lista” lê um arquivo `.mercado`, valida formato/versão com mensagens claras em caso de arquivo inválido, mostra prévia (nome, itens e repetições juntadas) e só grava após confirmação: cria sempre uma lista nova (nome ajustado com “(importada)” se já existir uma igual, sem sobrescrever nada), reutiliza produto/apresentação equivalentes do catálogo e cadastra os que faltarem, em uma única transação. Itens da lista ganharam campo de observação opcional, que viaja no `.mercado`, no PDF e no texto. PDF e XLSX são gerados localmente por código próprio, sem biblioteca nova (ver `docs/arquitetura-tecnica.md`, seção 12).

Etapa 6 (PWA, offline, backup e publicação): o app é instalável na tela inicial (manifest + ícones próprios, botão de instalação quando o navegador oferece e instruções para Android/iOS em Configurações), funciona offline depois da primeira visita (service worker próprio com precache do app shell e aviso de nova versão com botão Atualizar — a sessão aberta nunca é quebrada) e tem backup completo/restauração em Configurações (JSON versionado com todas as tabelas, validação completa, prévia com contagens e restauração transacional que preserva IDs; se falhar, os dados atuais ficam intactos). A publicação é pelo GitHub Pages a partir deste repositório (ver abaixo).

Privacidade/LGPD: aviso completo em **Configurações → Privacidade e LGPD** e em [`PRIVACIDADE.md`](PRIVACIDADE.md), com baixar todos os dados em backup e apagar todos os dados do aparelho após confirmação, sem banner de cookies porque não há rastreamento nem cookies próprios.

Ainda fora do escopo: preços compartilhados entre usuários (Etapa 7, apenas desenhada) e qualquer login/backend. Se essa fase um dia for aprovada, o aviso de privacidade e as escolhas da pessoa usuária precisam ser atualizados antes da ativação. Não há dados de exemplo de listas, preços ou compras: os únicos registros iniciais são as categorias e os produtos comuns prontos, sem marca e sem preço, editáveis e excluíveis pelo usuário.

## Publicar e instalar (GitHub Pages)

O workflow `.github/workflows/deploy-pages.yml` testa, gera o build com base `/Preco-Certo/` e publica no GitHub Pages a cada push na `main`.

**Passo único do dono do repositório:** em **Settings → Pages → Build and deployment → Source**, selecionar **GitHub Actions**. Depois disso, a URL pública é:

<https://nasc007.github.io/Preco-Certo/>

No celular, abra essa URL no Chrome (Android) e toque em **Instalar aplicativo** (menu ⋮ ou o botão em Configurações do app). No iPhone/iPad, abra no Safari, toque em **Compartilhar → Adicionar à Tela de Início**. Na primeira abertura pelo navegador, o próprio app mostra um aviso pedindo para instalar e abrir pelo ícone (uma única vez; dá para continuar no navegador). Instalado, o Preço Certo abre como aplicativo e funciona sem internet; os dados continuam salvos só naquele aparelho/navegador, então faça backup de vez em quando em Configurações.

Para gerar os ícones do PWA novamente: `npm run icons` (script sem dependências, a partir do desenho do favicon).

O planejamento técnico aprovado está em [`docs/arquitetura-tecnica.md`](docs/arquitetura-tecnica.md).
