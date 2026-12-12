/// <reference types="expo/types" />

declare namespace NodeJS {
  interface ProcessEnv {
    EXPO_PUBLIC_PEER_HOST?: string;
    EXPO_PUBLIC_PEER_PORT?: string;
    EXPO_PUBLIC_PEER_PATH?: string;
    EXPO_PUBLIC_PEER_KEY?: string;
    EXPO_PUBLIC_PEER_SECURE?: string;
    EXPO_PUBLIC_ICE_SERVERS?: string;
  }
}
