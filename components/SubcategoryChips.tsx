// SubcategoryChips — one scrolling row with a category's subcategories.
// Picking is optional: tapping the chosen one again clears it. A
// category that has none renders nothing, or with `offerNew` one chip to
// make the first.

import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, font, sizes, radii } from '@/constants/theme';
import { useSubcategories, useSubcategoryCounts } from '@/hooks/useAppData';
import { useT } from '@/hooks/useT';
import { useHaptics } from '@/hooks/useHaptics';
import { canUse } from '@/utils/pro';
import { SubcategorySheet } from './SubcategorySheet';

export function SubcategoryChips({ categoryId, categoryName, color, value, onChange, offerNew = false }: {
  categoryId: string;
  categoryName: string;
  color: string;
  value: string | null;
  onChange: (id: string | null) => void;
  offerNew?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const haptics = useHaptics();
  const all = useSubcategories();
  const counts = useSubcategoryCounts();
  const [sheetOpen, setSheetOpen] = useState(false);
  // Most used first; the chosen one when the row opens leads, and nothing
  // moves while tapping.
  const [first] = useState(value);
  const subs = useMemo(
    () => all
      .filter((s) => s.categoryId === categoryId)
      .sort((a, b) => Number(b.id === first) - Number(a.id === first) || (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0)),
    [all, counts, categoryId, first],
  );
  if (subs.length === 0 && !offerNew && !sheetOpen) return null;

  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.row}>
        {subs.map((s) => {
          const on = s.id === value;
          return (
            <Pressable
              key={s.id}
              onPress={() => { haptics.tap(); onChange(on ? null : s.id); }}
              style={[styles.chip, on && { borderColor: color, backgroundColor: `${color}22` }]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${categoryName}, ${s.name}`}
            >
              <Text style={[styles.text, on && { color: theme.text1 }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{s.name}</Text>
            </Pressable>
          );
        })}
        <Pressable
          onPress={() => (canUse('subcategories') ? setSheetOpen(true) : router.push('/paywall?feature=subcategories' as never))}
          style={[styles.chip, styles.add]}
          accessibilityRole="button"
          accessibilityLabel={t('subcat.new')}
        >
          <MaterialCommunityIcons name="plus" size={16} color={theme.accent} />
          {subs.length === 0 && <Text style={[styles.text, styles.addText]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t('subcat.new')}</Text>}
        </Pressable>
      </ScrollView>
      <SubcategorySheet
        visible={sheetOpen}
        categoryId={categoryId}
        categoryName={categoryName}
        onClose={() => setSheetOpen(false)}
        onSaved={onChange}
      />
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  row: { gap: 8, alignItems: 'center' },
  chip: {
    minHeight: 34, maxWidth: 200, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 12, borderRadius: radii.pill, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.bg2,
  },
  add: { borderStyle: 'dashed', maxWidth: 300 },
  addText: { marginLeft: 6 },
  text: { flexShrink: 1, color: theme.text2, fontSize: sizes.sm, fontFamily: font.bodySemi },
});
