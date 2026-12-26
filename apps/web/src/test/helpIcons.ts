import * as ts from 'typescript';

/** The parts that draw a gold ⓘ. A GuideTip with children shows those instead, so it is no ⓘ. */
const ICONS = new Set(['InfoTip', 'HelpInfo', 'GuideTip']);

function tagName(node: ts.Node): string | null {
  if (ts.isJsxSelfClosingElement(node)) return node.tagName.getText();
  if (ts.isJsxElement(node)) return node.openingElement.tagName.getText();
  return null;
}

function isIcon(node: ts.Node): boolean {
  const tag = tagName(node);
  if (!tag || !ICONS.has(tag)) return false;
  if (ts.isJsxElement(node) && tag === 'GuideTip') {
    return node.children.every((child) => ts.isJsxText(child) && child.text.trim() === '');
  }
  return true;
}

/** How many ⓘ a child shows at most: `a && <InfoTip/>` may show one, `a ? x : y` one side. */
function icons(node: ts.Node): number {
  if (isIcon(node)) return 1;
  if (ts.isJsxExpression(node)) return node.expression ? icons(node.expression) : 0;
  if (ts.isParenthesizedExpression(node)) return icons(node.expression);
  if (ts.isBinaryExpression(node)) return icons(node.right);
  if (ts.isConditionalExpression(node)) {
    return Math.max(icons(node.whenTrue), icons(node.whenFalse));
  }
  if (ts.isJsxFragment(node)) return node.children.reduce((sum, c) => sum + icons(c), 0);
  return 0;
}

/** The most ⓘ in a row among these children: anything but blank space between them breaks the row. */
function mostInARow(children: readonly ts.Node[]): number {
  let run = 0;
  let most = 0;
  for (const child of children) {
    if (ts.isJsxText(child) && child.text.trim() === '') continue;
    const count = icons(child);
    run = count > 0 ? run + count : 0;
    most = Math.max(most, run);
  }
  return most;
}

/**
 * The lines where an element holds two or more ⓘ side by side (a short-tip ⓘ next to a guide
 * ⓘ looks the same, so people can't tell them apart). Use one <HelpInfo> or GuideTip `text`.
 */
export function doubleHelpIcons(source: string, file = 'page.tsx'): number[] {
  const src = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines: number[] = [];
  const visit = (node: ts.Node) => {
    const kids = ts.isJsxElement(node) || ts.isJsxFragment(node) ? node.children : null;
    if (kids && mostInARow(kids) > 1) {
      lines.push(src.getLineAndCharacterOfPosition(node.getStart()).line + 1);
    }
    ts.forEachChild(node, visit);
  };
  visit(src);
  return lines;
}
