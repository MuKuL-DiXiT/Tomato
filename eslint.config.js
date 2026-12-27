import js from '@eslint/js';
import a11y from 'eslint-plugin-jsx-a11y';
import hooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

const MODULES = [
  'auth',
  'orders',
  'riders',
  'location',
  'dispatch',
  'tracking',
  'payments',
  'support',
];

// A module may import its own files, src/platform, and the index.ts of another module.
// This is what stops one module reading another module's tables or repository.
const boundaries = MODULES.map((name) => ({
  files: [`src/modules/${name}/**/*.ts`],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            regex: `^\\.\\./(?!${name}/)(${MODULES.join('|')})/(?!index\\.js$)`,
            message:
              'Import another module only through its index.js, never its tables or repository.',
          },
          {
            regex: '^\\.\\./\\.\\./(container|app|main|worker|eval)',
            message: 'Modules must not depend on the composition root.',
          },
        ],
      },
    ],
  },
}));

export default tseslint.config(
  { ignores: ['dist', 'dist-web', 'node_modules', 'coverage', 'playwright.config.ts'] },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [...tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.json', './web/tsconfig.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      'no-console': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    files: ['src/**/*.ts', 'tests/**/*.ts'],
    rules: {
      // Fastify handlers and interface implementations are async by contract.
      '@typescript-eslint/require-await': 'off',
    },
  },
  {
    // Everything outside the modules also goes through index.js.
    files: ['src/*.ts', 'src/eval/**/*.ts', 'src/platform/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: `modules/(${MODULES.join('|')})/(?!index\\.js$)`,
              message: 'Import a module through its index.js.',
            },
          ],
        },
      ],
    },
  },
  ...boundaries,
  { files: ['simulator/**/*.ts', 'src/db/*-cli.ts'], rules: { 'no-console': 'off' } },
  {
    files: ['web/src/**/*.tsx'],
    extends: [a11y.flatConfigs.recommended],
    plugins: { 'react-hooks': hooks },
    rules: { ...hooks.configs.recommended.rules },
  },
);
