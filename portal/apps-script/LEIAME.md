# Envio pelo Gmail e arquivo no Google Drive

O portal envia o certificado pelo Gmail da Legitt e guarda o PDF e as fotos no
Google Drive. Ele faz isso por um script gratuito do Google (Google Apps Script),
que roda na conta Google da própria Legitt. A senha do Gmail nunca é pedida nem
guardada.

O jeito mais fácil é seguir o passo a passo dentro do portal:
**Administração › Gmail e Drive**. Lá você copia o script e o segredo com um toque.

## Passo a passo (no computador, uns 10 minutos)

1. Entre no Google com a conta Gmail da Legitt e abra https://script.google.com.
   Toque em **Novo projeto**.
2. Apague tudo o que estiver no editor. No portal, toque em **Copiar o script** e
   cole no editor. Dê o nome **Portal Legitt** ao projeto e salve (ícone de disquete).
   O script é o arquivo `Codigo.gs`, nesta mesma pasta.
3. No menu da esquerda, abra **Configurações do projeto** (engrenagem). Em
   **Propriedades do script**, toque em **Adicionar propriedade**:
   - Nome: `SEGREDO`
   - Valor: o segredo que o portal mostra (botão **Copiar o segredo**)

   Salve. O segredo nunca vai no código nem no GitHub.
4. Volte ao editor. No alto, escolha a função **autorizar** e toque em **Executar**.
   O Google pede permissão para enviar e-mails e usar o Drive. Escolha a conta da
   Legitt e toque em **Avançado › Acessar Portal Legitt › Permitir**.
   (O aviso de "app não verificado" aparece porque o script é seu e não é
   publicado para outras pessoas.)
5. Toque em **Implantar › Nova implantação**. Na engrenagem, escolha **App da Web**.
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**

   Toque em **Implantar**. "Qualquer pessoa" é necessário para o portal conseguir
   chamar o script. Sem o segredo, o script recusa qualquer pedido.
6. Copie o **URL do app da Web** (termina em `/exec`), cole no portal e toque em
   **Ligar**. Depois toque em **Mandar e-mail de teste para mim** para conferir.

## Bom saber

- O Gmail comum envia até 100 e-mails por dia. O portal para em 95 e avisa;
  nesse caso, baixe o PDF e envie depois.
- Os arquivos ficam no Drive da Legitt, na pasta **Legitt · Certificados**,
  separados por ano, com as fotos de cada certificado numa subpasta.
- Para trocar o segredo, faça de novo os passos 3 e 6 com um segredo novo do portal
  (**Configurar de novo**).
- Se mudar o script, use **Implantar › Gerenciar implantações › editar › Nova
  versão**, para manter o mesmo endereço.
  Depois de trocar o script, rode **autorizar** de novo antes de implantar.
- O envio usa o `GmailApp`: a mensagem aparece em **Enviados** e tem menos chance de
  cair no spam. Por isso o Google pede acesso ao Gmail na autorização.
