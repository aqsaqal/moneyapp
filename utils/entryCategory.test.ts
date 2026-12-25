import { entryCategory } from './entryCategory';

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.error(`✗ ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
};
const expense = new Set(['food', 'rent', 'other']);
const income = new Set(['salary', 'gift', 'other']);

eq('a fitting pick is kept', entryCategory({ allowed: expense, picked: 'food', guesses: ['rent'] }), { picked: 'food', guess: 'rent' });
eq('an expense pick is dropped on income', entryCategory({ allowed: income, picked: 'food', guesses: ['salary'] }), { picked: null, guess: 'salary' });
eq('an expense guess is skipped on income', entryCategory({ allowed: income, picked: null, guesses: ['food', 'salary'] }), { picked: null, guess: 'salary' });
eq('nothing fits', entryCategory({ allowed: income, picked: 'food', guesses: ['rent', null, undefined] }), { picked: null, guess: null });
eq('a category of both types stays', entryCategory({ allowed: income, picked: 'other', guesses: [] }), { picked: 'other', guess: null });
eq('editing keeps an archived category', entryCategory({ allowed: expense, picked: 'old', original: 'old', guesses: ['food'] }), { picked: 'old', guess: 'food' });
eq('an archived category is dropped when the type changes', entryCategory({ allowed: income, picked: 'old', original: null, guesses: [] }), { picked: null, guess: null });

if (failed) process.exit(1);
console.log('entryCategory: ok');
