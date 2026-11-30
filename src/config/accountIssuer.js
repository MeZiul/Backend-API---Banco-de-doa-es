// Better Auth 1.7.7 não envia mais `issuer`, mas Account.issuer é obrigatório e
// compõe a chave única (issuer, accountId). Contas OAuth recebem "oauth:<provider>".
export async function preencherIssuerDaConta(account) {
  if (account.issuer) return;
  return { data: { ...account, issuer: `oauth:${account.providerId}` } };
}
