// Backend page params are 1-based; UI components (DataTable, Pagination) are 0-based.
export const API_FIRST_PAGE = 1;

/** Shape shared by every paged response (`PageEventResponse`, `PageCollectionResponse`, ...). */
export interface Page<T> {
    content: T[];
    totalElements: number;
    totalPages: number;
    number: number;
    size: number;
    numberOfElements: number;
    first: boolean;
    last: boolean;
    empty: boolean;
}

/** Item type of a paged response: `PageItem<PageEventResponse>` is `EventResponse`. */
export type PageItem<TPage extends { content: unknown[] }> = TPage['content'][number];

/** Next 1-based page to request, or undefined when `lastPage` was the last one. */
export const getNextPage = (lastPage: Pick<Page<unknown>, 'last'>, lastPageParam: number) =>
    lastPage.last ? undefined : lastPageParam + 1;
