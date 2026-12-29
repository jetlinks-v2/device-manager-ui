/** 保留规则编辑器的既有运算符顺序与插入文本。 */
export const ruleSymbols = [
  ['add', '+'], ['subtract', '-'], ['multiply', '*'], ['divide', '/'], ['parentheses', '()'],
  ['cubic', '^'], ['dayu', '>'], ['dayudengyu', '>='], ['dengyudengyu', '=='], ['xiaoyudengyu', '<='],
  ['xiaoyu', '<'], ['jiankuohao', '<>'], ['andand', '&&'], ['huohuo', '||'], ['fei', '!'],
  ['and', '&'], ['huo', '|'], ['bolang', '~'],
].map(([key, value]) => ({ key, value }))
