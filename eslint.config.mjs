import tseslint from 'typescript-eslint';

export default [
  {ignores:['**/dist/**','**/node_modules/**','test-results/**','artifacts/**']},
  {
    files:['**/*.ts','**/*.tsx'],
    languageOptions:{parser:tseslint.parser,parserOptions:{ecmaVersion:2024,sourceType:'module'}},
    plugins:{'@typescript-eslint':tseslint.plugin},
    rules:{'@typescript-eslint/no-unused-vars':['error',{args:'all',argsIgnorePattern:'^_'}],'no-unreachable':'error','no-duplicate-imports':'off'}
  },
  {
    files:['**/*.mjs','**/*.cjs'],
    languageOptions:{ecmaVersion:2024},
    rules:{'no-unused-vars':['error',{args:'all',argsIgnorePattern:'^_'}],'no-unreachable':'error'}
  }
];
