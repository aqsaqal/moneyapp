// An account's balance as a line, with dates below it and a line at zero when
// the balance went under. SVG and not the chart library: on Android that one
// sometimes stayed empty when the page slid in. With `onScrub`, a finger on it picks a day.

import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Line, Path } from 'react-native-svg';
import { theme } from '@/constants/theme';
import type { CurrencyCode } from '@/constants/currency';
import { firstOf } from '@/components/MonthPage';
import { useOwnMoney } from '@/hooks/useOwnMoney';
import { thinned, type BalancePoint } from '@/utils/accountHistory';
import { RTL, mirrored } from '@/utils/direction';
import { monthKey } from '@/utils/format';
import { getLocale } from '@/utils/i18n';
import { dateText } from '@/utils/intlLocale';

const DAY = 86_400_000;

export function BalanceChart({ days, color, currency, height, picked, onScrub }: {
  days: BalancePoint[];
  color: string;
  currency: CurrencyCode;
  height: number;
  /** The day under the finger. */
  picked?: BalancePoint | null;
  onScrub?: (day: BalancePoint | null) => void;
}) {
  const own = useOwnMoney();
  const [width, setWidth] = useState(0);
  const points = useMemo(() => thinned(days, 400), [days]);

  const first = days[0].date;
  const span = Math.max(1, days[days.length - 1].date - first);
  const low = days.reduce((m, p) => Math.min(m, p.balance), Infinity);
  const high = days.reduce((m, p) => Math.max(m, p.balance), -Infinity);
  // A little air above and below, also for a line that never moves.
  const air = (high - low) * 0.06 || Math.max(1, Math.abs(high) * 0.1);
  const top = high + air;
  const bottom = low - air;
  const xOf = (date: number) => ((date - first) / span) * width;
  const yOf = (value: number) => ((top - value) / (top - bottom)) * height;

  const gesture = useMemo(() => {
    const pick = (x: number) => {
      if (!width) return;
      const part = Math.min(1, Math.max(0, (RTL ? width - x : x) / width));
      onScrub?.(days[Math.round(part * (days.length - 1))]);
    };
    const pan = () => Gesture.Pan()
      .runOnJS(true)
      .onStart((e) => pick(e.x))
      .onUpdate((e) => pick(e.x))
      .onFinalize(() => onScrub?.(null));
    // Sideways at once, or after holding still; up and down scrolls the page.
    return Gesture.Race(pan().activeOffsetX([-6, 6]).failOffsetY([-12, 12]), pan().activateAfterLongPress(180));
  }, [days, width, onScrub]);

  // A zero line would give a debt away.
  const zero = !own.hidden && low < 0 && high > 0;

  const line = points.map((p, i) => `${i ? 'L' : 'M'}${xOf(p.date).toFixed(1)},${yOf(p.balance).toFixed(1)}`).join(' ');

  const chart = (
    <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={[{ height }, mirrored]}>
        {width > 0 && (
          <Svg width={width} height={height}>
            <Path d={`${line} L${width},${height} L0,${height} Z`} fill={color} fillOpacity={0.2} />
            {zero && <Line x1={0} x2={width} y1={yOf(0)} y2={yOf(0)} stroke={theme.text3} strokeWidth={1} strokeDasharray="3 3" />}
            <Path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
          </Svg>
        )}
      </View>
      {zero && (
        <Text pointerEvents="none" style={[styles.zeroText, { top: yOf(0) - 15 }]}>{own.money(0, currency, 0)}</Text>
      )}
      {picked && width > 0 && (
        <>
          <View pointerEvents="none" style={[styles.marker, { start: xOf(picked.date) - 0.5, height }]} />
          <View pointerEvents="none" style={[styles.dot, { start: xOf(picked.date) - 6, top: yOf(picked.balance) - 6 }]} />
        </>
      )}
    </View>
  );

  return (
    <View>
      {onScrub ? <GestureDetector gesture={gesture}>{chart}</GestureDetector> : chart}
      <Dates from={days[1]?.date ?? first} to={days[days.length - 1].date} />
    </View>
  );
}

/** Dates for a month, each month's name for a year, else four months. */
function Dates({ from, to }: { from: number; to: number }) {
  const text = (d: Date, o: Intl.DateTimeFormatOptions) => dateText(d, getLocale(), o);
  const four = (o: Intl.DateTimeFormatOptions) => (
    <View style={[styles.dates, { justifyContent: 'space-between' }]}>
      {[0, 1, 2, 3].map((i) => (
        <Text key={i} style={styles.date} numberOfLines={1}>{text(new Date(from + ((to - from) * i) / 3), o)}</Text>
      ))}
    </View>
  );
  const months: { key: string; days: number }[] = [];
  for (let d = new Date(from); d.getTime() <= to + 1; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    const end = Math.min(to, new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime());
    months.push({ key: monthKey(d), days: Math.max(1, Math.round((end - d.getTime()) / DAY)) });
  }
  if (to - from < 62 * DAY) return four({ month: 'short', day: 'numeric' });
  if (months.length > 12) return four({ month: 'short', year: 'numeric' });
  return (
    <View style={styles.dates}>
      {months.map((m) => (
        // As wide as the month is on the chart; one that just began has no room.
        <View key={m.key} style={{ flex: m.days }}>
          {m.days >= 12 && (
            <Text style={styles.date} numberOfLines={1} adjustsFontSizeToFit>{text(firstOf(m.key), { month: 'short' })}</Text>
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  zeroText: { position: 'absolute', start: 0, color: theme.text2, fontSize: 10 },
  marker: { position: 'absolute', top: 0, width: 1, backgroundColor: theme.text1 },
  dot: { position: 'absolute', width: 12, height: 12, borderRadius: 6, backgroundColor: theme.text1, borderWidth: 2, borderColor: theme.bg2 },
  dates: { flexDirection: 'row', height: 18, alignItems: 'flex-end' },
  date: { color: theme.text2, fontSize: 11 },
});
