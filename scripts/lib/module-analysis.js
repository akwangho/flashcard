'use strict';

/**
 * module-analysis.js — 用真正的 JS parser 盤點模組的頂層宣告。
 *
 * 為什麼不用 regex：本專案多個模組的縮排不一致（頂層方法有 0 或 2 空格），
 * regex 會把方法內的區域 function/var 誤判成頂層宣告，或漏掉縮排的常數。
 * AST 分析同時被 module map 產生器與模組邊界測試使用，確保文件與測試看到的事實一致。
 */

const parser = require('@babel/parser');

function parseScript(source) {
  return parser.parse(source, {
    sourceType: 'script',
    allowReturnOutsideFunction: false,
    errorRecovery: false
  });
}

function memberChainName(node) {
  if (!node) return null;
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'ThisExpression') return 'this';
  if (node.type === 'MemberExpression' && !node.computed) {
    const object = memberChainName(node.object);
    return object && node.property && node.property.type === 'Identifier'
      ? object + '.' + node.property.name
      : null;
  }
  return null;
}

/**
 * @param {string} source - 模組 JS 原始碼（不含 HTML wrapper）
 * @returns {{
 *   topLevelFunctions: string[],
 *   topLevelVariables: string[],
 *   prototypeMethods: string[],
 *   staticAssignments: string[]
 * }}
 */
function analyzeModule(source) {
  const ast = parseScript(source);
  const topLevelFunctions = [];
  const topLevelVariables = [];
  const prototypeMethods = [];
  const staticAssignments = [];

  for (const node of ast.program.body) {
    if (node.type === 'FunctionDeclaration' && node.id) {
      topLevelFunctions.push(node.id.name);
      continue;
    }
    if (node.type === 'VariableDeclaration') {
      for (const decl of node.declarations) {
        if (decl.id && decl.id.type === 'Identifier') {
          topLevelVariables.push(decl.id.name);
        }
      }
      continue;
    }
    if (node.type === 'ExpressionStatement' &&
        node.expression.type === 'AssignmentExpression' &&
        node.expression.left.type === 'MemberExpression' &&
        !node.expression.left.computed &&
        node.expression.left.object.type === 'MemberExpression' &&
        !node.expression.left.object.computed &&
        node.expression.left.object.object.type === 'Identifier' &&
        node.expression.left.object.object.name === 'FlashcardApp' &&
        node.expression.left.object.property.type === 'Identifier' &&
        node.expression.left.object.property.name === 'prototype' &&
        node.expression.left.property.type === 'Identifier') {
      prototypeMethods.push(node.expression.left.property.name);
      continue;
    }
    // 其他 FlashcardApp.xxx = ... 的靜態指派（例如靜態常數）
    if (node.type === 'ExpressionStatement' &&
        node.expression.type === 'AssignmentExpression' &&
        node.expression.left.type === 'MemberExpression' &&
        !node.expression.left.computed) {
      const chain = memberChainName(node.expression.left);
      if (chain && chain.startsWith('FlashcardApp.') && !chain.startsWith('FlashcardApp.prototype.')) {
        staticAssignments.push(chain.slice('FlashcardApp.'.length));
      }
    }
  }

  return { topLevelFunctions, topLevelVariables, prototypeMethods, staticAssignments };
}

module.exports = { parseScript, analyzeModule };
