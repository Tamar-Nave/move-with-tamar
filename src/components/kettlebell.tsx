// The studio kettlebell: ceramic, with the studio symbol embossed, filling with terracotta as the month goes.
// Design notes: .claude/skills/studio-design.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';

import { webOnly } from '@/lib/theme';

const SHAPE = 'M58 96C48 70 46 34 70 22C84 15 116 15 130 22C154 34 152 70 142 96C160 108 170 126 170 144C170 170 158 188 142 198Q138 201 132 201L68 201Q62 201 58 198C42 188 30 170 30 144C30 126 40 108 58 96ZM73 85C68 68 66 46 79 40C89 35 111 35 121 40C134 46 132 68 127 85C110 77 90 77 73 85Z';
const SHAPE_MASK = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 220" preserveAspectRatio="none"><path fill-rule="evenodd" d="${SHAPE}"/></svg>`)}")`;

// How high the surface stands for each part of the goal. Set by what the eye reads as "half", not by the drawing's
// height: the handle is thin, so most of the goal is spent in the body.
const LEVELS = [[0, 250], [0.001, 196], [0.25, 171], [0.5, 144], [0.75, 114], [0.875, 84], [1, 18]];

/** A CSS polygon that keeps everything below a gently curved surface. */
function surface(fraction: number): string {
  const xs = Array.from({ length: 9 }, (_, i) => i * 12.5);
  if (fraction >= 1) return `polygon(${xs.map((x) => `${x}% -6%`).join(',')},100% 115%,0% 115%)`;
  const f = Math.max(0, fraction);
  let i = 1;
  while (LEVELS[i][0] < f) i++;
  const [f0, y0] = LEVELS[i - 1], [f1, y1] = LEVELS[i];
  const y = ((y0 + ((y1 - y0) * (f - f0)) / (f1 - f0)) / 220) * 100;
  return `polygon(${xs.map((x, k) => `${x}% ${(y + Math.sin(k * 0.8 + f * 11) * 1.3).toFixed(2)}%`).join(',')},100% 115%,0% 115%)`;
}

const layer = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const;
type Stops = [number, string, number?][];
const stops = (list: Stops) => list.map(([offset, color, opacity]) => <Stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity ?? 1} />);

/** The symbol pressed into the surface: a shadow below-right, a light above-left, the face on top. */
function Emboss({ face, low, high }: { face: string; low: string; high: string }) {
  return (
    <>
      {([[low, 1.3, 1.5], [high, -1.1, -1.2], [face, 0, 0]] as const).map(([fill, dx, dy]) => (
        <G key={dx} transform={`translate(${75 + dx} ${108 + dy}) scale(0.092) translate(-700 -430)`}>
          <Circle cx={907} cy={475} r={40} fill={fill} />
          <Polygon points="710,567 1104,567 1082,595 732,595" fill={fill} />
          <Polygon points="894,648 921,670 921,1108 1194,740 1194,955 1221,976 1221,648 894,1200" fill={fill} />
        </G>
      ))}
    </>
  );
}

const store = {
  read: (key: string): number | null => {
    if (Platform.OS !== 'web') return null;
    const v = window.localStorage.getItem(key);
    return v === null ? null : Number(v);
  },
  write: (key: string, v: number) => { if (Platform.OS === 'web') window.localStorage.setItem(key, String(v)); },
};

/**
 * `fraction` is 0..1. `memoryKey` remembers what was shown last time on this device, so the liquid rises only
 * when something was added since then.
 */
export function Kettlebell({ fraction, size, memoryKey, label }: { fraction: number; size: number; memoryKey: string; label: string }) {
  const id = 'kb' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const target = Math.max(0, Math.min(1, fraction));
  const [shown, setShown] = useState(() => {
    const before = store.read(memoryKey);
    return before !== null && before < target ? before : target;
  });
  const [sweep, setSweep] = useState(false);
  const last = useRef(shown);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (target >= 1 && last.current < 1) setSweep(true);
      last.current = target;
      setShown(target);
      store.write(memoryKey, target);
    }, 120);
    return () => clearTimeout(timer);
  }, [target, memoryKey]);

  const full = shown >= 1;
  const url = (name: string) => `url(#${id}${name})`;
  const height = size * 1.1;
  const art = (children: ReactNode) => (
    <Svg width={size} height={height} viewBox="0 0 200 220" style={layer}>{children}</Svg>
  );

  return (
    <View style={{ width: size, height }} accessible accessibilityRole="image" accessibilityLabel={label}>
      {art(
        <>
          <Defs>
            <RadialGradient id={`${id}cream`} cx="36%" cy="46%" r="78%">{stops([[0, '#FFFDF7'], [0.5, '#F0EEE4'], [1, '#CDBFA6']])}</RadialGradient>
            <RadialGradient id={`${id}floor`} cx="50%" cy="50%" r="50%">{stops([[0, '#5C3A28', 0.34], [1, '#5C3A28', 0]])}</RadialGradient>
          </Defs>
          <Ellipse cx={100} cy={203} rx={76} ry={13} fill={url('floor')} />
          <Path d={SHAPE} fill={url('cream')} fillRule="evenodd" />
          <Emboss face="#E9E2D0" low="rgba(90,60,40,0.34)" high="#FFFFFF" />
        </>,
      )}
      {/* the clip and its transition are web styles; elsewhere only a full kettlebell is painted */}
      {(Platform.OS === 'web' || full) && (
        <View style={[layer, webOnly({ clipPath: surface(shown), transition: 'clip-path 1.4s cubic-bezier(.22,1,.36,1)' })]} {...({ dataSet: { kbliquid: '1' } } as object)}>
          {art(
            <>
              <Defs>
                <RadialGradient id={`${id}terra`} cx="36%" cy="46%" r="78%">{stops([[0, '#C98063'], [0.48, '#A0573A'], [1, '#663019']])}</RadialGradient>
                <LinearGradient id={`${id}gold`} x1="0" y1="0" x2="1" y2="1">{stops([[0, '#FFF3D2'], [0.3, '#E9CD93'], [0.55, '#C59A55'], [0.75, '#F1DBA6'], [1, '#A87C3C']])}</LinearGradient>
              </Defs>
              <Path d={SHAPE} fill={url('terra')} fillRule="evenodd" />
              <Emboss face={full ? url('gold') : '#B56B4E'} low="rgba(50,20,8,0.55)" high="rgba(255,215,190,0.6)" />
            </>,
          )}
        </View>
      )}
      {/* light and shade lie over both, so cream and terracotta read as one object */}
      {art(
        <>
          <Defs>
            <ClipPath id={`${id}clip`}><Path d={SHAPE} clipRule="evenodd" /></ClipPath>
            <RadialGradient id={`${id}edge`} cx="46%" cy="54%" r="58%">{stops([[0.62, '#3D1E10', 0], [1, '#3D1E10', 0.3]])}</RadialGradient>
            <RadialGradient id={`${id}spec`} cx="50%" cy="50%" r="50%">{stops([[0, '#FFFFFF', 0.75], [1, '#FFFFFF', 0]])}</RadialGradient>
          </Defs>
          <G clipPath={url('clip')}>
            <Rect x={0} y={0} width={200} height={220} fill={url('edge')} />
            <Ellipse cx={66} cy={126} rx={34} ry={28} fill={url('spec')} transform="rotate(-30 66 126)" />
            <Ellipse cx={150} cy={182} rx={26} ry={12} fill={url('spec')} opacity={0.35} transform="rotate(-38 150 182)" />
          </G>
          <Path d="M62 86C55 62 56 37 76 28C90 22 112 22 124 28" fill="none" stroke="#fff" strokeOpacity={0.55} strokeWidth={5} strokeLinecap="round" />
          <Path d="M73 85C90 77 110 77 127 85" fill="none" stroke="#3D1E10" strokeOpacity={0.18} strokeWidth={2} />
          <Path d="M62 101C46 112 38 128 37 146" fill="none" stroke="#fff" strokeOpacity={0.5} strokeWidth={3} strokeLinecap="round" />
        </>,
      )}
      {sweep && (
        <View pointerEvents="none" style={[layer, { overflow: 'hidden' }, webOnly({ maskImage: SHAPE_MASK, WebkitMaskImage: SHAPE_MASK, maskSize: '100% 100%', WebkitMaskSize: '100% 100%' })]}>
          <View style={{ position: 'absolute', top: 0, bottom: 0, width: '22%', left: '-35%', backgroundColor: 'rgba(255,246,228,0.6)', opacity: 0 }} {...({ dataSet: { kbsweep: '1' } } as object)} />
        </View>
      )}
    </View>
  );
}
