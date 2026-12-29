import globals from 'globals'
import { defineConfig, globalIgnores } from 'eslint/config'
import pluginJs from '@eslint/js'
import tseslint from 'typescript-eslint'
import eslintConfigPrettier from 'eslint-config-prettier'

export default defineConfig(
  globalIgnores([
    '**/dist/**',
    '**/coverage/**',
    '**/*.d.{ts,mts,cts}',
    'packages/web-ui/**',
    '.omo/**',
    '.sisyphus/**',
    '.rollup.cache/**',
  ]),
  { languageOptions: { globals: globals.node, parserOptions: { tsconfigRootDir: import.meta.dirname } } },
  {
    files: ['docs/creator/**/*.{js,mjs}', 'scripts/**/*.mjs'],
    languageOptions: { globals: globals.browser },
  },
  pluginJs.configs.recommended,
  ...tseslint.configs.recommended,
  eslintConfigPrettier,
  {
    rules: {
      '@typescript-eslint/no-namespace': ['error', { allowDeclarations: true }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    files: ['**/*.{ts,mts,cts,tsx}'],
    languageOptions: {
      parserOptions: {
        projectService: { EXPERIMENTAL_backend: 'tsgo' },
      },
    },
    rules: {
      '@typescript-eslint/no-base-to-string': ['error', { checkUnknown: true }],
    },
  },
  // The engine retains its existing rule exceptions; host, sandbox and tests use the shared rules.
  {
    files: ['packages/battle/src/engine/**/*.ts'],
    ignores: [
      'packages/battle/src/engine/api.ts',
      'packages/battle/src/engine/reactiveValue.ts',
      'packages/battle/src/engine/rng.ts',
      'packages/battle/src/engine/snapshot.ts',
      'packages/battle/src/engine/snapshotBindings.ts',
    ],
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-base-to-string': 'off',
      '@typescript-eslint/no-empty-object-type': 'off',
      'no-case-declarations': 'off',
      'prefer-const': 'off',
      'preserve-caught-error': 'off',
      'no-useless-escape': 'off',
      'no-useless-assignment': 'off',
    },
  },
)
