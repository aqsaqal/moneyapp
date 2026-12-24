// NumpadInputSheet — a reusable bottom-sheet for entering an amount in
// any context outside Smart Add (account balance adjust, budget, goal
// target, recurring amount, etc).
//
// Layout matches Smart Add: a large amount display on top, the compact
// 5-column Numpad below (no calendar slot; primary key spans rows 2-4).
//
// Supports the same calc shorthand as Smart Add — operators chain into
// a pending expression, and the primary key flips between ✓ (submit) and
// = (evaluate the queued operation) so users can do "100 + 50" inside a
// budget field.

import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, spacing, font, sizes, radii } from '@/constants/theme';
import { Numpad, type CalcOp } from '@/components/Numpad';
import { formatMoney, roundMoney, type CurrencyCode } from '@/constants/currency';
import { evalExpr } from '@/utils/amount';
import { useT } from '@/hooks/useT';

interface Props {
  visible: boolean;
  /** Title shown above the amount, e.g. "Set balance", "Monthly budget". */
  title: string;
  /** Initial numeric value (or null/undefined for an empty field). */
  initial?: number | null;
  /** Currency for the formatted preview line. Omit to skip preview. */
  currency?: CurrencyCode;
  /** Allow zero as a valid submit value (e.g. setting a balance to 0). */
  allowZero?: boolean;
  /** Let − on an empty field start a negative number (an overdrawn account). */
  allowNegative?: boolean;
  onSubmit: (value: number) => void;
  onClose: () => void;
}

export function NumpadInputSheet({
  visible,
  title,
  initial,
  currency,
  allowZero = false,
  allowNegative = false,
  onSubmit,
  onClose,
}: Props) {
  const t = useT();
  // Raw expression string the numpad mutates. Resolved to a number on
  // submit via the same eval rules as Smart Add (no precedence beyond
  // left-to-right; standard shunting-yard).
  const [expr, setExpr] = useState<string>('');
  // From 1: a leading minus is a sign, not an operation.
  const awaitingEval = /[+\-*/]/.test(expr.slice(1));
  const tidy = (n: number) => (currency ? roundMoney(n, currency) : n);

  useEffect(() => {
    if (visible) {
      setExpr(initial != null && initial !== 0 ? String(tidy(initial)) : '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initial]);

  const value = evalExpr(expr);
  const previewMoney = currency && Number.isFinite(value)
    ? `${value < 0 ? '−' : ''}${formatMoney(value, currency)}`
    : '';

  const onKey = (k: string) => {
    if (k === 'del') {
      setExpr((s) => s.slice(0, -1));
      return;
    }
    if (k === '%') {
      // Append percent literal — handled at eval time.
      setExpr((s) => s + '%');
      return;
    }
    if (k === '.') {
      // Block multiple dots in the current number segment.
      const seg = expr.split(/[+\-*/]/).pop() ?? '';
      if (seg.includes('.')) return;
      setExpr((s) => (seg === '' ? s + '0.' : s + '.'));
      return;
    }
    // Digit
    setExpr((s) => s + k);
  };

  const onCalcOp = (op: CalcOp) => {
    setExpr((s) => {
      // An empty field takes only a minus sign, where that makes sense.
      if (s === '' || s === '-') return allowNegative && op === '-' ? '-' : '';
      // Replace trailing op so user can switch between operators.
      if (/[+\-*/]$/.test(s)) return s.slice(0, -1) + op;
      return s + op;
    });
  };

  const onEvaluate = () => {
    const resolved = evalExpr(expr);
    if (Number.isFinite(resolved)) {
      setExpr(String(tidy(resolved)));
    }
  };

  const onSubmitInternal = () => {
    const v = tidy(evalExpr(expr));
    if (!Number.isFinite(v)) return;
    if (!allowZero && v === 0) return;
    onSubmit(v);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <SafeAreaView style={styles.sheet} edges={['bottom']}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={t('common.close')}>
            <MaterialCommunityIcons name="close" size={22} color={theme.text2} />
          </Pressable>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          <View style={{ width: 22 }} />
        </View>

        <View style={styles.display}>
          <Text style={styles.amount} adjustsFontSizeToFit numberOfLines={1}>
            {expr || '0'}
          </Text>
          {previewMoney ? (
            <Text style={styles.preview} numberOfLines={1}>{previewMoney}</Text>
          ) : null}
        </View>

        <Numpad
          compact
          onPress={onKey}
          onCalcOp={onCalcOp}
          onSubmit={onSubmitInternal}
          onEvaluate={onEvaluate}
          awaitingEval={awaitingEval}
          submitLabel={t('common.save')}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    position: 'absolute',
    left: 0, right: 0, bottom: 0,
    backgroundColor: theme.bg1,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  handle: {
    alignSelf: 'center',
    width: 40, height: 4,
    borderRadius: 2,
    backgroundColor: theme.border,
    marginBottom: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { color: theme.text1, fontSize: sizes.lg, fontFamily: font.displayBold },
  display: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
    backgroundColor: theme.bg2,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 6,
  },
  amount: {
    color: theme.text1,
    fontSize: 44,
    fontFamily: font.displayBold,
  },
  preview: {
    color: theme.text3,
    fontSize: sizes.sm,
    fontFamily: font.body,
  },
});
