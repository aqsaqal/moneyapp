// HideAmountsButton — the eye left of the settings button on Home and
// Accounts. Hides what one has and earns, see hooks/useOwnMoney.ts.

import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme } from '@/constants/theme';
import { setHideAmounts, useHideAmounts } from '@/hooks/useOwnMoney';
import { useT } from '@/hooks/useT';

export function HideAmountsButton() {
  const t = useT();
  const hidden = useHideAmounts();
  return (
    <Pressable
      onPress={() => setHideAmounts(!hidden)}
      style={({ pressed }) => [styles.btn, hidden && styles.on, pressed && { opacity: 0.6 }]}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={t(hidden ? 'amounts.show' : 'amounts.hide')}
    >
      <MaterialCommunityIcons
        name={hidden ? 'eye-off-outline' : 'eye-outline'}
        size={20}
        color={hidden ? theme.accent : theme.text2}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.bg2,
    borderWidth: 1,
    borderColor: theme.border,
  },
  on: { backgroundColor: theme.accentDim, borderColor: theme.accentMid },
});
