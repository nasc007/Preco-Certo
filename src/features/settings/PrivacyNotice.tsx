export const PRIVACY_UPDATED_AT = '29 de dezembro de 2026'
export const PRIVACY_CONTACT_URL = 'https://github.com/nasc007/Preco-Certo/issues'
export const GITHUB_PRIVACY_URL =
  'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement'

/**
 * Aviso de privacidade e LGPD do Preço Certo.
 *
 * O texto descreve somente o comportamento atual da v1: sem conta, sem
 * servidor do aplicativo, sem anúncios, sem analytics e sem cookies
 * próprios. Se uma versão futura tiver login, servidor ou preços
 * compartilhados, este aviso precisa ser atualizado antes da ativação.
 */
function PrivacyNotice() {
  return (
    <div className="privacy-notice" aria-label="Privacidade e LGPD">
      <p className="privacy-updated">Atualizado em {PRIVACY_UPDATED_AT}.</p>

      <h3>Resumo</h3>
      <p>
        O Preço Certo não tem conta, login, servidor próprio, anúncios, ferramentas de
        rastreamento ou cookies próprios. Por isso, não há banner de cookies: o aplicativo não
        acompanha você pela internet.
      </p>
      <p>
        As informações que você digita ficam neste aparelho, no navegador ou no aplicativo
        instalado. O desenvolvedor não recebe, não vê e não consegue apagar remotamente suas
        listas, preços ou compras.
      </p>

      <h3>Quais informações ficam no aparelho</h3>
      <ul>
        <li>produtos, marcas, tamanhos de embalagem e categorias;</li>
        <li>supermercados e qualquer referência de local que você escrever;</li>
        <li>listas, quantidades e observações;</li>
        <li>preços anotados, datas, compras realizadas e gastos;</li>
        <li>preferências simples, como tema claro/escuro, dicas dispensadas e avisos já vistos.</li>
      </ul>
      <p>
        O aplicativo não pede nome, e-mail, telefone, localização, contatos ou dados de
        pagamento. A câmera/galeria só é usada se você escolher lançar uma compra da nota
        fiscal: a foto e o QR code são lidos no próprio aparelho, não são enviados para
        servidor nenhum e não ficam guardados no aplicativo — só entram os itens que você
        conferir e confirmar. Na primeira leitura da foto, os arquivos do leitor de notas são
        baixados deste site e ficam em cache para funcionar offline depois. Evite escrever
        senhas ou informações sensíveis nas observações e nos nomes dos mercados.
      </p>

      <h3>Para que servem</h3>
      <p>
        Essas informações são usadas somente no seu aparelho para montar listas, comparar preços,
        registrar compras, calcular gastos e lembrar suas preferências. Elas não são vendidas nem
        usadas para publicidade ou para criar um perfil sobre você.
      </p>

      <h3>Quando alguma informação sai do aparelho</h3>
      <p>
        Nada é enviado automaticamente. Uma informação só sai quando você escolhe baixar,
        compartilhar ou enviar um arquivo ou texto.
      </p>
      <ul>
        <li>
          <strong>Backup completo:</strong> contém todos os registros, inclusive compras e gastos.
          O arquivo não é criptografado; guarde-o em lugar seguro e não o envie para outras
          pessoas.
        </li>
        <li>
          <strong>Arquivo .mercado, PDF, Excel e texto:</strong> levam as informações da lista que
          você escolheu compartilhar. Confira o conteúdo antes de enviar.
        </li>
        <li>
          <strong>WhatsApp e outros aplicativos:</strong> depois do envio, valem as regras e a
          política de privacidade do aplicativo ou serviço que recebeu o conteúdo.
        </li>
        <li>
          <strong>Consulta da nota na SEFAZ:</strong> se você tocar em buscar os itens pelo QR
          code ou abrir a consulta oficial, a chave de acesso da nota é enviada ao site oficial
          da Secretaria da Fazenda do estado — é a mesma consulta que o QR code do cupom abre
          no navegador. Isso só acontece com o seu toque; a foto da nota nunca é enviada.
        </li>
      </ul>
      <p>
        A página do Preço Certo é hospedada no GitHub Pages. Ao abrir ou atualizar o aplicativo, o
        GitHub pode registrar tecnicamente o endereço IP da visita por segurança, mesmo sem conta
        no GitHub. Isso é feito pelo GitHub, não pelo Preço Certo, e não inclui suas listas ou
        compras. Consulte a{' '}
        <a href={GITHUB_PRIVACY_URL} target="_blank" rel="noreferrer">
          política de privacidade do GitHub
        </a>
        .
      </p>
      <p>
        Para funcionar sem internet, o navegador guarda uma cópia dos arquivos do próprio
        aplicativo. Suas listas e compras não são colocadas nesse cache.
      </p>

      <h3>Por quanto tempo ficam guardadas</h3>
      <p>
        As informações ficam no aparelho até você apagá-las, limpar os dados do navegador,
        desinstalar o aplicativo ou trocar de aparelho/perfil sem restaurar um backup. Arquivos de
        backup ou listas que você baixou ou enviou continuam existindo nos lugares onde foram
        guardados; apagar os dados do aplicativo não apaga essas cópias.
      </p>

      <h3>Seus direitos e como exercê-los</h3>
      <p>
        A LGPD garante direitos como confirmar e acessar informações, corrigir dados incompletos ou
        desatualizados, pedir a eliminação e obter uma cópia em formato utilizável. Como os dados
        estão somente no seu aparelho, você exerce esses direitos diretamente no Preço Certo:
      </p>
      <ul>
        <li>
          <strong>Ver e corrigir:</strong> abra as telas de produtos, mercados, listas, preços e
          histórico e edite os registros.
        </li>
        <li>
          <strong>Obter uma cópia:</strong> use “Baixar meus dados (backup)” nesta tela ou o backup
          completo logo abaixo.
        </li>
        <li>
          <strong>Apagar:</strong> exclua registros nas respectivas telas ou use “Apagar todos os
          dados deste aparelho” nesta tela.
        </li>
      </ul>
      <p>
        Se tiver uma dúvida sobre privacidade ou sobre este aviso, use o{' '}
        <a href={PRIVACY_CONTACT_URL} target="_blank" rel="noreferrer">
          canal do projeto no GitHub
        </a>
        . Esse canal é público: nunca publique backup, lista de compras, endereço, telefone ou
        outra informação pessoal. Você também pode procurar a Autoridade Nacional de Proteção de
        Dados (ANPD) se entender que um direito previsto na LGPD não foi respeitado.
      </p>

      <h3>Segurança</h3>
      <p>
        Proteja o aparelho com senha, biometria ou outro bloqueio e tenha cuidado ao usar um
        aparelho ou perfil de navegador compartilhado: quem tiver acesso a ele poderá abrir o
        Preço Certo e ver os registros. Faça backup de vez em quando, mas trate o arquivo como
        privado.
      </p>

      <h3>Mudanças neste aviso</h3>
      <p>
        Se o Preço Certo ganhar conta, servidor, sincronização ou preços compartilhados entre
        usuários, este aviso será atualizado antes de a novidade ser ativada, explicando o que
        passará a ser coletado, para quê, com quem será compartilhado e quais escolhas você terá.
      </p>
    </div>
  )
}

export default PrivacyNotice
