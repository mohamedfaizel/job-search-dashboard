import { Stack } from 'expo-router';
import { MessageWindow } from '../components/MessageWindow';

/** "Message Mohamed Faizel", opened from the ? in the black bar or a reply in the bell. */
export default function MessagesScreen() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <MessageWindow />
    </>
  );
}
