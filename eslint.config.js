// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import importX from 'eslint-plugin-import-x';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Emoji and text symbols that were used as icons. Plain arrows in sentences are fine. */
const ICON_SYMBOLS = '/[✓✔✕✗×↗↺↻▸▾▴▼▲▶⋯✎⚙ⓘ⧉⬇✉★☆⚠]|\\p{Extended_Pictographic}/u';
const ICON_MESSAGE =
  'Use a Lucide icon through <Icon> (or TipButton icon=…) instead of an emoji or text symbol.';
const ICON_RULES = [
  { selector: `JSXText[value=${ICON_SYMBOLS}]`, message: ICON_MESSAGE },
  { selector: `Literal[value=${ICON_SYMBOLS}]`, message: ICON_MESSAGE },
  { selector: `TemplateElement[value.raw=${ICON_SYMBOLS}]`, message: ICON_MESSAGE },
];

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      '**/.turbo/**',
      '**/storybook-static/**',
      '**/.next/**',
      '**/next-env.d.ts',
      'apps/api/src/generated/**',
      'apps/mobile/.expo/**',
      // The Claude Code Stop hook is a small script outside the TypeScript project.
      '.claude/hooks/**',
    ],
  },

  // Rules for every TypeScript/JavaScript file.
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  importX.flatConfigs.recommended,
  importX.flatConfigs.typescript,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    settings: {
      'import-x/resolver-next': [
        createTypeScriptImportResolver({
          project: 'apps/*/tsconfig.json',
          noWarnOnMultipleProjects: true,
        }),
      ],
    },
    rules: {
      'import-x/order': [
        'error',
        {
          groups: ['builtin', 'external', 'internal', 'parent', 'sibling', 'index'],
          alphabetize: { order: 'asc', caseInsensitive: true },
        },
      ],
      'import-x/no-cycle': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },

  // React apps: hooks rules and accessibility checks.
  {
    files: [
      'apps/web/src/**/*.{ts,tsx}',
      'apps/storybook/{stories,.storybook}/**/*.{ts,tsx}',
      'apps/mobile/src/**/*.{ts,tsx}',
    ],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: { globals: globals.browser },
    rules: {
      ...reactHooks.configs.recommended.rules,
    },
  },
  {
    files: ['apps/web/src/**/*.tsx', 'apps/storybook/stories/**/*.tsx'],
    ...jsxA11y.flatConfigs.strict,
  },

  // The service worker is plain JavaScript the browser loads as is: no TypeScript project.
  {
    files: ['apps/web/public/**/*.js'],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: {
      ...tseslint.configs.disableTypeChecked.languageOptions,
      globals: globals.serviceworker,
    },
  },

  // NestJS API: Node globals, and allow the decorated empty classes Nest uses for modules.
  {
    files: ['apps/api/**/*.{ts,mjs}'],
    languageOptions: { globals: globals.node },
    rules: {
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
      // GraphQL code-first models are data-only classes (the schema reads their decorators);
      // resolvers return plain objects of that shape, as Nest intends, so this rule doesn't fit.
      '@typescript-eslint/no-unsafe-class-instance-assignment': 'off',
    },
  },

  // Tests trade some strictness for readability (expect.any(), known-present results).
  {
    files: [
      '**/*.{spec,e2e-spec,test}.{ts,tsx}',
      'apps/api/test/**/*.ts',
      'apps/*/src/test/**/*.{ts,tsx}',
      'apps/web/src/features/*/test/**/*.{ts,tsx}',
    ],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unnecessary-type-parameters': 'off',
    },
  },

  // The phone app's Jest files are CommonJS, as Jest loads them.
  {
    files: ['apps/mobile/*.js'],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: {
      ...tseslint.configs.disableTypeChecked.languageOptions,
      sourceType: 'commonjs',
      globals: globals.node,
    },
  },

  // Config files and scripts are not part of any app's tsconfig, so skip type-aware rules there.
  {
    files: ['**/*.config.{js,ts,mts,mjs}', 'apps/api/scripts/**/*.mjs'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    files: ['**/*.config.{js,ts,mts,mjs}'],
    rules: {
      'import-x/no-named-as-default': 'off',
      'import-x/no-named-as-default-member': 'off',
    },
  },

  // Icons come from Lucide through the shared <Icon> component, never from emoji or text
  // symbols, so they all look the same on every computer and phone.
  // Tooltips go through one component on each side (<Tip>, <TipButton>, <GuideTip>), so they all
  // look and work the same: no plain `title=` on the web (the browser's slow grey box), and no
  // phone hint that only a screen reader hears (a long press shows nothing).
  {
    files: ['apps/storybook/stories/Icons.stories.tsx'],
    rules: { 'no-restricted-syntax': ['error', ...ICON_RULES] },
  },
  {
    files: ['apps/web/src/**/*.tsx'],
    ignores: ['apps/web/src/**/*.test.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...ICON_RULES,
        {
          selector:
            "JSXOpeningElement[name.name=/^([a-z]+|Link)$/]:not([name.name='iframe']) > JSXAttribute[name.name='title']",
          message:
            'Use <Tip text="…"> from components/Tip for help text, or data-tip for the full text of a cut-off cell.',
        },
      ],
    },
  },
  {
    files: ['apps/mobile/src/**/*.tsx'],
    ignores: [
      'apps/mobile/src/**/*.test.tsx',
      'apps/mobile/src/components/ui/Tip.tsx',
      'apps/mobile/src/components/ui/TipButton.tsx',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...ICON_RULES,
        {
          selector:
            "JSXOpeningElement:not([name.name=/^(TextInput|Switch)$/]) > JSXAttribute[name.name='accessibilityHint']",
          message:
            'Wrap it in <Tip text="…"> from components/ui/Tip, so a long press shows the hint too.',
        },
      ],
    },
  },

  // Keep this last: turns off style rules that would fight with Prettier.
  prettier,
);
