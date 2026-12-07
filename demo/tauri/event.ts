export type UnlistenFn = () => void;
export type Event<T> = { event: string; id: number; payload: T };

export const listen =
	async <T>(_event: string, _handler: (event: Event<T>) => void): Promise<UnlistenFn> =>
	() => {};
export const emit = async () => {};
