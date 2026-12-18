import {
    QueryClient,
    QueryClientProvider as TanstackQueryClientProvider,
} from '@tanstack/react-query';

export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            retry: 1,
            refetchOnWindowFocus: false,
            staleTime: 0,
        },
        mutations: {
            retry: 0,
        },
    },
});

export const QueryClientProvider = TanstackQueryClientProvider;
