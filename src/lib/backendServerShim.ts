// Shim replacing convex/server for migrated code.
export function makeFunctionReference<T extends string = string, A = any, R = any>(_name: T): any {
  return _name as any;
}
export type FunctionReference<T extends string = string, A = any, R = any, V = any> = any;
