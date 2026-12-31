/** Lê uma consulta inteira em páginas. Erro em qualquer página interrompe tudo: nunca devolve lista parcial. */
export const PAGE_ROWS = 1000;

interface Page<T> { data: T[] | null; error: { message: string; code?: string } | null; count?: number | null }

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

export interface PageOf<T> { rows: T[]; total: number; page: number; pages: number }

/**
 * Uma página de lista, com o total de linhas. `query(from, to)` segue as regras de `fetchAll`.
 * Página inválida ou além do fim volta para a primeira. Erro lança: nunca vira lista vazia.
 */
export async function fetchPage<T>(raw: string | undefined, size: number, query: (from: number, to: number) => PromiseLike<Page<T>>): Promise<PageOf<T>> {
  const page = /^[1-9]\d{0,5}$/.test(raw ?? "") ? Number(raw) : 1;
  const { data, error, count } = await query((page - 1) * size, page * size - 1);
  if (page > 1 && (error?.code === "PGRST103" || data?.length === 0)) return fetchPage(undefined, size, query);
  if (error || !data || count == null) {
    console.error("[banco] lista paginada", error?.code ?? "sem total");
    throw new Error("Falha ao consultar a lista");
  }
  return { rows: data, total: count, page, pages: Math.max(1, Math.ceil(count / size)) };
}
