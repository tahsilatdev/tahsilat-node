export class ApiResource<TData extends object> {
  constructor(data: TData | null | undefined) {
    Object.assign(this, data);
  }

  /** Returns the fields the API sent, as a plain object. */
  toObject(): TData {
    return Object.assign({}, this) as unknown as TData;
  }
}
