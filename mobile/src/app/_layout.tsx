import * as Notifications from 'expo-notifications';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';

import { AuthProvider, useAuth } from '@/lib/auth';
import { colors } from '@/lib/theme';

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <OpenFromNotification />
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
        <Stack.Screen name="board" options={{ title: 'InternPath' }} />
        <Stack.Screen name="add" options={{ title: 'Add posting', presentation: 'modal' }} />
        <Stack.Screen name="application/[id]" options={{ title: 'Application' }} />
        <Stack.Screen name="chat" options={{ title: 'Assistant' }} />
        <Stack.Screen name="interview/[id]" options={{ title: 'Interview prep' }} />
        <Stack.Screen name="cv" options={{ title: 'My CV' }} />
        <Stack.Screen name="profile" options={{ title: 'Profile' }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="cv-match/[id]" options={{ title: 'CV' }} />
      </Stack>
    </AuthProvider>
  );
}

/** Tapping a reminder opens that application. */
function OpenFromNotification() {
  const router = useRouter();
  const { user } = useAuth();
  const handled = useRef<string | null>(null);
  const response = Notifications.useLastNotificationResponse(); // undefined on web

  useEffect(() => {
    // wait until signed in (cold start from a notification)
    if (!response || !user) return;
    const key = `${response.notification.request.identifier}@${response.notification.date}`;
    if (handled.current === key) return; // the same tap must not navigate again later
    handled.current = key;
    const id = response.notification.request.content.data?.applicationId;
    if (typeof id === 'number') router.push(`/application/${id}`);
  }, [response, router, user]);

  return null;
}
