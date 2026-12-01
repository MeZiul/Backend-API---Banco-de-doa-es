const ISSUERS = new Map([
  ["credential", "local:credential"],
  ["google", "https://accounts.google.com"],
]);

// Account.issuer é obrigatório e compõe a chave única (issuer, accountId).
export async function preencherIssuerDaConta(account) {
  if (account.issuer) return;
  const issuer = ISSUERS.get(account.providerId) ?? `oauth:${account.providerId}`;
  return { data: { ...account, issuer } };
}
