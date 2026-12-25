// TextInput that starts on the right in a right-to-left language. React
// Native's own keeps to the left until the first letter is typed.

import React from 'react';
import { StyleSheet, TextInput, type TextInputProps } from 'react-native';
import { RTL } from '@/utils/direction';

export type InputRef = React.ComponentRef<typeof TextInput>;

export function Input({ style, ...rest }: TextInputProps & { ref?: React.Ref<InputRef> }) {
  return <TextInput {...rest} style={RTL ? [styles.rtl, style] : style} />;
}

const styles = StyleSheet.create({ rtl: { textAlign: 'right' } });
