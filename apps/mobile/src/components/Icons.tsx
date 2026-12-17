import React from 'react';
import { View } from 'react-native';

interface IconProps {
  color?: string;
  size?: number;
}

export function QrScanIcon({ color = '#ffffff', size = 20 }: IconProps) {
  const bracket = Math.max(4, Math.round(size * 0.28));
  const stroke = Math.max(1.8, Math.round(size * 0.095 * 10) / 10);
  const dot = Math.max(2.5, Math.round(size * 0.16));
  const inset = Math.round(size * 0.26);

  return (
    <View style={{ width: size, height: size, position: 'relative' }}>
      {/* Four corner brackets */}
      <View
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: bracket,
          height: bracket,
          borderTopWidth: stroke,
          borderLeftWidth: stroke,
          borderColor: color,
          borderTopLeftRadius: 2,
        }}
      />
      <View
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          width: bracket,
          height: bracket,
          borderTopWidth: stroke,
          borderRightWidth: stroke,
          borderColor: color,
          borderTopRightRadius: 2,
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          width: bracket,
          height: bracket,
          borderBottomWidth: stroke,
          borderLeftWidth: stroke,
          borderColor: color,
          borderBottomLeftRadius: 2,
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: 0,
          right: 0,
          width: bracket,
          height: bracket,
          borderBottomWidth: stroke,
          borderRightWidth: stroke,
          borderColor: color,
          borderBottomRightRadius: 2,
        }}
      />
      {/* Inner QR squares */}
      <View
        style={{
          position: 'absolute',
          top: inset,
          left: inset,
          width: dot,
          height: dot,
          borderRadius: 1,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          top: inset,
          right: inset,
          width: dot,
          height: dot,
          borderRadius: 1,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: inset,
          left: inset,
          width: dot,
          height: dot,
          borderRadius: 1,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: inset,
          right: inset,
          width: dot,
          height: dot,
          borderRadius: 1,
          backgroundColor: color,
          opacity: 0.7,
        }}
      />
    </View>
  );
}

export function GearIcon({ color = '#ffffff', size = 20 }: IconProps) {
  const outer = Math.round(size * 0.62);
  const inner = Math.round(size * 0.24);
  const stroke = Math.max(1.8, Math.round(size * 0.1 * 10) / 10);
  const toothW = Math.max(2.4, Math.round(size * 0.15));
  const toothH = Math.max(3, Math.round(size * 0.18));

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {[0, 45, 90, 135].map((deg) => (
        <View
          key={deg}
          style={{
            position: 'absolute',
            width: toothW,
            height: size * 0.88,
            alignItems: 'center',
            justifyContent: 'space-between',
            transform: [{ rotate: `${deg}deg` }],
          }}
        >
          <View style={{ width: toothW, height: toothH, borderRadius: 1, backgroundColor: color }} />
          <View style={{ width: toothW, height: toothH, borderRadius: 1, backgroundColor: color }} />
        </View>
      ))}
      <View
        style={{
          width: outer,
          height: outer,
          borderRadius: outer / 2,
          borderWidth: stroke,
          borderColor: color,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: inner,
            height: inner,
            borderRadius: inner / 2,
            borderWidth: Math.max(1.5, stroke * 0.85),
            borderColor: color,
          }}
        />
      </View>
    </View>
  );
}

