import globals from 'globals';
// Alleen "no-undef" en "no-unused-vars" - bedoeld om onvolledige imports na het opsplitsen te vangen
// (een build slaagt ook als een identifier ontbreekt; pas runtime faalt het).
export default [
  {ignores:['dist/**','node_modules/**','public/**']},
  {files:['**/*.js','**/*.mjs'],languageOptions:{ecmaVersion:2023,sourceType:'module',globals:{...globals.browser,...globals.node,rc:'readonly'}},
   rules:{'no-undef':'error','no-redeclare':'error','no-import-assign':'error'}}
];
