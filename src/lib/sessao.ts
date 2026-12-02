/**
 * O que o app guarda na sessão do navegador (`sessionStorage`, da aba ou do app aberto): a montagem do
 * repertório, os filtros e a rolagem da lista de músicas, o recado entre telas. Todas as chaves começam
 * com este prefixo; uma memória nova da sessão deve usá-lo, para o "Sair" esquecê-la também.
 */
export const PREFIXO_DA_SESSAO = "repertorio-";

/**
 * Esquece tudo o que o app guardou na sessão. Ao sair da conta: quem entrar depois na mesma aba (num
 * aparelho da paróquia, outra pessoa) começa do zero, sem a montagem de quem saiu. As preferências do
 * aparelho (tamanho da letra, o aviso de instalar) ficam no `localStorage` e não mudam.
 */
export function esquecerASessao() {
  try {
    const chaves: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const chave = sessionStorage.key(i);
      if (chave?.startsWith(PREFIXO_DA_SESSAO)) chaves.push(chave);
    }
    chaves.forEach((chave) => sessionStorage.removeItem(chave));
  } catch {
    // Sem armazenamento: não há o que esquecer.
  }
}
