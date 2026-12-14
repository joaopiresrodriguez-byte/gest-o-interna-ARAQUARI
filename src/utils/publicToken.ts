// Token de pagina publica (portal/BC/solicitacao): captura o ?token= da URL
// uma vez, guarda na sessao do navegador e limpa a barra de enderecos
// (historico, logs e referrer nao vazam mais o codigo).
export function capturePublicToken(tokenFromUrl: string | null, storageKey: string): string {
  try {
    if (tokenFromUrl) {
      sessionStorage.setItem(storageKey, tokenFromUrl);
      const url = new URL(window.location.href);
      url.searchParams.delete('token');
      const clean = url.pathname + (url.search ? url.search : '');
      window.history.replaceState({}, '', clean);
      return tokenFromUrl;
    }
    return sessionStorage.getItem(storageKey) || '';
  } catch {
    return tokenFromUrl || '';
  }
}
