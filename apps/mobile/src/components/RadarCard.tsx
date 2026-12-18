import type { AvatarCrop, RadarPeer, RadarStatus } from '@localdrop/core';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, space } from '../theme';
import { RefreshIcon, UsersIcon } from './Icons';
import { Button, Card, Eyebrow, SafeAvatar, useCornerRadius, useScaledFont, useTheme } from './ui';

interface RadarCardProps {
  visible: boolean;
  status: RadarStatus;
  peers: RadarPeer[];
  avatarUri?: string | null;
  avatarCrop?: AvatarCrop | null;
  onToggleVisible: () => void;
  onRefresh: () => void;
  onRequestDrop: (peer: RadarPeer) => void;
}

export function RadarCard({
  visible,
  status,
  peers,
  avatarUri,
  avatarCrop,
  onToggleVisible,
  onRefresh,
  onRequestDrop,
}: RadarCardProps) {
  const { colors, reducedMotion } = useTheme();
  const controlRadius = useCornerRadius('control');
  const titleSize = useScaledFont(16.5);
  const subSize = useScaledFont(12.5);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const ringScale = useRef(new Animated.Value(0.25)).current;
  const ringOpacity = useRef(new Animated.Value(0.75)).current;
  const ring2Scale = useRef(new Animated.Value(0.25)).current;
  const ring2Opacity = useRef(new Animated.Value(0.55)).current;
  const thumbAnim = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const toggleScale = useRef(new Animated.Value(1)).current;
  const refreshSpin = useRef(new Animated.Value(0)).current;

  const handleRefreshPress = () => {
    onRefresh();
    if (reducedMotion) return;
    refreshSpin.setValue(0);
    Animated.timing(refreshSpin, {
      toValue: 1,
      duration: 550,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };

  useEffect(() => {
    if (reducedMotion) {
      thumbAnim.setValue(visible ? 1 : 0);
      return;
    }
    Animated.spring(thumbAnim, {
      toValue: visible ? 1 : 0,
      friction: 7,
      tension: 240,
      useNativeDriver: true,
    }).start();
  }, [reducedMotion, thumbAnim, visible]);

  const effectiveSelectedId =
    selectedId && peers.some((p) => p.id === selectedId) ? selectedId : (peers[0]?.id ?? null);

  useEffect(() => {
    if (!visible || reducedMotion) {
      ringScale.setValue(0.25);
      ringOpacity.setValue(0);
      ring2Scale.setValue(0.25);
      ring2Opacity.setValue(0);
      return;
    }

    const pulse1 = Animated.loop(
      Animated.parallel([
        Animated.timing(ringScale, { toValue: 1, duration: 2200, useNativeDriver: true }),
        Animated.timing(ringOpacity, { toValue: 0, duration: 2200, useNativeDriver: true }),
      ]),
    );
    const pulse2 = Animated.loop(
      Animated.sequence([
        Animated.delay(1100),
        Animated.parallel([
          Animated.timing(ring2Scale, { toValue: 1, duration: 2200, useNativeDriver: true }),
          Animated.timing(ring2Opacity, { toValue: 0, duration: 2200, useNativeDriver: true }),
        ]),
      ]),
    );

    pulse1.start();
    pulse2.start();
    return () => {
      pulse1.stop();
      pulse2.stop();
    };
  }, [reducedMotion, ring2Opacity, ring2Scale, ringOpacity, ringScale, visible]);

  const selected = peers.find((p) => p.id === effectiveSelectedId) ?? null;
  const groupCount = peers.filter((p) => Boolean(p.room)).length;

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View>
          <Eyebrow>Nearby radar</Eyebrow>
          <Text style={[styles.title, { fontSize: titleSize, color: colors.text }]}>
            {visible
              ? peers.length > 0
                ? groupCount > 0
                  ? `${peers.length} active · ${groupCount} ${groupCount === 1 ? 'room' : 'rooms'}`
                  : `${peers.length} ${peers.length === 1 ? 'device' : 'devices'} in range`
                : 'Scanning devices & groups'
              : 'Radar paused'}
          </Text>
        </View>
        <View style={styles.headActions}>
          {visible ? (
            <Pressable
              onPress={handleRefreshPress}
              accessibilityRole="button"
              accessibilityLabel="Refresh nearby radar"
              style={[
                styles.refreshBtn,
                {
                  borderColor: colors.borderStrong,
                  backgroundColor: colors.panel,
                },
              ]}
            >
              <Animated.View
                style={{
                  transform: [
                    {
                      rotate: refreshSpin.interpolate({
                        inputRange: [0, 1],
                        outputRange: ['0deg', '360deg'],
                      }),
                    },
                  ],
                }}
              >
                <RefreshIcon color={colors.text} size={17} />
              </Animated.View>
            </Pressable>
          ) : null}

          <Animated.View style={{ transform: [{ scale: toggleScale }] }}>
            <Pressable
              onPress={onToggleVisible}
              onPressIn={() => {
                if (!reducedMotion) {
                  Animated.spring(toggleScale, { toValue: 0.94, friction: 6, tension: 260, useNativeDriver: true }).start();
                }
              }}
              onPressOut={() => {
                if (!reducedMotion) {
                  Animated.spring(toggleScale, { toValue: 1, friction: 6, tension: 260, useNativeDriver: true }).start();
                }
              }}
              style={[
                styles.toggle,
                {
                  borderColor: visible ? colors.orange : colors.borderStrong,
                  backgroundColor: colors.panel,
                },
              ]}
            >
            <Text style={[styles.toggleText, { color: colors.text }]}>
              {visible ? 'Visible' : 'Hidden'}
            </Text>
            <View
              style={[
                styles.switchTrack,
                { backgroundColor: visible ? colors.orange : colors.borderStrong },
              ]}
            >
              <Animated.View
                style={[
                  styles.switchThumb,
                  {
                    transform: [
                      {
                        translateX: thumbAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0, 16],
                        }),
                      },
                    ],
                  },
                ]}
              />
            </View>
          </Pressable>
        </Animated.View>
        </View>
      </View>

      <LinearGradient
        colors={[colors.heroGradient[0], colors.heroGradient[1], colors.heroGradient[2]]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.map, { borderColor: 'rgba(255,255,255,0.22)' }]}
      >
        {visible ? (
          <>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.ring,
                {
                  borderColor: 'rgba(255, 255, 255, 0.75)',
                  opacity: ringOpacity,
                  transform: [{ scale: ringScale }],
                },
              ]}
            />
            <Animated.View
              pointerEvents="none"
              style={[
                styles.ring,
                {
                  borderColor: 'rgba(255, 255, 255, 0.55)',
                  opacity: ring2Opacity,
                  transform: [{ scale: ring2Scale }],
                },
              ]}
            />
          </>
        ) : null}

        <View style={styles.selfDotWrap}>
          {avatarUri ? (
            <SafeAvatar
              uri={avatarUri}
              crop={avatarCrop}
              size={30}
              borderColor="#ffffff"
              borderWidth={2}
              backgroundColor={colors.orange}
              fallbackText="Y"
              fallbackColor={colors.onAccent}
            />
          ) : (
            <View style={[styles.selfDot, { backgroundColor: colors.orange }]} />
          )}
          <Text style={styles.selfLabel}>You</Text>
        </View>

        {peers.length > 0 ? (
          <View style={styles.nodesRow}>
            {peers.map((peer) => {
              const isSelected = peer.id === effectiveSelectedId;
              const hasRoom = Boolean(peer.room);
              const isGroup = Boolean(peer.room?.isGroup);
              return (
                <Pressable
                  key={peer.id}
                  onPress={() => setSelectedId(peer.id)}
                  style={[
                    styles.nodeChip,
                    {
                      borderColor: isSelected
                        ? '#ffffff'
                        : hasRoom
                          ? colors.orange
                          : 'rgba(255, 255, 255, 0.42)',
                      backgroundColor: isSelected
                        ? '#ffffff'
                        : hasRoom
                          ? colors.panelStrong
                          : 'rgba(255, 255, 255, 0.16)',
                    },
                  ]}
                >
                  {peer.avatar ? (
                    <SafeAvatar
                      uri={peer.avatar}
                      crop={peer.avatarCrop}
                      size={24}
                      backgroundColor={
                        isSelected
                          ? colors.red
                          : hasRoom
                            ? colors.orange
                            : 'rgba(255, 255, 255, 0.28)'
                      }
                      fallbackText={peer.name.slice(0, 1).toUpperCase()}
                      fallbackColor="#ffffff"
                      fallbackFontSize={11.5}
                    />
                  ) : (
                    <View
                      style={[
                        styles.avatar,
                        {
                          backgroundColor: isSelected
                            ? colors.red
                            : hasRoom
                              ? colors.orange
                              : 'rgba(255, 255, 255, 0.28)',
                        },
                      ]}
                    >
                      {hasRoom ? (
                        <UsersIcon color="#ffffff" size={14} />
                      ) : (
                        <Text style={styles.avatarText}>{peer.name.slice(0, 1).toUpperCase()}</Text>
                      )}
                    </View>
                  )}
                  <Text
                    style={[styles.nodeName, { color: isSelected ? colors.red : '#ffffff' }]}
                    numberOfLines={1}
                  >
                    {peer.name}
                    {peer.room ? ` · ${isGroup ? `${peer.room.memberCount}g` : 'Room'}` : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </LinearGradient>

      {selected ? (
        <View
          style={[
            styles.inspector,
            {
              borderRadius: controlRadius,
              borderColor: colors.borderStrong,
              backgroundColor: colors.inputBg,
            },
          ]}
        >
          <View style={styles.inspectorRow}>
            {selected.avatar ? (
              <SafeAvatar
                uri={selected.avatar}
                crop={selected.avatarCrop}
                size={34}
                backgroundColor={colors.orange}
                fallbackText={selected.name.slice(0, 1).toUpperCase()}
                fallbackColor={colors.onAccent}
                fallbackFontSize={14}
              />
            ) : (
              <View style={[styles.avatarLg, { backgroundColor: colors.orange }]}>
                {selected.room ? (
                  <UsersIcon color="#ffffff" size={18} />
                ) : (
                  <Text style={styles.avatarLgText}>{selected.name.slice(0, 1).toUpperCase()}</Text>
                )}
              </View>
            )}
            <View style={styles.inspectorMeta}>
              <Text style={[styles.inspectorName, { color: colors.text }]}>{selected.name}</Text>
              <Text style={[styles.inspectorSub, { color: colors.muted }]}>
                {selected.room
                  ? `${selected.room.isGroup ? `Group (${selected.room.memberCount} devices)` : 'Active room'} · ${selected.room.code}`
                  : `${String(selected.platform).toUpperCase()} · Online now`}
              </Text>
            </View>
          </View>
          <Button
            label={
              selected.room
                ? selected.room.isGroup
                  ? 'Request to join group'
                  : 'Request to join room'
                : 'Link & request drop'
            }
            variant="primary"
            onPress={() => onRequestDrop(selected)}
          />
        </View>
      ) : (
        <Text style={[styles.empty, { fontSize: subSize, color: colors.muted }]}>
          {visible
            ? 'Scanning for nearby devices and active groups. Open LocalDrop on another phone or browser to link.'
            : 'Turn on visibility to appear on nearby radars and discover groups.'}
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
  headActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
  },
  refreshBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16.5,
    fontWeight: '700',
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  toggleText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  switchTrack: {
    width: 38,
    height: 22,
    borderRadius: 11,
    padding: 3,
    justifyContent: 'center',
  },
  switchThumb: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#ffffff',
  },
  selfAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  map: {
    minHeight: 164,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.md,
    gap: space.md,
    overflow: 'hidden',
  },
  ring: {
    position: 'absolute',
    width: 166,
    height: 166,
    borderRadius: 83,
    borderWidth: 1.5,
  },
  selfDotWrap: {
    alignItems: 'center',
    gap: 3,
  },
  selfDot: {
    width: 15,
    height: 15,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  selfLabel: {
    color: 'rgba(255,255,255,0.88)',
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
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    maxWidth: 185,
  },
  avatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  avatarText: {
    color: '#ffffff',
    fontSize: 11.5,
    fontWeight: '700',
  },
  avatarLg: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarLgImg: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  avatarLgText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  nodeName: {
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  inspector: {
    padding: space.md,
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
