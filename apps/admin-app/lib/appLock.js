/** Lock the app after this much time without a touch. */
export const INACTIVITY_TIMEOUT_MS = 2 * 60 * 1000;

function getLocalAuthentication() {
  try {
    // eslint-disable-next-line global-require
    return require('expo-local-authentication');
  } catch {
    return null;
  }
}

/** True when the device has biometric hardware and an enrolled fingerprint/face. */
export async function isBiometricLockAvailable() {
  const LocalAuthentication = getLocalAuthentication();
  if (!LocalAuthentication) return false;
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    if (!hasHardware) return false;
    return await LocalAuthentication.isEnrolledAsync();
  } catch {
    return false;
  }
}

/** Ask the device to authenticate the owner with fingerprint / face. */
export async function authenticateWithBiometrics() {
  const LocalAuthentication = getLocalAuthentication();
  if (!LocalAuthentication) return false;
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'افتح لوحة إدارة ViP Yemen',
      cancelLabel: 'إلغاء',
      disableDeviceFallback: false,
      requireConfirmation: false,
    });
    return result?.success === true;
  } catch {
    return false;
  }
}
