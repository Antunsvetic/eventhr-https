import type {
    InfiniteData,
    QueryKey,
    UseInfiniteQueryOptions as TanStackInfiniteQueryOptions,
    UseMutationOptions,
    UseQueryOptions as TanStackQueryOptions,
} from '@tanstack/react-query';
import type { ApiError } from './ApiError';

export type MutationOptions<TData, TVariables> = Omit<
    UseMutationOptions<TData, ApiError, TVariables>,
    'mutationFn'
> & {
    invalidate?: readonly QueryKey[];
};

/** `TData` differs from `TQueryFnData` when `select` reshapes the response. */
export type UseQueryOptions<TQueryFnData, TData = TQueryFnData> = Omit<
    TanStackQueryOptions<TQueryFnData, ApiError, TData>,
    'queryKey' | 'queryFn'
>;

export type UseInfiniteQueryOptions<
    TQueryFnData,
    TData = InfiniteData<TQueryFnData, number>,
> = Omit<
    TanStackInfiniteQueryOptions<TQueryFnData, ApiError, TData, QueryKey, number>,
    'queryKey' | 'queryFn' | 'initialPageParam' | 'getNextPageParam'
>;
