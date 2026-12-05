// Shim replacing convex/server for migrated code.
export function makeFunctionReference<T extends string>(_name: T): any {
  return _name as any;
}
export type FunctionReference = any;
