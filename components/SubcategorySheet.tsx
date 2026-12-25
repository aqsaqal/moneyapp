// SubcategorySheet — name, rename or delete one subcategory.
//
// Icon, colour and budget come from the category, so a name is all it has.

import React, { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, spacing, font, sizes, radii } from '@/constants/theme';
import { createSubcategory, deleteSubcategory, findSubcategoryByName, renameSubcategory } from '@/hooks/useAppData';
import { useT } from '@/hooks/useT';
import { useHaptics } from '@/hooks/useHaptics';
import { closeOrDismissKeyboard } from '@/utils/keyboard';
import type { Subcategory } from '@/utils/db/schema';
import { Input } from '@/components/Input';

export interface SubcategorySheetProps {
  visible: boolean;
  categoryId: string;
  categoryName: string;
  /** The one to edit; none = a new one. */
  sub?: Subcategory;
  onClose: () => void;
  /** After a save, with the id of the one made, renamed or matched by name. */
  onSaved?: (id: string) => void;
}

export function SubcategorySheet({ visible, categoryId, categoryName, sub, onClose, onSaved }: SubcategorySheetProps) {
  const t = useT();
  const haptics = useHaptics();
  const [name, setName] = useState(sub?.name ?? '');
  // See TagSheet: autoFocus inside a Modal leaves Android's keyboard down.
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (visible) setName(sub?.name ?? '');
  }, [visible, sub]);

  const finish = (id: string) => {
    haptics.success();
    onClose();
    onSaved?.(id);
  };

  const save = () => {
    const clean = name.trim();
    if (!clean) {
      Alert.alert(t('common.required'), t('category.nameRequired'));
      return;
    }
    const same = findSubcategoryByName(categoryId, clean, sub?.id);
    if (sub) {
      if (same) {
        Alert.alert(t('subcat.exists', { name: same.name }));
        return;
      }
      renameSubcategory(sub.id, clean);
      finish(sub.id);
    } else {
      finish(same?.id ?? createSubcategory(categoryId, clean).id);
    }
  };

  const askDelete = () => {
    if (!sub) return;
    Alert.alert(t('subcat.delete.title'), t('subcat.delete.body', { name: sub.name, category: categoryName }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: () => { deleteSubcategory(sub.id); onClose(); } },
    ]);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      onShow={() => { if (!sub) setTimeout(() => inputRef.current?.focus(), 150); }}
      statusBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={closeOrDismissKeyboard(onClose)} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.kav} pointerEvents="box-none">
        <SafeAreaView style={styles.sheet} edges={['bottom']}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.close')}>
              <MaterialCommunityIcons name="close" size={22} color={theme.text2} />
            </Pressable>
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={styles.title}>{sub ? t('common.edit') : t('subcat.new')}</Text>
              <Text style={styles.sub} numberOfLines={1}>{categoryName}</Text>
            </View>
            <Pressable onPress={save} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.save')}>
              <MaterialCommunityIcons name="check" size={22} color={theme.accent} />
            </Pressable>
          </View>
          <Input
            ref={inputRef}
            value={name}
            onChangeText={setName}
            maxLength={40}
            placeholder={t('subcat.placeholder')}
            placeholderTextColor={theme.text3}
            style={styles.input}
            returnKeyType="done"
            onSubmitEditing={save}
            accessibilityLabel={t('category.field.name')}
          />
          {sub && (
            <Pressable onPress={askDelete} style={styles.action} accessibilityRole="button">
              <MaterialCommunityIcons name="trash-can-outline" size={18} color={theme.expense} />
              <Text style={styles.deleteText}>{t('common.delete')}</Text>
            </Pressable>
          )}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.55)' },
  kav: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end' },
  sheet: { backgroundColor: theme.bg1, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: spacing.md, paddingTop: spacing.sm },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: theme.border, marginBottom: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  title: { color: theme.text1, fontSize: sizes.lg, fontFamily: font.displayBold },
  sub: { color: theme.text3, fontSize: sizes.xs, fontFamily: font.body, marginTop: 2 },
  input: {
    backgroundColor: theme.bg2, color: theme.text1, fontFamily: font.body, fontSize: sizes.md,
    padding: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: theme.border, marginBottom: spacing.md,
  },
  action: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  deleteText: { color: theme.expense, fontSize: sizes.md, fontFamily: font.body },
});
