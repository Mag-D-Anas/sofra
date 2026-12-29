import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['public/lib/**', '.wrangler/**'] },
  js.configs.recommended,
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^(_|Sofra|glyphs)', caughtErrors: 'none' },
      ],
      'no-control-regex': 'off',
      'no-misleading-character-class': 'off',
    },
  },
  {
    files: ['public/{app,reader,digits,import,icons}.js'],
    languageOptions: {
      sourceType: 'script',
      globals: {
        Sofra: 'readonly',
        SofraImport: 'readonly',
        SofraReader: 'readonly',
        SofraColumns: 'readonly',
        Tesseract: 'readonly',
        glyphs: 'writable',
        qrcode: 'readonly',
        module: 'readonly',
      },
    },
    rules: { 'no-redeclare': 'off' },
  },
];
