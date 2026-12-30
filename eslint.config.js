import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', 'build-tests/**', 'node_modules/**', 'coverage/**', 'examples/**'] },
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': 'off',
      'prefer-const': 'error',
      eqeqeq: ['error', 'always']
    }
  }
);
