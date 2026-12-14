import {
  componentDataKernel,
  type DataVariable,
  type DataAction,
  type DataExpression,
} from './components/data.js';
export function validateHostVariables(variables: DataVariable[]) {
  componentDataKernel().validate({
    variables,
    parameters: [],
    elements: [],
    dataBindings: [],
    interactions: [],
    requiredCapabilities: ['data.v1'],
  });
}
/** Isolated page variables and shared global variables; same JSON interpreter as components. */
export function hostDataRuntime(
  kernelFactory: typeof componentDataKernel,
  globalDefinitions: DataVariable[],
) {
  const kernel = kernelFactory();
  const globals = kernel.create({ variables: globalDefinitions }, {});
  return {
    page(definitions: DataVariable[]) {
      const local = kernel.create({ variables: definitions }, {});
      function combined() {
        const g = globals.snapshot(),
          p = local.snapshot();
        return kernel.create(
          {
            variables: [
              ...globalDefinitions.map((v) => ({
                ...v,
                name: 'global.' + v.name,
                initial: g[v.name],
              })),
              ...definitions.map((v) => ({ ...v, name: 'page.' + v.name, initial: p[v.name] })),
            ],
          },
          {},
        );
      }
      return {
        evaluate: (e: DataExpression) => combined().evaluate(e),
        update: (a: DataAction) => {
          const data = combined();
          data.update(a);
          const next = data.snapshot();
          const scope = a.variable.startsWith('global.')
            ? 'global'
            : a.variable.startsWith('page.')
              ? 'page'
              : '';
          if (!scope) throw Error('变量必须指定global或page作用域');
          const name = a.variable.slice(scope.length + 1);
          (scope === 'global' ? globals : local).update({
            type: 'updateData',
            variable: name,
            operation: 'set',
            value: { literal: next[a.variable] },
          });
        },
        snapshot: () => ({ global: globals.snapshot(), page: local.snapshot() }),
        restore: (snapshot: { global: Record<string, any>; page: Record<string, any> }) => {
          for (const v of globalDefinitions)
            globals.update({
              type: 'updateData',
              variable: v.name,
              operation: 'set',
              value: { literal: snapshot.global[v.name] },
            });
          for (const v of definitions)
            local.update({
              type: 'updateData',
              variable: v.name,
              operation: 'set',
              value: { literal: snapshot.page[v.name] },
            });
        },
      };
    },
  };
}

export function validateHostDataProject(project: import('./model.js').Project) {
  for (const slide of project.slides) {
    const variables = [
      ...(project.variables ?? []).map((v) => ({ ...v, name: 'global.' + v.name })),
      ...(slide.variables ?? []).map((v) => ({ ...v, name: 'page.' + v.name })),
    ];
    const interactions = slide.elements.flatMap((e) =>
      [e.eventActions, e.mediaEnd, e.dropActions, ...(e.eventBindings ?? [])]
        .filter(Boolean)
        .map((c) => ({
          condition: c!.condition,
          actions: [...c!.actions, ...(c!.rounds ?? []).flat()],
        })),
    );
    componentDataKernel().validate({
      variables,
      parameters: [],
      elements: slide.elements,
      dataBindings: slide.elements
        .filter((e) => e.props.variableText)
        .map((e) => ({
          elementId: e.id,
          path: 'props.text',
          value: { variable: e.props.variableText },
        })),
      interactions,
      requiredCapabilities: ['data.v1'],
    });
  }
}
