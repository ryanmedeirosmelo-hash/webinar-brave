// Endereço do checkout com o código da venda e as UTMs da página.
// O texto original do link é preservado: nada é reescrito, só acrescentado.

/** Identifica a VSL, a sessão e o segundo do clique. Volta no webhook da venda. */
export const conversionKey = (player: string, session: string, second: number) =>
  `vsl_${player}_${session.replaceAll("-", "")}_${Math.max(0, Math.floor(second))}`;

const OURS = /^vsl_[0-9a-f]{24}_[0-9a-f]{32}_\d+$/;

/** O link já usa o parâmetro para outra coisa? */
export function paramTaken(url: string, param: string): boolean {
  const value = new URL(url).searchParams.get(param);
  return !!value && !OURS.test(value);
}

export function checkoutUrl(url: string, param: string, key: string, pageSearch: string): string {
  const [address, ...hash] = url.split("#");
  const [path, ...query] = address.split("?");
  const taken = paramTaken(url, param);
  // Um código nosso de um clique anterior é trocado; valor vazio também.
  const pairs = query.join("?").split("&").filter((pair) => pair && (taken || pair.split("=")[0] !== param));
  const has = new Set(new URL(url).searchParams.keys());
  new URLSearchParams(pageSearch).forEach((value, name) => {
    if (!/^utm_[a-z0-9_]{1,60}$/.test(name) || !value || has.has(name)) return;
    has.add(name);
    pairs.push(`${name}=${encodeURIComponent(value)}`);
  });
  if (!taken) pairs.push(`${param}=${key}`);
  return path + (pairs.length ? `?${pairs.join("&")}` : "") + (hash.length ? `#${hash.join("#")}` : "");
}
