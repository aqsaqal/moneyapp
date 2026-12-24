// TagChips — one scrolling row of tags to switch on and off for an entry.
// Used by Smart Add and Split. The last chip makes a new tag.

import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, font, sizes, radii } from '@/constants/theme';
import { useTags, useTagCounts } from '@/hooks/useAppData';
import { useT } from '@/hooks/useT';
import { useHaptics } from '@/hooks/useHaptics';
import { canUse } from '@/utils/pro';
import { TagSheet } from './TagSheet';

export function TagChips({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const t = useT();
  const router = useRouter();
  const haptics = useHaptics();
  const tags = useTags();
  const counts = useTagCounts();
  const [sheetOpen, setSheetOpen] = useState(false);
  // Tags already on the entry come first, then the most used. Fixed when the
  // row opens, so a chip never moves away under the finger.
  const [first] = useState(value);
  const ordered = useMemo(
    () => [...tags].sort((a, b) =>
      Number(first.includes(b.id)) - Number(first.includes(a.id)) || (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0)),
    [tags, counts, first],
  );
  const toggle = (id: string) => {
    haptics.tap();
    onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  };

  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.row}>
        {ordered.map((g) => {
          const on = value.includes(g.id);
          return (
            <Pressable
              key={g.id}
              onPress={() => toggle(g.id)}
              style={[styles.chip, on && { borderColor: g.color, backgroundColor: `${g.color}22` }]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={g.name}
            >
              <Text style={[styles.hash, { color: g.color }]} maxFontSizeMultiplier={1.3}>#</Text>
              <Text style={[styles.text, on && { color: theme.text1 }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{g.name}</Text>
            </Pressable>
          );
        })}
        <Pressable
          // The gate comes before the sheet: the paywall can't open over a modal.
          onPress={() => (canUse('tags', tags.length) ? setSheetOpen(true) : router.push('/paywall?feature=tags' as never))}
          style={[styles.chip, styles.add]}
          accessibilityRole="button"
          accessibilityLabel={t('tags.new')}
        >
          <MaterialCommunityIcons name="plus" size={14} color={theme.accent} />
          <Text style={[styles.text, { color: theme.accent }]} maxFontSizeMultiplier={1.3}>{t('tags.new')}</Text>
        </Pressable>
      </ScrollView>
      <TagSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onSaved={(id) => { if (!value.includes(id)) onChange([...value, id]); }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  row: { gap: 8, alignItems: 'center' },
  chip: {
    minHeight: 34,
    maxWidth: 200,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 11,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.bg2,
  },
  add: { borderStyle: 'dashed' },
  hash: { fontSize: sizes.sm, fontFamily: font.bodySemi },
  text: { flexShrink: 1, color: theme.text2, fontSize: sizes.sm, fontFamily: font.bodySemi },
});
