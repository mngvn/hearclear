// "You vs native" intonation overlay: semitone contours normalised to each speaker's median.
import { View } from 'react-native';
import Svg, { Line, Polyline, Text as SvgText } from 'react-native-svg';
import { useColors } from '@/constants/theme';
import { T, Row } from './ui';

const RANGE = 8; // ± semitones shown

function segments(contour: Array<number | null>, w: number, h: number): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  contour.forEach((v, i) => {
    if (v == null) {
      if (cur.length > 1) out.push(cur.join(' '));
      cur = [];
      return;
    }
    const x = (i / Math.max(1, contour.length - 1)) * w;
    const y = h / 2 - (Math.max(-RANGE, Math.min(RANGE, v)) / RANGE) * (h / 2 - 4);
    cur.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  });
  if (cur.length > 1) out.push(cur.join(' '));
  return out;
}

export function PitchChart({
  native,
  mine,
  distance,
}: {
  native: Array<number | null>;
  mine: Array<number | null> | null;
  distance: number | null;
}) {
  const c = useColors();
  const w = 320;
  const h = 110;
  return (
    <View style={{ gap: 4 }} testID="pitch-chart">
      <Svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
        <Line x1={0} y1={h / 2} x2={w} y2={h / 2} stroke={c.border} strokeDasharray="4 4" />
        <SvgText x={4} y={12} fontSize={10} fill={c.textSecondary}>
          higher
        </SvgText>
        <SvgText x={4} y={h - 4} fontSize={10} fill={c.textSecondary}>
          lower
        </SvgText>
        {segments(native, w, h).map((p, i) => (
          <Polyline key={`n${i}`} points={p} fill="none" stroke={c.native} strokeWidth={3} strokeLinecap="round" />
        ))}
        {mine &&
          segments(mine, w, h).map((p, i) => (
            <Polyline key={`m${i}`} points={p} fill="none" stroke={c.mine} strokeWidth={2} strokeLinecap="round" />
          ))}
      </Svg>
      <Row gap={12}>
        <T size={12} style={{ color: c.native }}>━ native</T>
        <T size={12} style={{ color: c.mine }}>━ you</T>
        {distance != null && (
          <T size={12} tone="secondary">
            avg. difference {distance.toFixed(1)} semitones {distance < 1.5 ? '· close match' : distance < 3 ? '· fair' : '· different melody'}
          </T>
        )}
        {!mine && <T size={12} tone="secondary">(no recording of yours for this phrase)</T>}
      </Row>
    </View>
  );
}
