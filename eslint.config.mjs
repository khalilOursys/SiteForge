// Shared ESLint flat config for every workspace.
// typescript-eslint supports TypeScript < 6.1, so it uses the root TypeScript 6.0;
// the frontend keeps TypeScript 7 for its own type-check (`npm run lint -w frontend`).
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      // Frozen offline demo (decision `vanilla-version`): not linted.
      'frontend/vanilla/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['frontend/**/*.{ts,tsx}'],
    languageOptions: {
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Legacy prototype code (App.tsx initialises the active site in an effect).
      // Kept as a warning until that state logic is reworked.
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
  {
    files: ['backend/**/*.ts', 'shared/**/*.ts', '*.{js,mjs,cjs}', '**/vite.config.ts'],
    languageOptions: {
      globals: globals.node,
    },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },
  prettier,
);
