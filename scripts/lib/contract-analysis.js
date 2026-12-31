'use strict';

/**
 * contract-analysis.js — 跨檔案合約的 AST 盤點：後端 RPC 呼叫、DOM id 查詢、
 * 識別字引用與函式長度。供 test/code-contracts.test.js 與 test/setup.js 使用。
 */

const fs = require('fs');
const path = require('path');
const { parseScript, analyzeModule } = require('./module-analysis.js');

const ROOT = path.resolve(__dirname, '..', '..');
const RPC_MODIFIERS = ['withSuccessHandler', 'withFailureHandler', 'withUserObject'];

function walk(node, visit) {
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key.endsWith('Comments')) continue;
    const child = node[key];
    if (Array.isArray(child)) child.forEach((c) => walk(c, visit));
    else if (child && typeof child === 'object') walk(child, visit);
  }
}

/** 移除 HTML 外殼但保留行數，讓回報的行號與檔案一致。 */
function readScriptModule(name) {
  return fs.readFileSync(path.join(ROOT, name + '.html'), 'utf8')
    .replace(/<!--.*?-->/g, '')
    .replace(/<\/?script>/gi, '');
}

function listScriptModules() {
  return fs.readdirSync(ROOT)
    .filter((f) => /^script-.*\.html$/.test(f))
    .map((f) => f.replace(/\.html$/, ''))
    .sort();
}

function propertyName(node) {
  if (!node || node.type !== 'MemberExpression') return null;
  if (!node.computed && node.property.type === 'Identifier') return node.property.name;
  if (node.computed && node.property.type === 'StringLiteral') return node.property.value;
  return null;
}

/** 呼叫鏈是否源自 google.script.run（中間可夾 withXxxHandler(...)）。 */
function isRpcRoot(node) {
  while (node) {
    if (node.type === 'CallExpression') {
      node = node.callee;
    } else if (node.type === 'MemberExpression') {
      if (propertyName(node) === 'run' && propertyName(node.object) === 'script') return true;
      node = node.object;
    } else {
      return false;
    }
  }
  return false;
}

/** @returns {Array<{name: string, line: number}>} 透過 google.script.run 呼叫的後端函式 */
function collectRpcCalls(source) {
  const calls = [];
  walk(parseScript(source), (node) => {
    if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') return;
    const name = propertyName(node.callee);
    if (!name || RPC_MODIFIERS.includes(name) || !isRpcRoot(node.callee.object)) return;
    calls.push({ name, line: node.loc.start.line });
  });
  return calls;
}

/** @returns {Array<{id: string, line: number}>} getElementById('字面值') 查詢的 id */
function collectDomIdLookups(source) {
  const lookups = [];
  walk(parseScript(source), (node) => {
    if (node.type !== 'CallExpression' || propertyName(node.callee) !== 'getElementById') return;
    const arg = node.arguments[0];
    if (arg && arg.type === 'StringLiteral') lookups.push({ id: arg.value, line: node.loc.start.line });
  });
  return lookups;
}

/** 收集所有被「引用」的名稱：識別字、屬性存取與字串字面值；不含定義本身。 */
function collectReferences(source) {
  const references = new Set();
  const definitions = new Set();
  const ast = parseScript(source);
  ast.program.body.forEach((node) => {
    if (node.type === 'FunctionDeclaration') definitions.add(node.id);
    if (node.type === 'ExpressionStatement' && node.expression.type === 'AssignmentExpression' &&
        node.expression.left.type === 'MemberExpression') {
      definitions.add(node.expression.left.property);
    }
  });
  walk(ast, (node) => {
    if (definitions.has(node)) return;
    if (node.type === 'Identifier') references.add(node.name);
    if (node.type === 'StringLiteral') references.add(node.value);
  });
  return references;
}

/** @returns {Array<{name: string, line: number, length: number}>} 頂層函式與 prototype 方法長度 */
function collectFunctionLengths(source) {
  const lengths = [];
  parseScript(source).program.body.forEach((node) => {
    let name = null;
    let fn = null;
    if (node.type === 'FunctionDeclaration') {
      name = node.id.name;
      fn = node;
    } else if (node.type === 'ExpressionStatement' && node.expression.type === 'AssignmentExpression' &&
        /Function/.test(node.expression.right.type)) {
      name = propertyName(node.expression.left);
      fn = node.expression.right;
    }
    if (!name) return;
    lengths.push({ name, line: fn.loc.start.line, length: fn.loc.end.line - fn.loc.start.line + 1 });
  });
  return lengths;
}

/** @returns {string[]} 模組標頭 @provides 列出的名稱；括號內的補充說明不算 */
function listProvidedNames(source) {
  const match = source.match(/@provides([\s\S]*?)(?:\n\s*\*\s*@|\*\/)/);
  if (!match) return [];
  return match[1]
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/FlashcardApp\.prototype:/g, '')
    .split(/[\s,，、*]+/)
    .filter((token) => /^[A-Za-z_$][\w$]*$/.test(token));
}

/** 所有前端模組實際呼叫的後端函式名稱（去重、排序）。 */
function listFrontendRpcNames() {
  const names = new Set();
  listScriptModules().forEach((name) => {
    collectRpcCalls(readScriptModule(name)).forEach((call) => names.add(call.name));
  });
  return [...names].sort();
}

module.exports = {
  ROOT,
  readScriptModule,
  listScriptModules,
  collectRpcCalls,
  collectDomIdLookups,
  collectReferences,
  collectFunctionLengths,
  listProvidedNames,
  listFrontendRpcNames,
  analyzeModule
};
