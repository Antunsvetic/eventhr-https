// Hand-written — not touched by scripts/generate-api.mjs.
//
// Saving an event goes through collection endpoints, but the UI shows the
// result on the event (`isSaved`). These hooks wrap the generated collection
// calls with an optimistic `isSaved` update on every cached event list and
// event detail, roll it back on error, and refetch collections and events.
import {
    type InfiniteData,
    type QueryClient,
    type QueryKey,
    useMutation,
    useQueryClient,
} from '@tanstack/react-query';

import type { ApiError } from '../api/common/ApiError';
import { unwrap } from '../api/common/unwrap';
import Collection from '../api/collection';
import { collectionKeys } from '../api/collection/collection.hooks';
import { eventKeys } from '../api/event/event.hooks';
import type { OperationBody, OperationPath } from '../api/operation-types';
import type { EventResponse, PageEventResponse } from '../api/schemas';

interface SavedEventSnapshot {
    lists: [QueryKey, unknown][];
    detail: EventResponse | undefined;
}

const setIsSaved = (event: EventResponse, eventId: string, isSaved: boolean): EventResponse =>
    event.id === eventId ? { ...event, isSaved } : event;

const updatePage = (page: PageEventResponse, eventId: string, isSaved: boolean) => ({
    ...page,
    content: page.content.map((event) => setIsSaved(event, eventId, isSaved)),
});

const applyOptimisticIsSaved = async (
    queryClient: QueryClient,
    eventId: string,
    isSaved: boolean,
): Promise<SavedEventSnapshot> => {
    const listKey = [...eventKeys.all, 'getEvents'];
    const infiniteListKey = [...eventKeys.all, 'getEventsInfinite'];
    const detailKey = eventKeys.getEvent(eventId);
    await queryClient.cancelQueries({ queryKey: eventKeys.all });

    const snapshot: SavedEventSnapshot = {
        lists: [
            ...queryClient.getQueriesData({ queryKey: listKey }),
            ...queryClient.getQueriesData({ queryKey: infiniteListKey }),
        ],
        detail: queryClient.getQueryData<EventResponse>(detailKey),
    };

    queryClient.setQueriesData<PageEventResponse>({ queryKey: listKey }, (page) =>
        page ? updatePage(page, eventId, isSaved) : page,
    );
    queryClient.setQueriesData<InfiniteData<PageEventResponse, number>>(
        { queryKey: infiniteListKey },
        (data) =>
            data
                ? { ...data, pages: data.pages.map((page) => updatePage(page, eventId, isSaved)) }
                : data,
    );
    if (snapshot.detail) {
        queryClient.setQueryData(detailKey, setIsSaved(snapshot.detail, eventId, isSaved));
    }
    return snapshot;
};

const rollback = (queryClient: QueryClient, eventId: string, snapshot?: SavedEventSnapshot) => {
    snapshot?.lists.forEach(([queryKey, data]) => queryClient.setQueryData(queryKey, data));
    if (snapshot?.detail) {
        queryClient.setQueryData(eventKeys.getEvent(eventId), snapshot.detail);
    }
};

const refetchSavedState = (queryClient: QueryClient) =>
    Promise.all([
        queryClient.invalidateQueries({ queryKey: collectionKeys.all }),
        queryClient.invalidateQueries({ queryKey: eventKeys.all }),
    ]);

export interface ToggleEventInCollectionVariables {
    collectionId: OperationPath<'updateCollection'>['id'];
    eventId: string;
    data: OperationBody<'updateCollection'>;
}

/**
 * Adds an event to (or removes it from) one collection by updating the collection's
 * `eventIds`. Optimistically flips the event's `isSaved` flag.
 */
export const useToggleEventInCollection = () => {
    const queryClient = useQueryClient();
    return useMutation<unknown, ApiError, ToggleEventInCollectionVariables, SavedEventSnapshot>({
        mutationFn: ({ collectionId, data }) =>
            unwrap(Collection.v1.updateCollection(collectionId, data)),
        onMutate: ({ eventId, data }) =>
            applyOptimisticIsSaved(queryClient, eventId, data.eventIds?.includes(eventId) ?? false),
        onError: (_error, { eventId }, snapshot) => rollback(queryClient, eventId, snapshot),
        onSettled: () => refetchSavedState(queryClient),
    });
};

export interface UnsaveEventVariables {
    eventId: OperationPath<'removeEventFromCollections'>['event-id'];
}

/** Removes an event from all of the user's collections. Optimistically clears `isSaved`. */
export const useUnsaveEvent = () => {
    const queryClient = useQueryClient();
    return useMutation<unknown, ApiError, UnsaveEventVariables, SavedEventSnapshot>({
        mutationFn: ({ eventId }) => unwrap(Collection.v1.removeEventFromCollections(eventId)),
        onMutate: ({ eventId }) => applyOptimisticIsSaved(queryClient, eventId, false),
        onError: (_error, { eventId }, snapshot) => rollback(queryClient, eventId, snapshot),
        onSettled: () => refetchSavedState(queryClient),
    });
};
