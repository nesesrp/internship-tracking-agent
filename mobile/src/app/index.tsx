// First page. It sends the user to the board or to the login screen.
import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { useAuth } from '@/lib/auth';

// The first function that runs when the app opens.
export default function Index() {
  const { user, loading } = useAuth();
  // Still checking the login: show a spinner.
  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }
  // Logged in → board, not logged in → login.
  return <Redirect href={user ? '/board' : '/login'} />;
}
