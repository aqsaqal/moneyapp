import assert from 'node:assert/strict';
import { dateText, intlLocale, isRtlLocale, latinDigits, numberLocale, numericDate } from './intlLocale';

const day = new Date(2026, 11, 25);
const month = (l: string) => day.toLocaleDateString(intlLocale(l), { month: 'long' });

assert.equal(month('ar-SA'), 'ديسمبر');
assert.equal(month('ur-PK'), 'دسمبر');
assert.match(month('fa-IR'), /دسامبر/);
assert.equal(day.toLocaleDateString(intlLocale('ar-SA'), { day: 'numeric' }), '25');
assert.equal(day.toLocaleDateString(intlLocale('fa-IR'), { day: 'numeric' }), '25');
assert.equal(new Intl.NumberFormat(intlLocale('ar-SA'), { minimumFractionDigits: 2 }).format(1234.5), '1,234.50');
for (const l of ['en-US', 'de-DE', 'he-IL', 'th-TH']) assert.equal(intlLocale(l), l);
assert.equal(intlLocale(undefined), undefined);
assert.deepEqual(['ar-SA', 'he-IL', 'fa-IR', 'ur-PK', 'en-US', 'uz-UZ'].map(isRtlLocale), [true, true, true, true, false, false]);
assert.equal(isRtlLocale(undefined), false);
assert.equal(latinDigits('٢٥ ديسمبر ۲۰۲۶'), '25 ديسمبر 2026');
assert.equal(latinDigits('25 Dec 2026'), '25 Dec 2026');
assert.equal(dateText(day, 'en-US', { month: 'short', day: 'numeric' }), 'Dec 25');
assert.match(dateText(day, 'ar-SA', { month: 'long', year: 'numeric' }), /ديسمبر 2026/);
assert.equal(new Intl.NumberFormat(numberLocale('ur-PK')).format(1234.5), '1,234.5');
assert.equal(numberLocale('de-DE'), 'de-DE');
assert.match(numericDate(day, 'ar-SA'), /2026/);
assert.equal(numericDate(day, 'en-US'), day.toLocaleDateString());
console.log('intlLocale: ok');
