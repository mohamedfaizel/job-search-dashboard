/* global jest */
/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require() */
// The app reads the API address from Expo's config; tests use a fixed one.
process.env.EXPO_PUBLIC_API_URL = 'http://api.test/graphql';

// Files live in memory in tests (src/test/fakeFileSystem.ts); a test can still mock it itself.
jest.mock('expo-file-system', () => require('./src/test/fakeFileSystem'));

// The PDF viewer is native: in tests it is a plain view that says it loaded 2 pages.
jest.mock('react-native-pdf', () => {
  const { useEffect } = require('react');
  const { View } = require('react-native');
  function Pdf(props) {
    useEffect(() => {
      props.onLoadComplete?.(2, props.source.uri, { width: 595, height: 842 });
    }, [props.source.uri]);
    return require('react').createElement(View, {
      testID: 'pdf',
      accessibilityLabel: props.source.uri,
    });
  }
  return { __esModule: true, default: Pdf };
});
