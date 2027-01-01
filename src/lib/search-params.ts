/**
 * Parâmetro repetido no endereço (?q=a&q=b) chega como lista, embora a página espere texto. Vale o primeiro.
 * Toda página que lê `searchParams` passa por aqui, menos os anúncios, que tratam a lista em `parseFilters`.
 */
export function single<T extends object>(params: T): T {
  return Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])) as T;
}
