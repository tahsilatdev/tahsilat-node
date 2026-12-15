export function defineHiddenProperty<T extends object>(
  target: T,
  key: string,
  value: unknown,
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: false,
    writable: true,
    configurable: false,
  });
}
