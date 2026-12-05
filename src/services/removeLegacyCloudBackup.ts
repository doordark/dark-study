import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const SETTINGS_KEY = 'dark-study-webdav-settings';
const PASSWORD_KEY = 'dark-study.webdav-password';
const RETIREMENT_KEY = 'dark-study-cloud-backup-retired';

export async function removeLegacyCloudBackup(): Promise<void> {
  if (await AsyncStorage.getItem(RETIREMENT_KEY) === '1') return;
  await AsyncStorage.removeItem(SETTINGS_KEY);
  if (Platform.OS !== 'web') {
    const { deleteItemAsync, isAvailableAsync } = await import('expo-secure-store');
    if (await isAvailableAsync()) await deleteItemAsync(PASSWORD_KEY);
  }
  await AsyncStorage.setItem(RETIREMENT_KEY, '1');
}