export function SunIcon({ color = '#ffffff', size = 20 }: IconProps) {
  const core = Math.round(size * 0.42);
  const rayW = Math.max(1.8, Math.round(size * 0.1 * 10) / 10);
  const rayH = Math.max(2.5, Math.round(size * 0.15));

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {[0, 45, 90, 135].map((deg) => (
        <View
          key={deg}
          style={{
            position: 'absolute',
            width: rayW,
            height: size * 0.9,
            alignItems: 'center',
            justifyContent: 'space-between',
            transform: [{ rotate: `${deg}deg` }],
          }}
        >
          <View style={{ width: rayW, height: rayH, borderRadius: 1, backgroundColor: color }} />
          <View style={{ width: rayW, height: rayH, borderRadius: 1, backgroundColor: color }} />
        </View>
      ))}
      <View
        style={{
          width: core,
          height: core,
          borderRadius: core / 2,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

export function MoonIcon({ color = '#ffffff', size = 20 }: IconProps) {
  const outer = Math.round(size * 0.72);
  const stroke = Math.max(2, Math.round(size * 0.12));

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View
        style={{
          width: outer,
          height: outer,
          borderRadius: outer / 2,
          borderWidth: stroke,
          borderColor: color,
          borderTopColor: 'transparent',
          borderRightColor: 'transparent',
          transform: [{ rotate: '-25deg' }],
        }}
      />
    </View>
  );
}

export function ArrowUpRightIcon({ color = '#ffffff', size = 18 }: IconProps) {
  const stroke = Math.max(2, Math.round(size * 0.11 * 10) / 10);
  const head = Math.round(size * 0.44);
  const shaft = Math.round(size * 0.62);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View
        style={{
          position: 'absolute',
          top: Math.round(size * 0.2),
          right: Math.round(size * 0.2),
          width: head,
          height: head,
          borderTopWidth: stroke,
          borderRightWidth: stroke,
          borderColor: color,
          borderTopRightRadius: 1.5,
        }}
      />
      <View
        style={{
          width: stroke,
          height: shaft,
          backgroundColor: color,
          borderRadius: 1,
          transform: [{ rotate: '45deg' }],
        }}
      />
    </View>
  );
}

export function ArrowDownLeftIcon({ color = '#ffffff', size = 18 }: IconProps) {
  const stroke = Math.max(2, Math.round(size * 0.11 * 10) / 10);
  const head = Math.round(size * 0.44);
  const shaft = Math.round(size * 0.62);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View
        style={{
          position: 'absolute',
          bottom: Math.round(size * 0.2),
          left: Math.round(size * 0.2),
          width: head,
          height: head,
          borderBottomWidth: stroke,
          borderLeftWidth: stroke,
          borderColor: color,
          borderBottomLeftRadius: 1.5,
        }}
      />
      <View
        style={{
          width: stroke,
          height: shaft,
          backgroundColor: color,
          borderRadius: 1,
          transform: [{ rotate: '45deg' }],
        }}
      />
    </View>
  );
}

export function UsersIcon({ color = '#ffffff', size = 18 }: IconProps) {
  const head = Math.round(size * 0.34);
  const bodyW = Math.round(size * 0.56);
  const bodyH = Math.round(size * 0.28);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View
        style={{
          position: 'absolute',
          top: Math.round(size * 0.14),
          left: Math.round(size * 0.18),
          width: head,
          height: head,
          borderRadius: head / 2,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: Math.round(size * 0.14),
          left: Math.round(size * 0.08),
          width: bodyW,
          height: bodyH,
          borderTopLeftRadius: bodyW / 2,
          borderTopRightRadius: bodyW / 2,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          top: Math.round(size * 0.2),
          right: Math.round(size * 0.16),
          width: Math.round(head * 0.85),
          height: Math.round(head * 0.85),
          borderRadius: head / 2,
          backgroundColor: color,
          opacity: 0.78,
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: Math.round(size * 0.14),
          right: Math.round(size * 0.06),
          width: Math.round(bodyW * 0.76),
          height: Math.round(bodyH * 0.86),
          borderTopLeftRadius: bodyW / 2,
          borderTopRightRadius: bodyW / 2,
          backgroundColor: color,
          opacity: 0.72,
        }}
      />
    </View>
  );
}

export function DiceIcon({ color = '#ffffff', size = 18 }: IconProps) {
  const stroke = Math.max(1.6, Math.round(size * 0.095 * 10) / 10);
  const pip = Math.max(2.4, Math.round(size * 0.14));
  const inset = Math.round(size * 0.22);

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.24),
        borderWidth: stroke,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View
        style={{
          position: 'absolute',
          top: inset,
          left: inset,
          width: pip,
          height: pip,
          borderRadius: pip / 2,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          top: inset,
          right: inset,
          width: pip,
          height: pip,
          borderRadius: pip / 2,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          width: pip,
          height: pip,
          borderRadius: pip / 2,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: inset,
          left: inset,
          width: pip,
          height: pip,
          borderRadius: pip / 2,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: inset,
          right: inset,
          width: pip,
          height: pip,
          borderRadius: pip / 2,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

export function RoomIcon({ color = '#ffffff', size = 16 }: IconProps) {
  const stroke = Math.max(1.6, Math.round(size * 0.1 * 10) / 10);
  const doorW = Math.round(size * 0.56);
  const doorH = Math.round(size * 0.78);
  const knob = Math.max(2.2, Math.round(size * 0.13));

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }}>
      <View
        style={{
          width: doorW,
          height: doorH,
          borderTopWidth: stroke,
          borderLeftWidth: stroke,
          borderRightWidth: stroke,
          borderColor: color,
          borderTopLeftRadius: 3,
          borderTopRightRadius: 3,
          justifyContent: 'center',
          alignItems: 'flex-end',
          paddingRight: Math.max(2, Math.round(size * 0.12)),
        }}
      >
        <View
          style={{
            width: knob,
            height: knob,
            borderRadius: knob / 2,
            backgroundColor: color,
          }}
        />
      </View>
      <View
        style={{
          width: size * 0.85,
          height: stroke,
          backgroundColor: color,
          borderRadius: 1,
        }}
      />
    </View>
  );
}
