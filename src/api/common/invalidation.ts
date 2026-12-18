import type { QueryClient, QueryKey } from '@tanstack/react-query';

export type InvalidationKey = QueryKey;
export const invalidateQueries = async (queryClient: QueryClient, keys: readonly QueryKey[]) =>
    Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
