import { useState } from 'react';
import { view, type Row } from '../lib/table';
type Column<T> = { key: keyof T & string; label: string; money?: boolean; render?: (row: T) => React.ReactNode };
type Props<T> = { columns: Column<T>[]; rows: T[]; loading?: boolean; error?: string; onRetry: () => void; empty: string };

/** Client-side search, sort and paging. Switch to server paging for large lists. */
export function DataTable<T extends Row>({ columns, rows, loading, error, onRetry, empty }: Props<T>) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState({ key: columns[0].key, asc: true });
  const [page, setPage] = useState(1);
  if (loading) return <p className="panel" role="status">Loading records…</p>;
  if (error) return <div className="panel" role="alert"><p>{error}</p><button className="btn-quiet mt-3" onClick={onRetry}>Try again</button></div>;
  if (!rows.length) return <p className="panel">{empty}</p>;
  const v = view(rows, query, sort.key, sort.asc, page);
  return (
    <div className="panel">
      <label className="block max-w-xs">Search<input className="field" value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} /></label>
      <div className="overflow-x-auto"><table className="mt-4 w-full text-left">
        <thead><tr>{columns.map(c => (
          <th key={c.key} className={'border-b border-line p-2 ' + (c.money ? 'money' : '')} aria-sort={sort.key === c.key ? (sort.asc ? 'ascending' : 'descending') : 'none'}>
            <button onClick={() => setSort({ key: c.key, asc: sort.key === c.key ? !sort.asc : true })}>{c.label}{sort.key === c.key ? (sort.asc ? ' ↑' : ' ↓') : ''}</button>
          </th>))}</tr></thead>
        <tbody>{v.rows.map((r, i) => <tr key={String(r.id ?? i)} className="border-b border-line">
          {columns.map(c => <td key={c.key} className={'p-2 ' + (c.money ? 'money' : '')}>{c.render ? c.render(r) : r[c.key]}</td>)}</tr>)}</tbody>
      </table></div>
      {!v.rows.length && <p className="p-2">No matches. Try a different search.</p>}
      <div className="mt-4 flex items-center gap-3">
        <button className="btn-quiet" disabled={v.current === 1} onClick={() => setPage(v.current - 1)}>Previous</button>
        <span>Page {v.current} of {v.pages}</span>
        <button className="btn-quiet" disabled={v.current === v.pages} onClick={() => setPage(v.current + 1)}>Next</button>
      </div>
    </div>);
}
