export interface Group { key: string; label: string; cents: number; /** Linha que soma os que ficaram de fora. */ rest?: true }

/**
 * Soma por `key` (dois grupos podem ter o mesmo rótulo) e devolve os maiores. O que passa do limite vira uma
 * linha só, "Outros N", para a soma das linhas ser sempre o total. Um grupo sozinho nunca vira "Outros 1".
 */
export function topGroups(items: Group[], limit = 8, rest: (n: number) => string = (n) => `Outros ${n}`): Group[] {
  const sums = new Map<string, Group>();
  for (const { key, label, cents } of items) {
    const g = sums.get(key);
    if (g) g.cents += cents; else sums.set(key, { key, label, cents });
  }
  const all = [...sums.values()].sort((a, b) => b.cents - a.cents);
  if (all.length <= limit + 1) return all;
  const others = all.slice(limit);
  return [...all.slice(0, limit), { key: "\0outros", label: rest(others.length), cents: others.reduce((n, g) => n + g.cents, 0), rest: true }];
}
