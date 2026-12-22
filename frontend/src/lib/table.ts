export type Row = Record<string, string | number>;
export function view<T extends Row>(rows: T[], query: string, sortKey: keyof T, ascending: boolean, page: number, size = 10) {
  const q = query.trim().toLowerCase();
  const found = rows.filter(r => !q || Object.values(r).some(v => String(v).toLowerCase().includes(q)));
  found.sort((a, b) => {
    const x = a[sortKey], y = b[sortKey];
    const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    return ascending ? d : -d;
  });
  const pages = Math.max(1, Math.ceil(found.length / size));
  const current = Math.min(Math.max(1, page), pages);
  return { rows: found.slice((current - 1) * size, current * size), pages, current };
}
export const ugx = (n: number) => 'UGX ' + n.toLocaleString('en-UG');
