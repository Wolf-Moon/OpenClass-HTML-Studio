/** Templates have a separate inert DocumentFragment; normal DOM queries skip it. */
export function queryTemplateDOM(root: ParentNode, selector: string): Element[] {
  const roots: ParentNode[] = [root],
    result: Element[] = [];
  for (let i = 0; i < roots.length; i++) {
    result.push(...roots[i].querySelectorAll(selector));
    for (const template of roots[i].querySelectorAll('template'))
      roots.push((template as HTMLTemplateElement).content);
  }
  return result;
}
