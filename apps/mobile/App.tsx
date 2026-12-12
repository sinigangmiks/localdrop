import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DropRoot } from './src/DropRoot';

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <DropRoot />
    </SafeAreaProvider>
  );
}
