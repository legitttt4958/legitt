// Endereço do site público (verificação e pedido de autenticação).
/** Onde o site está publicado hoje. */
export const SITE = "https://legitttt4958.github.io/legitt/verificar/";
/** O QR fica impresso para sempre no certificado: só liga com o endereço definitivo. */
export const ENDERECO_DEFINITIVO = false;

export const linkDoPedido = (id: string) => `${SITE}#/pedido/${id}`;
/** Conteúdo do QR do certificado, ou vazio enquanto o endereço não for definitivo. */
export const linkDoQr = (c: { id: string; codigo: string | null }) =>
  ENDERECO_DEFINITIVO && c.codigo ? `${SITE}#/${c.id}/${c.codigo.replace(/[^A-Za-z0-9]/g, "")}` : "";
