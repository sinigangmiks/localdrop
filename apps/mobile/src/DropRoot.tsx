import {
  formatRoomCode,
  generateRandomDeviceName,
  isValidRoomCode,
  normalizeRoomCode,
  parseRoomFromUrl,
  type AvatarCrop,
  type RadarPeer,
} from '@localdrop/core';
import { LinearGradient } from 'expo-linear-gradient';
import { useShareIntent } from 'expo-share-intent';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Linking, Modal, Pressable, StyleSheet, Text, View, useColorScheme, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AvatarCropModal } from './components/AvatarCropModal';
import { HomeScreen } from './components/HomeScreen';
import { GearIcon, MoonIcon, SunIcon } from './components/Icons';
import { JoinCodeModal } from './components/JoinCodeModal';
import { OfferModal } from './components/OfferModal';
import { OverAppNotif, type MobileOverAppNotification } from './components/OverAppNotif';
import { QuickDropWidget } from './components/QuickDropWidget';
import { RoomScreen } from './components/RoomScreen';
import { ScannerModal } from './components/ScannerModal';
import { SettingsModal } from './components/SettingsModal';
import { Button, Eyebrow, SafeAvatar, StatusDot, ThemeProvider } from './components/ui';
import { useDrop } from './hooks/use-drop';
import { useMobileRadar } from './hooks/use-radar';
import { useAppUpdates } from './hooks/use-updates';
import { platform } from './lib/env';
import {
  clearLocalDropCache,
  clearStoredAvatar,
  createPresetAvatarDataUrl,
  getAvatarDataUrl,
  getAvatarTooLargeReason,
  getOrAssignStoredDeviceName,
  getStoredAvatarUri,
  loadStoredAvatarDisplayUri,
  loadStoredPrefs,
  pickAndStoreAvatar,
  saveStoredDeviceName,
  saveStoredPrefs,
} from './lib/files';
import {
  ACCENT_HEX,
  ICON_GLYPHS,
  buildColors,
  radius,
  space,
  type AccentPreset,
  type CornerStyle,
  type DensityMode,
  type IconStyle,
  type TextScale,
  type ThemeMode,
  type ThemePreference,
} from './theme';

