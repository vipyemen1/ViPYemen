import "../polyfills";
import { useEffect } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import * as SystemUI from "expo-system-ui";
import { ConvexProvider } from "convex/react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import {
  Cairo_400Regular,
  Cairo_600SemiBold,
  Cairo_700Bold,
  Cairo_800ExtraBold,
  useFonts,
} from "@expo-google-fonts/cairo";
import { convex } from "@/lib/convex";
import { colors } from "@/theme";

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Cairo_400Regular,
    Cairo_600SemiBold,
    Cairo_700Bold,
    Cairo_800ExtraBold,
  });

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.bg);
  }, []);

  useEffect(() => {
    if (loaded || error) void SplashScreen.hideAsync();
  }, [loaded, error]);

  if (!loaded && !error) return null;

  return (
    <SafeAreaProvider>
      <ConvexProvider client={convex}>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bg },
            animation: "slide_from_left",
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="listing/[category]/[id]" />
          <Stack.Screen name="submit/[category]" />
          <Stack.Screen name="offers" />
          <Stack.Screen name="offer/[id]" />
          <Stack.Screen name="channels" />
          <Stack.Screen name="search" />
          <Stack.Screen name="payment" />
          <Stack.Screen name="messages" />
          <Stack.Screen name="data-deletion" />
          <Stack.Screen name="emergency" />
          <Stack.Screen name="about" />
          <Stack.Screen name="privacy" />
          <Stack.Screen name="terms" />
        </Stack>
      </ConvexProvider>
    </SafeAreaProvider>
  );
}
