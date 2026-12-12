/** A API do Supabase devolve no máximo 1000 linhas por consulta (max_rows). */
const PAGE = 1000;

type PageResult<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/**
 * Busca em páginas de 1000 até `max` linhas. `page(from, to)` precisa montar uma
 * consulta NOVA a cada chamada (com ordem estável) e aplicar `.range(from, to)`.
 */
export async function fetchAll<T>(
  page: (from: number, to: number) => PageResult<T>,
  max = 5000,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; from < max; from += PAGE) {
    const to = Math.min(from + PAGE, max) - 1;
    const { data, error } = await page(from, to);
    if (error) return { data: rows, error };
    rows.push(...(data ?? []));
    if (!data || data.length < to - from + 1) break;
  }
  return { data: rows, error: null };
}
