// DailyBars — this month's spending as one thin bar per day, with a dashed
// line on today and faint stubs for the days ahead. No text of its own.
// A day far above the usual (rent) is drawn on a bent scale, see barScale.
// Nothing is drawn for a month without spending.

import React, { useState } from 'react';
import { View } from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';
import { theme } from '@/constants/theme';
import { useDailySpend } from '@/hooks/useAppData';
import { barHeights } from '@/utils/barScale';
import { monthKey } from '@/utils/format';
import { mirrored } from '@/utils/direction';

const H = 44;
const GAP = 2;

export function DailyBars() {
  const now = new Date();
  const daily = useDailySpend(monthKey(now));
  const [width, setWidth] = useState(0);
  if (!daily.some((d) => d.amount > 0)) return null;

  const today = now.getDate();
  const heights = barHeights(daily.map((d) => d.amount));
  const barW = Math.max(1, (width - GAP * (daily.length - 1)) / daily.length);
  const todayX = (today - 1) * (barW + GAP) + barW / 2;

  return (
    <View
      style={{ height: H }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {width > 0 && (
        <Svg width={width} height={H} style={mirrored}>
          {daily.map((d, i) => {
            const h = d.amount > 0 ? Math.max(2, heights[i] * (H - 4)) : 2;
            const future = d.day > today;
            return (
              <Rect
                key={d.day}
                x={i * (barW + GAP)}
                y={H - h}
                width={barW}
                height={h}
                rx={1}
                fill={future ? theme.bg3 : d.day === today ? theme.text1 : theme.expense}
                opacity={future ? 0.6 : d.day === today ? 1 : 0.75}
              />
            );
          })}
          <Line x1={todayX} x2={todayX} y1={0} y2={H} stroke={theme.text2} strokeWidth={1} strokeDasharray="2 2" />
        </Svg>
      )}
    </View>
  );
}
