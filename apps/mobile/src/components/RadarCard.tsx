import type { RadarPeer, RadarStatus } from '@localdrop/core';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, space } from '../theme';
import { Button, Card, Eyebrow, StatusDot, useTheme } from './ui';

interface RadarCardProps {
  visible: boolean;
  status: RadarStatus;
  peers: RadarPeer[];
  onToggleVisible: () => void;
  onRequestDrop: (peer: RadarPeer) => void;
}

export function RadarCard({
  visible,
  status,
  peers,
  onToggleVisible,
  onRequestDrop,
}: RadarCardProps) {
  const { colors } = useTheme();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const ringScale = useRef(new Animated.Value(0.25)).current;
  const ringOpacity = useRef(new Animated.Value(0.75)).current;

  useEffect(() => {
    if (peers.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !peers.some((p) => p.id === selectedId)) {
      setSelectedId(peers[0]!.id);
    }
  }, [peers, selectedId]);

  useEffect(() => {
    if (!visible) {
      ringScale.setValue(0.25);
      ringOpacity.setValue(0);
      return;
    }
    const anim = Animated.loop(
      Animated.parallel([
        Animated.timing(ringScale, { toValue: 1, duration: 2400, useNativeDriver: true }),
        Animated.timing(ringOpacity, { toValue: 0, duration: 2400, useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [ringOpacity, ringScale, visible]);

  const selected = peers.find((p) => p.id === selectedId) ?? null;

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View>
          <Eyebrow>Nearby radar</Eyebrow>
          <Text style={[styles.title, { color: colors.text }]}>
            {visible ? `${peers.length} device${peers.length === 1 ? '' : 's'} detected` : 'Radar paused'}
          </Text>
        </View>
        <Pressable
          onPress={onToggleVisible}
          style={[
            styles.toggle,
            {
              borderColor: visible ? colors.orange : colors.borderStrong,
              backgroundColor: visible ? 'rgba(255,107,26,0.16)' : colors.inputBg,
            },
          ]}
        >
          <StatusDot tone={visible ? (status === 'online' ? 'live' : 'wait') : 'bad'} />
          <Text style={[styles.toggleText, { color: colors.text }]}>
            {visible ? 'Visible' : 'Hidden'}
          </Text>
        </Pressable>
      </View>

      <LinearGradient
        colors={[colors.heroGradient[0], colors.heroGradient[1], colors.heroGradient[2]]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.map, { borderColor: 'rgba(255,255,255,0.22)' }]}
      >
        {visible ? (
          <Animated.View
            style={[
              styles.ring,
              {
                borderColor: colors.orange,
                opacity: ringOpacity,
                transform: [{ scale: ringScale }],
              },
            ]}
          />
        ) : null}

        <View style={styles.selfDotWrap}>
          <View style={[styles.selfDot, { backgroundColor: colors.orange }]} />
          <Text style={[styles.selfLabel, { color: colors.muted }]}>You</Text>
        </View>

        {peers.length > 0 ? (
          <View style={styles.nodesRow}>
            {peers.map((peer) => {
              const isSelected = peer.id === selectedId;
              return (
                <Pressable
                  key={peer.id}
                  onPress={() => setSelectedId(peer.id)}
                  style={[
                    styles.nodeChip,
                    {
                      borderColor: isSelected ? '#ffffff' : 'rgba(255, 255, 255, 0.45)',
                      backgroundColor: isSelected ? '#ffffff' : 'rgba(255, 255, 255, 0.2)',
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.avatar,
                      { backgroundColor: isSelected ? colors.red : 'rgba(255, 255, 255, 0.28)' },
                    ]}
                  >
                    <Text style={styles.avatarText}>{peer.name.slice(0, 1).toUpperCase()}</Text>
                  </View>
                  <Text
                    style={[styles.nodeName, { color: isSelected ? colors.red : '#ffffff' }]}
                    numberOfLines={1}
                  >
                    {peer.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </LinearGradient>

      {selected ? (
        <View style={[styles.inspector, { borderColor: colors.borderStrong, backgroundColor: colors.inputBg }]}>
          <View style={styles.inspectorRow}>
            <View style={[styles.avatar, { backgroundColor: colors.orange }]}>
              <Text style={styles.avatarText}>{selected.name.slice(0, 1).toUpperCase()}</Text>
            </View>
            <View style={styles.inspectorMeta}>
              <Text style={[styles.inspectorName, { color: colors.text }]}>{selected.name}</Text>
              <Text style={[styles.inspectorSub, { color: colors.muted }]}>
                {String(selected.platform).toUpperCase()} · Online now
              </Text>
            </View>
          </View>
          <Button
            label="Link & request drop"
            variant="primary"
            onPress={() => onRequestDrop(selected)}
          />
        </View>
      ) : (
        <Text style={[styles.empty, { color: colors.muted }]}>
          {visible
            ? 'Open LocalDrop on another phone or browser to see it appear on the radar.'
            : 'Turn on visibility to appear on nearby radars and request drops.'}
        </Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.md,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  title: {
    fontSize: 16.5,
    fontWeight: '700',
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  toggleText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  map: {
    minHeight: 148,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.md,
    gap: space.md,
    overflow: 'hidden',
  },
  mapDeepGlow: {
    position: 'absolute',
    top: -40,
    left: -30,
    width: 180,
    height: 180,
    borderRadius: 90,
    opacity: 0.55,
  },
  ring: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 1.5,
  },
  selfDotWrap: {
    alignItems: 'center',
    gap: 3,
  },
  selfDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  selfLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  nodesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.sm,
  },
  nodeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    maxWidth: 160,
  },
  avatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#ffffff',
    fontSize: 11.5,
    fontWeight: '700',
  },
  nodeName: {
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  inspector: {
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: space.md,
  },
  inspectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
  },
  inspectorMeta: {
    flex: 1,
  },
  inspectorName: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  inspectorSub: {
    fontSize: 12,
  },
  empty: {
    fontSize: 12.5,
    lineHeight: 18,
  },
});
