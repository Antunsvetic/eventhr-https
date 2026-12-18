import type {
    QueryKey,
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

export type UseQueryOptions<TData> = Omit<
    TanStackQueryOptions<TData, ApiError>,
    'queryKey' | 'queryFn'
>;
