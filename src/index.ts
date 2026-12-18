// Default export — the pre-configured singleton client
export { default } from './api/EventhrHttp';

export * from './api';
export * from './extensions/saved-events';
export { queryClient, QueryClientProvider } from './query-client';
export {
    QueryClient,
    useQueryClient,
    useQuery,
    useMutation,
    useQueries,
    useInfiniteQuery,
    keepPreviousData,
    skipToken,
} from '@tanstack/react-query';
export type { QueryKey } from '@tanstack/react-query';
export {
    instance,
    setBaseUrl,
    setHeaders,
    removeHeader,
    addRequestInterceptor,
    removeRequestInterceptor,
} from './instance';
