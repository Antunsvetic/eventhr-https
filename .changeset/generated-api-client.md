---
'eventhr-http-client': major
---

Generate the client from the backend OpenAPI spec (`npm run generate:api`), like ceps-http-client.

Breaking changes:
- Hooks are named after normalized operationIds: `useGetEvents`, `useGetEvent`, `useGetCollections`, `useCreateCollection`, `useGetCategories`, `useGetProfile`, `useCreateOnboarding`, `useGetCities`, ...
- Types come from the spec: `EventResponse`, `CollectionResponse`, `AuthenticationTokenResponse`, ... (also `components['schemas'][...]`).
- Entity namespaces are exported as `EventApi`, `CollectionApi`, `CityApi`, ... and service methods use operationIds (`EventhrHttp.Authentication.v1.refreshAuthenticationToken`).
- Saving events: `useToggleEventInCollection` and `useUnsaveEvent` replace `useSaveEventMutation` and `useRemoveEventFromCollectionsMutation`. Hand-written cache helpers (`invalidate*Cache`, `EVENTHR_QUERY_KEYS`) are replaced by generated `*Keys` and the `invalidate` mutation option.
- Query and mutation errors are `ApiError` (`status`, backend `code`, `details`).

New:
- Named enums with value arrays (`EventFeature`, `EVENT_FEATURE_VALUES`, ...).
- `use<Op>Infinite` hooks for every paged endpoint, plus `Page<T>` / `PageItem<T>`.
- Query hooks accept `select` with a different result type.
