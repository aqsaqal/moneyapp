// The full pages behind the Accounts overview card, with a switch between
// them in the header. The period and the tapped month stay when switching.

import React, { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { CashFlowPage } from '@/components/CashFlowPage';
import { NetWorthPage } from '@/components/NetWorthPage';
import { periodFrom, type Period } from '@/components/MonthPage';
import { pickOverviewFace, type Face } from '@/hooks/useOverviewFace';

export interface OverviewPageProps {
  period: Period;
  onPeriod: (p: Period) => void;
  onFace: (f: Face) => void;
  /** The tapped month, YYYY-MM. */
  picked: string | null;
  onPick: (key: string) => void;
}

export function OverviewPages({ start }: { start: Face }) {
  const { months } = useLocalSearchParams<{ months?: string }>();
  const [face, setFace] = useState(start);
  const [period, setPeriod] = useState<Period>(() => periodFrom(months));
  const [picked, setPicked] = useState<string | null>(null);
  // Only a tap on the switch is remembered. Opening Cash flow from Safe to
  // spend does not turn the overview card over.
  const onFace = (f: Face) => { setFace(f); pickOverviewFace(f); };
  const Page = face === 'net' ? NetWorthPage : CashFlowPage;
  return <Page period={period} onPeriod={setPeriod} onFace={onFace} picked={picked} onPick={setPicked} />;
}
