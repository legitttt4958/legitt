/**
 * Portal Legitt · envio de certificados pelo Gmail e arquivo no Google Drive
 *
 * Este script roda na conta Google da Legitt, de graça. O portal manda o PDF
 * do certificado; o script envia o e-mail pelo Gmail e guarda o PDF e as fotos
 * numa pasta do Drive. Ninguém precisa da senha do Gmail.
 *
 * Como instalar: veja portal/apps-script/LEIAME.md (passo a passo).
 * O segredo combinado com o portal fica em Configurações do projeto ›
 * Propriedades do script, com o nome SEGREDO. Nunca escreva o segredo aqui.
 */

var PASTA_PRINCIPAL = 'Legitt · Certificados';

function doPost(e) {
  var segredo = PropertiesService.getScriptProperties().getProperty('SEGREDO');
  var d;
  try {
    d = JSON.parse(e.postData.contents);
  } catch (erro) {
    return responder({ ok: false, erro: 'pedido inválido' });
  }
  if (!segredo || !d || d.segredo !== segredo) return responder({ ok: false, erro: 'segredo' });

  try {
    var r = { ok: true };
    var anexo = d.anexo
      ? Utilities.newBlob(Utilities.base64Decode(d.anexo.base64), d.anexo.tipo || 'application/pdf', d.anexo.nome || 'certificado.pdf')
      : null;

    if (d.acao === 'enviar' || d.acao === 'testar') {
      // GmailApp envia pela própria caixa do Gmail (fica em Enviados), como um e-mail escrito à mão
      GmailApp.sendEmail(d.para, d.assunto, d.texto, {
        htmlBody: d.html,
        name: 'Legitt',
        attachments: anexo ? [anexo] : []
      });
      r.restantes = MailApp.getRemainingDailyQuota();
    }

    if (d.arquivar && anexo) {
      var pasta = pastaDoAno();
      var arquivo = pasta.createFile(anexo);
      r.drive_url = arquivo.getUrl();
      var fotos = d.fotos || [];
      if (fotos.length) {
        var pastaFotos = pasta.createFolder(String(d.id || 'certificado') + ' · fotos');
        for (var i = 0; i < fotos.length; i++) {
          pastaFotos.createFile(Utilities.newBlob(Utilities.base64Decode(fotos[i]), 'image/jpeg', 'foto-' + (i + 1) + '.jpg'));
        }
      }
    }
    return responder(r);
  } catch (erro) {
    return responder({ ok: false, erro: String(erro && erro.message || erro) });
  }
}

/** Abrir o endereço no navegador só mostra que o script está no ar. */
function doGet() {
  return responder({ ok: true, servico: 'Portal Legitt' });
}

function pastaDoAno() {
  var raiz = acharOuCriar(DriveApp.getRootFolder(), PASTA_PRINCIPAL);
  return acharOuCriar(raiz, String(new Date().getFullYear()));
}

function acharOuCriar(mae, nome) {
  var it = mae.getFoldersByName(nome);
  return it.hasNext() ? it.next() : mae.createFolder(nome);
}

function responder(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Rode uma vez pelo editor (botão Executar) para o Google pedir as permissões. */
function autorizar() {
  GmailApp.getAliases();
  MailApp.getRemainingDailyQuota();
  DriveApp.getRootFolder();
}
