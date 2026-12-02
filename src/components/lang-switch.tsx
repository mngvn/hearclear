import { ACCENTS, LANG_LABEL } from '../../shared/accents';
import type { Lang } from '../../shared/types';
import { useAppState } from '@/lib/app-state';
import { Chip, Row, T } from './ui';

export function LangSwitch() {
  const { settings, updateSettings } = useAppState();
  return (
    <Row>
      {(['fr', 'es'] as Lang[]).map((l) => (
        <Chip key={l} label={LANG_LABEL[l]} active={settings.lang === l} onPress={() => updateSettings({ lang: l })} />
      ))}
      <T size={12} tone="secondary">accent: {ACCENTS[settings.accents[settings.lang]].label}</T>
    </Row>
  );
}
