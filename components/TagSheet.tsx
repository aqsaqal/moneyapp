// TagSheet — create, rename, recolour, merge or delete a tag.
//
// Names are unique, ignoring case. Creating one that exists picks the
// existing tag; renaming onto one offers to merge the two.

import React, { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, spacing, font, sizes, radii } from '@/constants/theme';
import { countTags, createTag, deleteTag, findTagByName, mergeTag, updateTag, useTags } from '@/hooks/useAppData';
import { useT } from '@/hooks/useT';
import { useHaptics } from '@/hooks/useHaptics';
import { closeOrDismissKeyboard } from '@/utils/keyboard';
import type { Tag } from '@/utils/db/schema';
import { Input } from '@/components/Input';

const PALETTE = ['#6366F1', '#10B981', '#F59E0B', '#EC4899', '#06B6D4', '#8B5CF6', '#EF4444', '#F97316'];
const nextColor = () => PALETTE[countTags() % PALETTE.length];

export interface TagSheetProps {
  visible: boolean;
  /** The tag to edit; none = a new one. */
  tag?: Tag;
  onClose: () => void;
  /** After a save, with the id of the tag made, edited or matched by name. */
  onSaved?: (id: string) => void;
}

export function TagSheet({ visible, tag, onClose, onSaved }: TagSheetProps) {
  const t = useT();
  const haptics = useHaptics();
  const others = useTags().filter((g) => g.id !== tag?.id);
  const [name, setName] = useState(tag?.name ?? '');
  const [color, setColor] = useState(tag?.color ?? PALETTE[0]);
  const [merging, setMerging] = useState(false);
  // autoFocus inside a Modal puts the cursor in the field on Android but
  // leaves the keyboard down; focusing once the window is up opens it.
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const focusName = () => { if (!tag) setTimeout(() => inputRef.current?.focus(), 150); };

  useEffect(() => {
    if (!visible) return;
    setName(tag?.name ?? '');
    setColor(tag?.color ?? nextColor());
    setMerging(false);
  }, [visible, tag]);

  const finish = (id: string) => {
    haptics.success();
    onClose();
    onSaved?.(id);
  };

  const askMerge = (into: Tag) => {
    if (!tag) return;
    Alert.alert(t('tags.merge.title'), t('tags.merge.body', { from: tag.name, into: into.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('tags.merge.action'), style: 'destructive', onPress: () => { mergeTag(tag.id, into.id); finish(into.id); } },
    ]);
  };

  const save = () => {
    const clean = name.trim();
    if (!clean) {
      Alert.alert(t('common.required'), t('tags.required'));
      return;
    }
    const same = findTagByName(clean, tag?.id);
    if (same) {
      if (tag) askMerge(same);
      else finish(same.id);
      return;
    }
    if (tag) {
      updateTag(tag.id, { name: clean, color });
      finish(tag.id);
    } else {
      finish(createTag(clean, color).id);
    }
  };

  const askDelete = () => {
    if (!tag) return;
    Alert.alert(t('tags.delete.title'), t('tags.delete.body', { name: tag.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: () => { deleteTag(tag.id); onClose(); } },
    ]);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} onShow={focusName} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={closeOrDismissKeyboard(onClose)} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.kav} pointerEvents="box-none">
        <SafeAreaView style={styles.sheet} edges={['bottom']}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.close')}>
              <MaterialCommunityIcons name="close" size={22} color={theme.text2} />
            </Pressable>
            <Text style={styles.title}>{tag ? t('common.edit') : t('tags.new')}</Text>
            <Pressable onPress={save} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.save')}>
              <MaterialCommunityIcons name="check" size={22} color={theme.accent} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <Input
              ref={inputRef}
              value={name}
              onChangeText={setName}
              maxLength={40}
              placeholder={t('tags.placeholder')}
              placeholderTextColor={theme.text3}
              style={styles.input}
              returnKeyType="done"
              onSubmitEditing={save}
              accessibilityLabel={t('event.field.name')}
            />
            <View style={styles.swatchRow}>
              {PALETTE.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setColor(c)}
                  style={[styles.swatch, { backgroundColor: c }, color === c && styles.swatchActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: color === c }}
                  accessibilityLabel={`${t('profile.field.color')} ${c}`}
                />
              ))}
            </View>
            {tag && others.length > 0 && (
              <Pressable onPress={() => setMerging((v) => !v)} style={styles.action} accessibilityRole="button" accessibilityState={{ expanded: merging }}>
                <MaterialCommunityIcons name="call-merge" size={18} color={theme.text2} />
                <Text style={styles.actionText}>{t('tags.mergeInto')}</Text>
                <MaterialCommunityIcons name={merging ? 'chevron-up' : 'chevron-down'} size={18} color={theme.text3} />
              </Pressable>
            )}
            {merging && (
              <View style={styles.mergeRow}>
                {others.map((g) => (
                  <Pressable key={g.id} onPress={() => askMerge(g)} style={styles.mergeChip} accessibilityRole="button" accessibilityLabel={g.name}>
                    <Text style={[styles.mergeText, { color: g.color }]}>#</Text>
                    <Text style={styles.mergeText} numberOfLines={1}>{g.name}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            {tag && (
              <Pressable onPress={askDelete} style={styles.action} accessibilityRole="button">
                <MaterialCommunityIcons name="trash-can-outline" size={18} color={theme.expense} />
                <Text style={[styles.actionText, { color: theme.expense }]}>{t('common.delete')}</Text>
              </Pressable>
            )}
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.55)' },
  kav: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end' },
  sheet: { maxHeight: '92%', backgroundColor: theme.bg1, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: spacing.md, paddingTop: spacing.sm },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: theme.border, marginBottom: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  title: { color: theme.text1, fontSize: sizes.lg, fontFamily: font.displayBold },
  scroll: { gap: spacing.md, paddingBottom: spacing.md },
  input: {
    backgroundColor: theme.bg2, color: theme.text1, fontFamily: font.body, fontSize: sizes.md,
    padding: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: theme.border,
  },
  swatchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: 'transparent' },
  swatchActive: { borderColor: theme.text1 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  actionText: { flex: 1, color: theme.text1, fontSize: sizes.md, fontFamily: font.body },
  mergeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mergeChip: {
    minHeight: 38, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 12,
    borderRadius: radii.pill, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.bg2,
  },
  mergeText: { flexShrink: 1, color: theme.text1, fontSize: sizes.sm, fontFamily: font.bodySemi },
});
