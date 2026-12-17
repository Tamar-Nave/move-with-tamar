// The studio medal: the approved champagne-gold medal on a terracotta ribbon, with the studio symbol in relief
// in its centre. Design notes: .claude/skills/studio-design.
import { useId } from 'react';
import { Image, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Polygon, RadialGradient, Stop } from 'react-native-svg';

import { webOnly } from '@/lib/theme';

// The picture is the left of the three medals the owner chose, cut to this box (600x1064, four times its size).
const PICTURE = require('../../assets/images/medal.jpg');
const PIC = { width: 150, height: 266, left: 0, top: 0, boxWidth: 150, boxHeight: 266, centreX: 78, centreY: 181, patch: 40 };
const FADE = 'radial-gradient(ellipse 62% 60% at 50% 50%, #000 78%, transparent 100%)';
const fill = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const;

export function MedalArt({ width, locked, shine }: { width: number; locked?: boolean; shine?: boolean }) {
  const id = 'md' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const k = width / PIC.boxWidth;
  const height = PIC.boxHeight * k;
  return (
    <View
      style={[
        { width, height, overflow: 'hidden' },
        webOnly({ maskImage: FADE, WebkitMaskImage: FADE, ...(locked ? { filter: 'grayscale(1) brightness(1.1)' } : {}) }),
        locked ? { opacity: 0.32 } : null,
      ]}
      accessible accessibilityRole="image" accessibilityLabel={locked ? 'מדליה שעוד לא התקבלה' : 'מדליה'}>
      {/* placed with `left` on purpose: the picture must not mirror in a right-to-left page */}
      <Image source={PICTURE} style={{ position: 'absolute', width: PIC.width * k, height: PIC.height * k, left: -PIC.left * k, top: -PIC.top * k }} />
      <Svg width={width} height={height} viewBox={`0 0 ${PIC.boxWidth} ${PIC.boxHeight}`} style={{ position: 'absolute', top: 0, left: 0 }}>
        <Defs>
          <RadialGradient id={`${id}face`} cx="38%" cy="32%" r="80%">
            <Stop offset={0} stopColor="#FBEAC0" /><Stop offset={0.55} stopColor="#DDB974" /><Stop offset={1} stopColor="#B68A47" />
          </RadialGradient>
          <LinearGradient id={`${id}gold`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset={0} stopColor="#FFF3D2" /><Stop offset={0.3} stopColor="#E9CD93" /><Stop offset={0.55} stopColor="#C59A55" /><Stop offset={0.75} stopColor="#F1DBA6" /><Stop offset={1} stopColor="#A87C3C" />
          </LinearGradient>
        </Defs>
        <Circle cx={PIC.centreX} cy={PIC.centreY} r={PIC.patch} fill={`url(#${id}face)`} />
        <Circle cx={PIC.centreX} cy={PIC.centreY} r={PIC.patch - 1} fill="none" stroke="#9C7436" strokeOpacity={0.45} strokeWidth={1.2} />
        <Circle cx={PIC.centreX} cy={PIC.centreY} r={PIC.patch - 2.4} fill="none" stroke="#FFF3D2" strokeOpacity={0.8} strokeWidth={1} />
        <G transform={`translate(${PIC.centreX} ${PIC.centreY}) scale(0.064) translate(-960 -825)`}>
          {([['#7A5520', 14, 16], ['#FFF6DC', -11, -12], [`url(#${id}gold)`, 0, 0]] as const).map(([color, dx, dy]) => (
            <G key={dx} transform={`translate(${dx} ${dy})`}>
              <Circle cx={907} cy={475} r={40} fill={color} />
              <Polygon points="710,567 1104,567 1082,595 732,595" fill={color} />
              <Polygon points="894,648 921,670 921,1108 1194,740 1194,955 1221,976 1221,648 894,1200" fill={color} />
            </G>
          ))}
        </G>
      </Svg>
      {shine && <View pointerEvents="none" style={fill} {...({ dataSet: { medalshine: '1' } } as object)} />}
    </View>
  );
}
