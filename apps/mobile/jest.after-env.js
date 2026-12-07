import { configure } from '@testing-library/react-native';

// findBy… and waitFor give up after 1 s by default. On a busy CI runner collecting coverage a
// screen can take a little longer to show its first answer (AlertList did, by a few ms), so
// wait up to 5 s. A passing test is no slower: it stops as soon as the text is there.
configure({ asyncUtilTimeout: 5000 });
