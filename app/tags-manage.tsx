// Tags — the one place to add, rename, recolour, merge and delete them.

import React, { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, spacing, font, sizes, radii } from '@/constants/theme';
import { FREE_TAG_LIMIT } from '@/constants/pro';
import { useTags, useTagCounts } from '@/hooks/useAppData';
import { useT } from '@/hooks/useT';
import { canUse, usePro } from '@/utils/pro';
import { TagSheet } from '@/components/TagSheet';
import type { Tag } from '@/utils/db/schema';
import { dirIcon } from '@/utils/direction';

export default function TagsManageScreen() {
  const router = useRouter();
  const t = useT();
  const pro = usePro();
  const tags = useTags();
  const counts = useTagCounts();
  // undefined = closed, null = new tag.
  const [editing, setEditing] = useState<Tag | null | undefined>(undefined);
  const add = () => (canUse('tags', tags.length) ? setEditing(null) : router.push('/paywall?feature=tags' as never));

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.close')}>
          <MaterialCommunityIcons name="close" size={24} color={theme.text1} />
        </Pressable>
        <Text style={styles.title}>{t('tags.title')}</Text>
        <Pressable onPress={add} hitSlop={10} style={styles.headerAdd} accessibilityRole="button" accessibilityLabel={t('tags.new')}>
          <MaterialCommunityIcons name="plus" size={20} color={theme.bg} />
        </Pressable>
      </View>
      <FlatList
        data={tags}
        keyExtractor={(g) => g.id}
        contentContainerStyle={styles.list}
        renderItem={({ item: g }) => (
          <Pressable onPress={() => setEditing(g)} style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.bg3 }]} accessibilityRole="button" accessibilityLabel={`${g.name}, ${t('tags.entries', { n: counts.get(g.id) ?? 0 })}`}>
            <View style={[styles.badge, { backgroundColor: `${g.color}22` }]}>
              <Text style={[styles.hash, { color: g.color }]} maxFontSizeMultiplier={1.3}>#</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>{g.name}</Text>
              <Text style={styles.count}>{t('tags.entries', { n: counts.get(g.id) ?? 0 })}</Text>
            </View>
            <MaterialCommunityIcons name={dirIcon('chevron-right')} size={20} color={theme.text3} />
          </Pressable>
        )}
        ListEmptyComponent={<Text style={styles.empty}>{t('tags.empty')}</Text>}
        ListFooterComponent={!pro ? <Text style={styles.free}>{t('tags.free', { n: tags.length, max: FREE_TAG_LIMIT })}</Text> : undefined}
      />
      <TagSheet visible={editing !== undefined} tag={editing ?? undefined} onClose={() => setEditing(undefined)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  title: { color: theme.text1, fontSize: sizes.lg, fontFamily: font.displayBold },
  headerAdd: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.accent },
  list: { padding: spacing.md, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radii.md, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.bg1 },
  badge: { width: 36, height: 36, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  hash: { fontSize: sizes.lg, fontFamily: font.displayBold },
  name: { color: theme.text1, fontSize: sizes.md, fontFamily: font.body },
  count: { color: theme.text3, fontSize: sizes.xs, fontFamily: font.body, marginTop: 2 },
  empty: { color: theme.text2, fontSize: sizes.md, fontFamily: font.body, textAlign: 'center', padding: spacing.lg },
  free: { color: theme.text3, fontSize: sizes.sm, fontFamily: font.body, textAlign: 'center', marginTop: spacing.sm },
});