export function DropRoot() {
  const initialPrefs = useMemo(() => loadStoredPrefs(), []);
  const systemScheme = useColorScheme();
  const [modePref, setModePref] = useState<ThemePreference>(initialPrefs.mode);
  const mode: ThemeMode = modePref === 'system' ? (systemScheme === 'light' ? 'light' : 'dark') : modePref;
  const [accent, setAccent] = useState<AccentPreset>(
    initialPrefs.accent in ACCENT_HEX ? (initialPrefs.accent as AccentPreset) : 'ember',
  );
  const [icon, setIcon] = useState<IconStyle>('arrows');
  const [density, setDensity] = useState<DensityMode>(initialPrefs.density);
  const [cornerStyle, setCornerStyle] = useState<CornerStyle>(initialPrefs.cornerStyle);
  const [textScale, setTextScale] = useState<TextScale>(initialPrefs.textScale);
  const [highContrast, setHighContrast] = useState(initialPrefs.highContrast);
  const [hapticsEnabled, setHapticsEnabled] = useState(initialPrefs.hapticsEnabled);
  const [reducedMotion, setReducedMotion] = useState(initialPrefs.reducedMotion);
  const [widgetEnabled, setWidgetEnabled] = useState(initialPrefs.widgetEnabled);
  const [customAvatarUri, setCustomAvatarUri] = useState<string | null>(() => getStoredAvatarUri());
  const [presetAvatarId, setPresetAvatarId] = useState<string | null>(initialPrefs.presetAvatarId);
  const [avatarCrop, setAvatarCrop] = useState<AvatarCrop | null>(initialPrefs.avatarCrop);
  const [pendingCropImage, setPendingCropImage] = useState<{
    uri: string;
    width: number;
    height: number;
  } | null>(null);
  const peerSig = initialPrefs.peerSig;
  const avatarUri =
    customAvatarUri ?? (presetAvatarId ? createPresetAvatarDataUrl(presetAvatarId) : null);
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | undefined>(undefined);
  const [avatarWarning, setAvatarWarning] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [autoAccept, setAutoAccept] = useState(initialPrefs.autoAccept);
  const [autoUpdate, setAutoUpdate] = useState(initialPrefs.autoUpdate);
  const [customServer, setCustomServer] = useState(initialPrefs.customServer);
  const [cacheStatus, setCacheStatus] = useState<string | null>(null);
  const [deviceName, setDeviceNameState] = useState(() =>
    getOrAssignStoredDeviceName(generateRandomDeviceName),
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void loadStoredAvatarDisplayUri().then((uri) => {
      if (active && uri) {
        setCustomAvatarUri(uri);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void getAvatarDataUrl(presetAvatarId).then((url) => {
      if (active) setAvatarDataUrl(url ?? undefined);
    });
    void getAvatarTooLargeReason().then((reason) => {
      if (active) setAvatarWarning(reason);
    });
    return () => {
      active = false;
    };
  }, [customAvatarUri, presetAvatarId]);

  const setDeviceName = useCallback((next: string) => {
    const cleaned = next.slice(0, 32);
    setDeviceNameState(cleaned);
    saveStoredDeviceName(cleaned);
  }, []);

  const handleRandomizeName = useCallback(() => {
    const next = generateRandomDeviceName(deviceName.trim());
    setDeviceNameState(next);
    saveStoredDeviceName(next);
  }, [deviceName]);

  const activeColors = useMemo(
    () => buildColors(mode, accent, highContrast),
    [accent, highContrast, mode],
  );
  const toggleTheme = useCallback(
    () => setModePref((m) => (m === 'dark' || (m === 'system' && mode === 'dark') ? 'light' : 'dark')),
    [mode],
  );

  const drop = useDrop(
    deviceName,
    customServer,
    autoAccept,
    avatarDataUrl,
    hapticsEnabled,
    peerSig,
    avatarCrop,
  );
  const radar = useMobileRadar(
    deviceName,
    customServer,
    avatarDataUrl,
    initialPrefs.radarVisible,
    hapticsEnabled,
    peerSig,
    avatarCrop,
  );
  const updates = useAppUpdates(autoUpdate);
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent();

  useEffect(() => {
    saveStoredPrefs({
      mode: modePref,
      accent,
      presetAvatarId,
      avatarCrop,
      peerSig,
      autoAccept,
      autoUpdate,
      radarVisible: radar.visible,
      customServer,
      density,
      cornerStyle,
      textScale,
      highContrast,
      hapticsEnabled,
      reducedMotion,
      widgetEnabled,
    });
  }, [
    accent,
    autoAccept,
    autoUpdate,
    avatarCrop,
    cornerStyle,
    customServer,
    density,
    hapticsEnabled,
    highContrast,
    modePref,
    peerSig,
    presetAvatarId,
    radar.visible,
    reducedMotion,
    textScale,
    widgetEnabled,
  ]);

  const [scanning, setScanning] = useState(false);
  const [joining, setJoining] = useState(false);
  const [heroHeight, setHeroHeight] = useState(140);
  const [bodyOffsetInSheet, setBodyOffsetInSheet] = useState(14);
  const { width: winWidth } = useWindowDimensions();
  const isNarrow = winWidth <= 360;
  const autoSentOfferRef = useRef<string | null>(null);

  const handleDeepLink = useCallback(
    (url: string | null | undefined) => {
      if (!url) return;
      const lower = url.toLowerCase();
      if (lower.startsWith('localdrop://host')) {
        drop.startHosting();
        return;
      }
      if (lower.startsWith('localdrop://scan')) {
        setScanning(true);
        return;
      }
      const codeMatch = /[?&]code=([^&#]+)/i.exec(url);
      if (codeMatch?.[1]) {
        const candidate = normalizeRoomCode(decodeURIComponent(codeMatch[1]));
        if (isValidRoomCode(candidate)) {
          drop.join(candidate);
          return;
        }
      }
      const parsedCode = parseRoomFromUrl(url);
      if (parsedCode) {
        drop.join(parsedCode);
      }
    },
    [drop.join, drop.startHosting],
  );

  useEffect(() => {
    void Linking.getInitialURL().then(handleDeepLink);
    const sub = Linking.addEventListener('url', ({ url }) => handleDeepLink(url));
    return () => sub.remove();
  }, [handleDeepLink]);

  const handleAccentChange = useCallback((next: AccentPreset) => {
    setAccent(next);
  }, []);

  // Auto-accept incoming offers when enabled in Settings.
  useEffect(() => {
    if (!autoAccept || !drop.incomingOffer) return;
    if (autoSentOfferRef.current === drop.incomingOffer.transferId) return;
    autoSentOfferRef.current = drop.incomingOffer.transferId;
    drop.acceptOffer();
  }, [autoAccept, drop.acceptOffer, drop.incomingOffer]);

  const sharedItems = useMemo(() => {
    if (!hasShareIntent || !shareIntent?.files?.length) return [];
    return shareIntent.files.map((f) => ({
      uri: f.path,
      name: f.fileName,
      size: f.size,
      mime: f.mimeType,
    }));
  }, [hasShareIntent, shareIntent]);

  // If already connected in a room when files are shared from another app, send immediately.
  useEffect(() => {
    if (drop.status === 'connected' && sharedItems.length > 0) {
      drop.sendSharedFiles(sharedItems);
      resetShareIntent();
    }
  }, [drop.sendSharedFiles, drop.status, resetShareIntent, sharedItems]);

  const fadeAnim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reducedMotion) {
      fadeAnim.setValue(1);
      return;
    }
    fadeAnim.setValue(0.82);
    Animated.timing(fadeAnim, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, [drop.phase, accent, mode, fadeAnim, reducedMotion]);

  const handleScan = useCallback(
    (payload: string) => {
      setScanning(false);
      const code = parseRoomFromUrl(payload);
      if (code) {
        drop.join(code);
      } else {
        drop.reportError('That QR code is not a LocalDrop pairing code.');
      }
    },
    [drop.join, drop.reportError],
  );

  const handleRequestDrop = useCallback(
    (peer: RadarPeer) => {
      const { code, kind } = radar.requestDrop(peer);
      if (kind === 'join') {
        drop.join(code);
      } else {
        drop.startHostingWithCode(code);
      }
    },
    [drop.join, drop.startHostingWithCode, radar.requestDrop],
  );

  useEffect(() => {
    if (drop.phase === 'room' && drop.role === 'host' && drop.code) {
      radar.setActiveRoom({
        code: drop.code,
        memberCount: Math.max(1, drop.peerCount + 1),
        isGroup: drop.peerCount > 1,
      });
    } else {
      radar.setActiveRoom(undefined);
    }
  }, [drop.code, drop.peerCount, drop.phase, drop.role, radar.setActiveRoom]);

  const handleAcceptRequest = useCallback(() => {
    if (!radar.incomingRequest) return;
    const code = radar.incomingRequest.code;
    radar.dismissRequest();
    drop.join(code);
  }, [drop.join, radar.dismissRequest, radar.incomingRequest]);

  const handleClearCache = useCallback(() => {
    const count = clearLocalDropCache();
    setCacheStatus(
      count === 0 ? 'Cache is already clean.' : `Cleared ${count} temporary file${count === 1 ? '' : 's'}.`,
    );
  }, []);

  const handlePickAvatar = useCallback(() => {
    setAvatarUploading(true);
    setAvatarWarning(null);
    void pickAndStoreAvatar()
      .then((res) => {
        if (!res) return;
        setPresetAvatarId(null);
        setCustomAvatarUri(res.uri);
        setAvatarWarning(null);
        setPendingCropImage({ uri: res.uri, width: res.width, height: res.height });
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : 'Could not load that image.';
        setAvatarWarning(msg);
        drop.reportError(msg);
      })
      .finally(() => {
        setAvatarUploading(false);
      });
  }, [drop.reportError]);

  const handleSelectPresetAvatar = useCallback((id: string) => {
    clearStoredAvatar();
    setCustomAvatarUri(null);
    setAvatarCrop(null);
    setAvatarWarning(null);
    setPresetAvatarId(id);
  }, []);

  const handleRemoveAvatar = useCallback(() => {
    clearStoredAvatar();
    setCustomAvatarUri(null);
    setAvatarCrop(null);
    setAvatarWarning(null);
    setPresetAvatarId(null);
  }, []);

  const [overNotif, setOverNotif] = useState<MobileOverAppNotification | null>(null);
  const overNotifTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMsgCountRef = useRef(0);
  const lastDoneCountRef = useRef(0);

  const pushOverNotif = useCallback((next: Omit<MobileOverAppNotification, 'id'>, durationMs = 4200) => {
    if (overNotifTimerRef.current) clearTimeout(overNotifTimerRef.current);
    setOverNotif({ ...next, id: String(Date.now()) });
    overNotifTimerRef.current = setTimeout(() => {
      setOverNotif(null);
      overNotifTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (overNotifTimerRef.current) clearTimeout(overNotifTimerRef.current);
    };
  }, []);

  const dismissOverNotif = useCallback(() => {
    if (overNotifTimerRef.current) {
      clearTimeout(overNotifTimerRef.current);
      overNotifTimerRef.current = null;
    }
    setOverNotif(null);
    if (drop.notice) drop.dismissNotice();
  }, [drop.dismissNotice, drop.notice]);

  useEffect(() => {
    if (drop.notice) {
      pushOverNotif({ title: 'LocalDrop', body: drop.notice, tone: 'accent' });
    }
  }, [drop.notice, pushOverNotif]);

  useEffect(() => {
    if (radar.incomingRequest) {
      pushOverNotif({
        title: radar.incomingRequest.kind === 'join' ? 'Group join request' : 'Incoming drop request',
        body:
          radar.incomingRequest.kind === 'join'
            ? `${radar.incomingRequest.fromName} wants to join your room.`
            : `${radar.incomingRequest.fromName} wants to connect and share files.`,
        tone: 'accent',
      });
    }
  }, [pushOverNotif, radar.incomingRequest]);

  useEffect(() => {
    if (drop.incomingOffer) {
      pushOverNotif({
        title: 'Incoming files',
        body: `${drop.incomingOffer.files.length} file(s) ready to accept.`,
        tone: 'live',
        actionLabel: 'Accept',
        onAction: drop.acceptOffer,
      });
    }
  }, [drop.acceptOffer, drop.incomingOffer, pushOverNotif]);

  useEffect(() => {
    if (drop.messages.length > lastMsgCountRef.current) {
      const latest = drop.messages[drop.messages.length - 1];
      if (latest && latest.sender === 'peer') {
        pushOverNotif({
          title: latest.senderName ?? drop.peerName ?? 'Peer',
          body: latest.text,
          tone: 'accent',
        });
      }
    }
    lastMsgCountRef.current = drop.messages.length;
  }, [drop.messages, drop.peerName, pushOverNotif]);

  useEffect(() => {
    const doneCount = drop.transfers.filter((t) => t.status === 'done').length;
    if (doneCount > lastDoneCountRef.current) {
      pushOverNotif({
        title: 'Transfer complete',
        body: 'Files finished transferring.',
        tone: 'live',
      });
    }
    lastDoneCountRef.current = doneCount;
  }, [drop.transfers, pushOverNotif]);

  useEffect(() => {
    if (drop.idleWarning) {
      pushOverNotif(
        {
          title: 'Room closing soon',
          body: 'No activity for 4 minutes. Room will close in 60s.',
          tone: 'warn',
          actionLabel: 'Keep open',
          onAction: drop.keepAlive,
        },
        15000,
      );
    }
  }, [drop.idleWarning, drop.keepAlive, pushOverNotif]);

  useEffect(() => {
    if (updates.state === 'ready') {
      pushOverNotif({
        title: 'Update ready',
        body: 'A new version of LocalDrop is ready to apply.',
        tone: 'live',
        actionLabel: 'Restart',
        onAction: updates.applyUpdate,
      });
    }
  }, [pushOverNotif, updates.applyUpdate, updates.state]);

  const handleLeave = useCallback(() => {
    const hasInFlight = drop.transfers.some((t) => t.status === 'active' || t.status === 'offered');
    if (!hasInFlight) {
      drop.leave();
      return;
    }
    Alert.alert(
      'Transfer in progress',
      'Leaving now will cancel active or pending transfers. Leave anyway?',
      [
        { text: 'Stay', style: 'cancel' },
        { text: 'Leave', style: 'destructive', onPress: drop.leave },
      ],
    );
  }, [drop.leave, drop.transfers]);

  const connected = drop.status === 'connected';
  const tone = connected
    ? 'live'
    : drop.status === 'error' || drop.status === 'closed'
      ? 'bad'
      : 'wait';

  const themeValue = useMemo(
    () => ({
      mode,
      accent,
      icon,
      density,
      cornerStyle,
      textScale,
      highContrast,
      reducedMotion,
      colors: activeColors,
      toggle: toggleTheme,
      setAccent: handleAccentChange,
      setIcon,
    }),
    [
      mode,
      accent,
      icon,
      density,
      cornerStyle,
      textScale,
      highContrast,
      reducedMotion,
      activeColors,
      toggleTheme,
      handleAccentChange,
    ],
  );

  return (
    <ThemeProvider value={themeValue}>
      <StatusBar style="light" />
      <OverAppNotif notification={overNotif} onDismiss={dismissOverNotif} />
      <SafeAreaView style={[styles.safe, { backgroundColor: activeColors.heroGradient[0] }]} edges={['top']}>
        <LinearGradient
          colors={[
            activeColors.heroGradient[0],
            activeColors.heroGradient[1],
            activeColors.heroGradient[2],
          ]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroStage}
          onLayout={(e) => setHeroHeight(e.nativeEvent.layout.height)}
        >
          <View style={styles.header}>
            <View style={styles.brandRow}>
              <SafeAvatar
                uri={avatarUri}
                crop={avatarCrop}
                size={34}
                borderRadius={10}
                backgroundColor={avatarUri ? activeColors.orange : 'rgba(255, 255, 255, 0.22)'}
                fallbackText={ICON_GLYPHS[icon].glyph}
                fallbackColor="#ffffff"
                fallbackFontSize={16}
              />
              <View style={styles.brandCopy}>
                <Text style={styles.brand} numberOfLines={1}>LocalDrop</Text>
                <Text style={styles.brandTag} numberOfLines={1}>{deviceName || 'Direct sharing'}</Text>
              </View>
            </View>

            <View style={styles.headerActions}>
              {drop.phase === 'room' ? (
                <View style={[styles.pill, isNarrow && styles.pillNarrow]}>
                  <StatusDot tone={tone} />
                  <Text style={styles.pillText} numberOfLines={1}>
                    {isNarrow ? (connected ? 'Live' : 'Wait') : connected ? 'Connected' : 'Waiting'}
                  </Text>
                </View>
              ) : null}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Switch to ${mode === 'dark' ? 'light' : 'dark'} theme`}
                onPress={toggleTheme}
                style={styles.iconBtn}
              >
                {mode === 'dark' ? <SunIcon color="#ffffff" size={18} /> : <MoonIcon color="#ffffff" size={18} />}
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open settings"
                onPress={() => setSettingsOpen(true)}
                style={styles.iconBtn}
              >
                <GearIcon color="#ffffff" size={18} />
              </Pressable>
            </View>
          </View>

          <View style={styles.heroSummary}>
            <View style={styles.heroPill}>
              <StatusDot tone={radar.visible ? (radar.status === 'online' ? 'live' : 'wait') : 'bad'} />
              <Text style={styles.heroPillText}>
                {drop.phase === 'room'
                  ? `Room ${drop.code.toUpperCase()} · ${
                      connected
                        ? drop.peerCount > 1
                          ? `Group (${drop.peerCount})`
                          : 'Connected'
                        : 'Waiting'
                    }`
                  : radar.visible
                    ? `${radar.peers.length} nearby · Direct P2P`
                    : 'Radar paused · Direct P2P'}
              </Text>
            </View>
              <Text style={styles.heroFigure}>
                {drop.phase === 'room' ? (
                  <>
                    {drop.transfers.length}
                    <Text style={styles.heroFigureDim}>
                      {drop.transfers.length === 1 ? ' transfer' : ' transfers'}
                    </Text>
                  </>
                ) : (
                  <>
                    Send files<Text style={styles.heroFigureDim}> directly</Text>
                  </>
                )}
              </Text>
          </View>

          <View style={styles.deckStack}>
            <View style={styles.deckLayerBack} />
            <View style={styles.deckLayerFront} />
          </View>
        </LinearGradient>

        <Animated.View style={[styles.sheetBody, { backgroundColor: activeColors.bg, opacity: fadeAnim }]}>
          {sharedItems.length > 0 && drop.status !== 'connected' ? (
            <View
              style={[
                styles.updateBanner,
                { borderColor: activeColors.orange, backgroundColor: activeColors.panel },
              ]}
            >
              <Text style={[styles.updateBannerText, { color: activeColors.text }]}>
                {sharedItems.length} shared file{sharedItems.length === 1 ? '' : 's'} ready to send
              </Text>
              <View style={styles.sharedActions}>
                {drop.phase === 'home' ? (
                  <Pressable onPress={drop.startHosting} hitSlop={8}>
                    <Text style={[styles.updateBannerCta, { color: activeColors.orange }]}>
                      Create drop
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable onPress={() => resetShareIntent()} hitSlop={8}>
                  <Text style={[styles.updateBannerCta, { color: activeColors.muted }]}>Clear</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {updates.state === 'ready' ||
          updates.state === 'downloading' ||
          (updates.message && updates.state !== 'idle') ? (
            <View
              style={[
                styles.updateBanner,
                { borderColor: activeColors.orange, backgroundColor: activeColors.panel },
              ]}
            >
              <Text style={[styles.updateBannerText, { color: activeColors.text }]}>
                {updates.state === 'ready'
                  ? 'Update downloaded and ready'
                  : updates.state === 'downloading'
                    ? 'Downloading app update…'
                    : updates.message}
              </Text>
              {updates.state === 'ready' ? (
                <Pressable onPress={updates.applyUpdate} hitSlop={8}>
                  <Text style={[styles.updateBannerCta, { color: activeColors.orange }]}>Restart</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <View
            style={styles.body}
            onLayout={(e) => setBodyOffsetInSheet(e.nativeEvent.layout.y)}
          >
            {drop.phase === 'home' ? (
              <HomeScreen
                error={drop.error}
                radarVisible={radar.visible}
                radarStatus={radar.status}
                radarPeers={radar.peers}
                avatarUri={avatarUri}
                avatarCrop={avatarCrop}
                widgetEnabled={widgetEnabled}
                onToggleRadar={() => radar.setVisible((v) => !v)}
                onRefreshRadar={radar.refresh}
                onRequestDrop={handleRequestDrop}
                onHost={drop.startHosting}
                onScan={() => setScanning(true)}
                onJoinCode={() => setJoining(true)}
              />
            ) : (
              <RoomScreen
                code={drop.code}
                role={drop.role}
                status={drop.status}
                peerName={drop.peerName}
                peerCount={drop.peerCount}
                members={drop.members}
                deviceName={deviceName}
                avatarUri={avatarUri}
                avatarCrop={avatarCrop}
                widgetEnabled={widgetEnabled}
                keyboardOffset={heroHeight + bodyOffsetInSheet}
                transfers={drop.transfers}
                messages={drop.messages}
                reactions={drop.reactions}
                typingPeers={drop.typingPeers}
                connected={connected}
                error={drop.error}
                notice={drop.notice}
                onDismissNotice={drop.dismissNotice}
                onChooseFiles={drop.chooseAndSend}
                onSendChat={drop.sendChat}
                onReact={drop.sendReaction}
                onTyping={drop.sendTyping}
                onRequestFiles={drop.requestFiles}
                onCancelTransfer={drop.cancelTransfer}
                onSaveTransfer={drop.saveReceived}
                onShareTransfer={drop.shareReceived}
                onShareCode={drop.shareCode}
                onReconnect={drop.reconnect}
                onLeave={handleLeave}
              />
            )}
          </View>
        </Animated.View>

        <ScannerModal visible={scanning} onClose={() => setScanning(false)} onScanned={handleScan} />

        <JoinCodeModal
          visible={joining}
          error={drop.error}
          onClose={() => setJoining(false)}
          onJoin={(code) => {
            setJoining(false);
            drop.join(code);
          }}
        />

        <OfferModal
          offer={drop.incomingOffer}
          members={drop.members}
          pendingCount={drop.pendingOfferCount}
          onAccept={drop.acceptOffer}
          onDecline={drop.declineOffer}
        />

        <Modal
          visible={
            radar.incomingRequest !== null &&
            !(drop.phase === 'room' && drop.code === radar.incomingRequest.code)
          }
          transparent
          animationType="fade"
          onRequestClose={radar.dismissRequest}
        >
          <View style={[styles.reqBackdrop, { backgroundColor: activeColors.overlay }]}>
            <View
              style={[
                styles.reqSheet,
                { borderColor: activeColors.borderStrong, backgroundColor: activeColors.sheetBg },
              ]}
            >
              <View style={styles.reqHeadRow}>
                {radar.incomingRequest?.fromAvatar ? (
                  <SafeAvatar
                    uri={radar.incomingRequest.fromAvatar}
                    crop={radar.incomingRequest.fromAvatarCrop}
                    size={44}
                    borderRadius={22}
                    backgroundColor={activeColors.orange}
                    fallbackText={(radar.incomingRequest.fromName || 'P').slice(0, 1).toUpperCase()}
                    fallbackColor={activeColors.onAccent}
                    fallbackFontSize={16}
                  />
                ) : null}
                <View style={styles.reqHeadCopy}>
                  <Eyebrow>Drop request</Eyebrow>
                  <Text style={[styles.reqTitle, { color: activeColors.text }]}>
                    {radar.incomingRequest?.fromName} wants to connect
                  </Text>
                </View>
              </View>
              <Text style={[styles.reqNote, { color: activeColors.muted }]}>
                Accept to join room {radar.incomingRequest ? formatRoomCode(radar.incomingRequest.code) : ''} and
                share files directly.
              </Text>
              <View style={styles.reqActions}>
                <Button label="Accept & join" variant="primary" onPress={handleAcceptRequest} style={styles.reqBtn} />
                <Button label="Dismiss" variant="ghost" onPress={radar.dismissRequest} style={styles.reqBtn} />
              </View>
            </View>
          </View>
        </Modal>

        <Modal
          visible={drop.pendingGroupCount > 0}
          transparent
          animationType="fade"
          onRequestClose={() => drop.respondGroupRequest(false)}
        >
          <View style={[styles.reqBackdrop, { backgroundColor: activeColors.overlay }]}>
            <View
              style={[
                styles.reqSheet,
                { borderColor: activeColors.borderStrong, backgroundColor: activeColors.sheetBg },
              ]}
            >
              <Eyebrow>Group link</Eyebrow>
              <Text style={[styles.reqTitle, { color: activeColors.text }]}>
                {drop.pendingGroupCount === 1
                  ? 'Another device wants to join'
                  : `${drop.pendingGroupCount} more devices want to join`}
              </Text>
              <Text style={[styles.reqNote, { color: activeColors.muted }]}>
                Allowing group link lets multiple devices connect to this room for shared file drops
                and temporary chat.
              </Text>
              <View style={styles.reqActions}>
                <Button
                  label="Allow group link"
                  variant="primary"
                  onPress={() => drop.respondGroupRequest(true)}
                  style={styles.reqBtn}
                />
                <Button
                  label="Keep 1-on-1"
                  variant="ghost"
                  onPress={() => drop.respondGroupRequest(false)}
                  style={styles.reqBtn}
                />
              </View>
            </View>
          </View>
        </Modal>

        <SettingsModal
          visible={settingsOpen}
          deviceName={deviceName}
          onDeviceNameChange={setDeviceName}
          onRandomizeName={handleRandomizeName}
          avatarUri={avatarUri}
          avatarCrop={avatarCrop}
          avatarWarning={avatarWarning}
          avatarUploading={avatarUploading}
          presetAvatarId={presetAvatarId}
          onSelectPresetAvatar={handleSelectPresetAvatar}
          onPickAvatar={handlePickAvatar}
          onRemoveAvatar={handleRemoveAvatar}
          radarVisible={radar.visible}
          onRadarVisibleChange={radar.setVisible}
          autoAccept={autoAccept}
          onAutoAcceptChange={setAutoAccept}
          autoUpdate={autoUpdate}
          onAutoUpdateChange={setAutoUpdate}
          modePref={modePref}
          onModePrefChange={setModePref}
          density={density}
          onDensityChange={setDensity}
          cornerStyle={cornerStyle}
          onCornerStyleChange={setCornerStyle}
          textScale={textScale}
          onTextScaleChange={setTextScale}
          highContrast={highContrast}
          onHighContrastChange={setHighContrast}
          hapticsEnabled={hapticsEnabled}
          onHapticsEnabledChange={setHapticsEnabled}
          reducedMotion={reducedMotion}
          onReducedMotionChange={setReducedMotion}
          widgetEnabled={widgetEnabled}
          onWidgetEnabledChange={setWidgetEnabled}
          customServer={customServer}
          onCustomServerChange={setCustomServer}
          onClearCache={handleClearCache}
          cacheStatus={cacheStatus}
          updateState={updates.state}
          updateMessage={updates.message}
          lastChecked={updates.lastChecked}
          channel={updates.channel}
          runtimeVersion={updates.runtimeVersion}
          onCheckUpdate={updates.checkNow}
          onApplyUpdate={updates.applyUpdate}
          onClose={() => setSettingsOpen(false)}
        />

        <AvatarCropModal
          visible={pendingCropImage !== null}
          imageUri={pendingCropImage?.uri ?? null}
          imageWidth={pendingCropImage?.width}
          imageHeight={pendingCropImage?.height}
          initialCrop={avatarCrop}
          onCancel={() => setPendingCropImage(null)}
          onSave={(crop) => {
            setAvatarCrop(crop);
            setPendingCropImage(null);
          }}
        />

        <QuickDropWidget
          visible={widgetEnabled}
          phase={drop.phase}
          code={drop.code}
          connected={connected}
          radarVisible={radar.visible}
          radarPeerCount={radar.peers.length}
          onCreateDrop={drop.startHosting}
          onScanQr={() => setScanning(true)}
          onChooseFiles={() => drop.chooseAndSend()}
        />
      </SafeAreaView>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  heroStage: {
    paddingTop: space.xs,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: space.lg,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    borderTopColor: 'rgba(255, 255, 255, 0.42)',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    flex: 1,
    minWidth: 0,
  },
  brandCopy: {
    flex: 1,
    minWidth: 0,
  },
  brand: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  brandTag: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 11,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  pillNarrow: {
    paddingHorizontal: space.sm,
  },
  pillText: {
    color: '#ffffff',
    fontSize: 11.5,
    fontWeight: '600',
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.26)',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnText: {
    color: '#ffffff',
    fontSize: 15,
  },
  heroSummary: {
    alignItems: 'center',
    paddingTop: space.sm + 2,
    paddingBottom: space.xs + 2,
    gap: 4,
  },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  heroPillText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
  heroFigure: {
    color: '#ffffff',
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  heroFigureDim: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontWeight: '600',
  },
  deckStack: {
    height: 16,
    marginTop: 4,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  deckLayerBack: {
    position: 'absolute',
    top: 0,
    left: 28,
    right: 28,
    bottom: 0,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  deckLayerFront: {
    position: 'absolute',
    top: 6,
    left: 14,
    right: 14,
    bottom: 0,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(255, 255, 255, 0.30)',
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  sheetBody: {
    flex: 1,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingTop: space.md + 2,
  },
  updateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: space.lg,
    marginBottom: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  updateBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  sharedActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  updateBannerCta: {
    fontSize: 13,
    fontWeight: '700',
  },
  body: {
    flex: 1,
    paddingHorizontal: space.lg,
  },
  reqBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: space.xl,
  },
  reqSheet: {
    padding: space.xl,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    gap: space.sm,
  },
  reqHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  reqHeadCopy: {
    flex: 1,
  },
  reqAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  reqTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  reqNote: {
    fontSize: 13.5,
    lineHeight: 20,
    marginBottom: space.sm,
  },
  reqActions: {
    flexDirection: 'row',
    gap: space.md,
  },
  reqBtn: {
    flex: 1,
  },
});
