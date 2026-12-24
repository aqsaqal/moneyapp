import { mergeTabOrders, pinAfterDrop } from '../categoryOrder';

function eq(got: unknown, want: unknown, label: string) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) throw new Error(`${label}: got ${g}, want ${w}`);
}
const only = (all: string[], tab: string[]) => all.filter((x) => tab.includes(x));

eq(mergeTabOrders(['b', 'a'], ['x', 'y']), ['b', 'a'], 'no shared rows: other tab untouched');
{
  // S moved to the top of Expense; Income keeps x, S, y.
  const edited = ['S', 'a', 'b'], other = ['x', 'S', 'y'];
  const m = mergeTabOrders(edited, other);
  eq(only(m, edited), edited, 'edited tab order');
  eq(only(m, other), other, 'other tab order');
}
{
  // Two shared rows swapped: Income follows, its own rows stay in place.
  const edited = ['T', 'a', 'S'], other = ['S', 'x', 'T', 'y'];
  const m = mergeTabOrders(edited, other);
  eq(only(m, edited), edited, 'edited tab order, swapped');
  eq(only(m, other), ['T', 'x', 'S', 'y'], 'other tab order, swapped');
  eq(new Set(m).size, m.length, 'no duplicates');
}
const r = (id: string, isPinned: boolean) => ({ id, isPinned });
eq(pinAfterDrop([r('n', false), r('p', true), r('a', false)], 0), true, 'dropped above a pinned row');
eq(pinAfterDrop([r('a', false), r('p', true)], 1), false, 'pinned row dropped below');
eq(pinAfterDrop([r('p', true), r('b', false), r('a', false)], 1), null, 'ordinary move');
eq(pinAfterDrop([r('p', true), r('q', true), r('a', false)], 1), null, 'move among pinned');
console.log('All categoryOrder cases passed.');
