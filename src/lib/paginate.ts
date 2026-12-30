/** Lê uma consulta inteira em páginas. Erro em qualquer página interrompe tudo: nunca devolve lista parcial. */
export const PAGE_ROWS = 1000;

interface Page<T> { data: T[] | null; error: { message: string } | null; count?: number | null }

/** `page(from, to)` precisa ter ordem estável (chave única no fim) e pedir `count: "exact"`. */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<Page<T>>): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    const { data, error, count } = await page(out.length, out.length + PAGE_ROWS - 1);
    if (error || !data) throw new Error(error?.message ?? "Consulta sem resposta.");
    if (count == null) throw new Error("Consulta sem total: não dá para saber se veio completa.");
    out.push(...data);
    // O servidor pode devolver páginas menores que o pedido; o total diz quando acabou.
    if (data.length === 0 || out.length >= count) return out;
  }
}

/** Divide listas grandes de ids: um filtro `in` com milhares deles não cabe na URL. */
export function chunks<T>(list: T[], size = 100): T[][] {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
}
