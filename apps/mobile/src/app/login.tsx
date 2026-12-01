import { Stack, useLocalSearchParams } from 'expo-router';
import { LoginForm } from '../components/LoginForm';

export default function LoginScreen() {
  // Account sends you here after deleting your account.
  const { deleted } = useLocalSearchParams<{ deleted?: string }>();
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <LoginForm deleted={deleted === '1'} />
    </>
  );
}
