import test from 'node:test';
import assert from 'node:assert/strict';
import { view } from '../src/lib/table.ts';
import { visibleNav } from '../src/lib/nav.ts';
const rows = [{ name: 'B', due: 900 }, { name: 'A', due: 1000 }, { name: 'C', due: 5 }];
test('sorts money as numbers', () => assert.deepEqual(view(rows, '', 'due', true, 1).rows.map(r => r.due), [5, 900, 1000]));
test('search and page limits', () => { const v = view(rows, 'a', 'name', true, 9); assert.equal(v.current, 1); assert.equal(v.rows.length, 1); });
test('accountant never sees owner links', () => assert.equal(visibleNav('accountant', [{ label: 'Users', to: '/users', ready: true, owner: true }]).length, 0));
