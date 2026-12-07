import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { AuthProvider } from '@/lib/auth';
import { colors } from '@/lib/theme';

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerShadowVisible: false,
          headerTintColor: colors.primary,
          headerTitleStyle: { color: colors.text },
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="board" options={{ title: 'My applications' }} />
        <Stack.Screen name="add" options={{ title: 'Add posting', presentation: 'modal' }} />
        <Stack.Screen name="application/[id]" options={{ title: 'Application' }} />
        <Stack.Screen name="chat" options={{ title: 'Assistant' }} />
        <Stack.Screen name="interview/[id]" options={{ title: 'Interview prep' }} />
        <Stack.Screen name="cv" options={{ title: 'My CV' }} />
        <Stack.Screen name="cv-match/[id]" options={{ title: 'CV' }} />
      </Stack>
    </AuthProvider>
  );
}
