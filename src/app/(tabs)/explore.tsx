// Out there: real-world practice — groups and book clubs near you, exchanges, and things to
// listen to, watch and read at your level — plus the lessons that rehearse going to them.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, TextInput, View } from 'react-native';
import { ACCENTS } from '../../../shared/accents';
import { KIND_LABEL, nearbyLinks, resourcesFor, type Resource, type ResourceKind } from '../../../shared/resources';
import { LangSwitch } from '@/components/lang-switch';
import { Button, Card, Chip, Row, Screen, T } from '@/components/ui';
import { Radius, Spacing, useColors } from '@/constants/theme';
import { CURRICULA, useAppState } from '@/lib/app-state';

const KINDS = Object.keys(KIND_LABEL) as ResourceKind[];

function ResourceCard({ r }: { r: Resource }) {
  const c = useColors();
  const levels = r.levels.length > 1 ? `${r.levels[0]}–${r.levels[r.levels.length - 1]}` : r.levels[0];
  const tags = [levels, r.free ? 'free' : 'paid', ...(r.accents ?? []).map((a) => ACCENTS[a].label)];
  return (
    <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(r.url)} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      <Card style={{ borderColor: c.border }}>
        <T weight="600" tone="accent">
          {r.title} ↗
        </T>
        <T size={13}>{r.description}</T>
        <T size={11} tone="secondary">
          {tags.join(' · ')}
        </T>
      </Card>
    </Pressable>
  );
}

function NearYou() {
  const { settings, updateSettings } = useAppState();
  const c = useColors();
  const [city, setCity] = useState(settings.city);
  useEffect(() => setCity(settings.city), [settings.city]);
  const links = nearbyLinks(settings.lang, settings.city);
  const commit = () => {
    if (city.trim() !== settings.city) updateSettings({ city: city.trim() });
  };
  return (
    <Card>
      <T weight="700" size={17}>Near you</T>
      <T size={13} tone="secondary">Your city, to search for conversation groups, book clubs and events around you.</T>
      <TextInput
        value={city}
        onChangeText={setCity}
        onBlur={commit}
        onSubmitEditing={commit}
        placeholder="e.g. Minneapolis, MN"
        placeholderTextColor={c.textSecondary}
        returnKeyType="search"
        testID="city-input"
        style={{ borderWidth: 1, borderColor: c.border, borderRadius: Radius.sm, padding: 10, color: c.text, backgroundColor: c.background, fontSize: 15 }}
      />
      {links.map((l) => (
        <Pressable key={l.id} accessibilityRole="link" onPress={() => void Linking.openURL(l.url)}>
          <T weight="600" tone="accent">
            {l.title} ↗
          </T>
          <T size={12} tone="secondary">
            {l.description}
          </T>
        </Pressable>
      ))}
    </Card>
  );
}

/** The lessons that rehearse a meetup, a book club and an exchange call (the curriculum's last unit). */
function Rehearse() {
  const { settings } = useAppState();
  const unit = CURRICULA[settings.lang].units.find((u) => u.id === `${settings.lang}-u9`);
  if (!unit) return null;
  return (
    <Card>
      <T weight="700" size={17}>Rehearse before you go</T>
      <T size={13} tone="secondary">Practise the first few minutes of each here, so the real thing feels familiar.</T>
      <Row>
        {unit.lessons.map((l) => (
          <Button
            key={l.id}
            small
            kind="secondary"
            label={l.title}
            onPress={() => router.push({ pathname: '/conversation', params: { mode: 'roleplay', lessonId: l.id } })}
          />
        ))}
      </Row>
    </Card>
  );
}

export default function ExploreScreen() {
  const { settings } = useAppState();
  const [kind, setKind] = useState<ResourceKind | 'all'>('all');
  const all = resourcesFor(settings.lang, settings.accents[settings.lang], settings.level);
  const kinds = (kind === 'all' ? KINDS : [kind]).filter((k) => all.some((r) => r.kind === k));

  return (
    <Screen>
      <T size={24} weight="700">Out there</T>
      <T tone="secondary" size={13}>
        Talking with real people is where it sticks. Groups, book clubs, exchanges, and things to listen to, watch and read at
        your level ({settings.level}).
      </T>
      <LangSwitch />
      <NearYou />
      <Rehearse />
      <Row>
        <Chip label="All" active={kind === 'all'} onPress={() => setKind('all')} />
        {KINDS.map((k) => (
          <Chip key={k} label={KIND_LABEL[k]} active={kind === k} onPress={() => setKind(k)} />
        ))}
      </Row>
      {kinds.map((k) => (
        <View key={k} style={{ gap: Spacing.two }}>
          <T weight="700" size={17}>
            {KIND_LABEL[k]}
          </T>
          {all
            .filter((r) => r.kind === k)
            .map((r) => (
              <ResourceCard key={r.id} r={r} />
            ))}
        </View>
      ))}
      <T size={11} tone="secondary">Links checked December 2026. Groups come and go: check a group's page before you go.</T>
    </Screen>
  );
}
