# eventhr-http-client

## 4.0.11

### Patch Changes

- fdd191a: Regenerate API client from the latest OpenAPI spec

## 4.0.10

### Patch Changes

- c18d10f: Regenerate API client from the latest OpenAPI spec

## 4.0.9

### Patch Changes

- 1c1a55b: Regenerate API client from the latest OpenAPI spec

## 4.0.8

### Patch Changes

- 3981edc: Regenerate API client from the latest OpenAPI spec

## 4.0.7

### Patch Changes

- eda3fda: Regenerate API client from the latest OpenAPI spec

## 4.0.6

### Patch Changes

- 72bd46f: Regenerate API client from the latest OpenAPI spec

## 4.0.5

### Patch Changes

- 8673465: Regenerate API client from the latest OpenAPI spec

## 4.0.4

### Patch Changes

- 42b1e81: Regenerate API client from the latest OpenAPI spec

## 4.0.3

### Patch Changes

- e00b8fb: Regenerate API client from the latest OpenAPI spec

## 4.0.2

### Patch Changes

- 71d69f0: Regenerate API client from the latest OpenAPI spec

## 4.0.1

### Patch Changes

- 8a9e07b: Regenerate API client from the latest OpenAPI spec

## 4.0.0

### Major Changes

- a2973fe: Generate the client from the backend OpenAPI spec (`npm run generate:api`), like ceps-http-client.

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

## 3.0.0

### Major Changes

- 750b6ee: Add new API resources and align params/schemas with OpenAPI spec

    - Add Ads resource (getAll, create, update, remove)
    - Add Feed resource (get)
    - Add Follows resource (getAll, follow, unfollow)
    - Add Organizers resource (getAll, getById)
    - Add Search resource (search by query)
    - Add new events filters: organizerId, subOrganizerId, features, cityId, countyId, countryId, dateFrom, dateTo, categoryId, sortByAttendeeCount
    - Add userRole filter to users getAll
    - Add role field to User
    - Add pageable/sort fields to Page and PageableObject/SortObject types
    - Support string[] for PageRequest.sort per spec
    - Serialize array query params as repeated keys (indexes: null) for Spring binding

    BREAKING CHANGES:

    - Rename kebab-case query params to camelCase per spec: event-id -> eventId, country-id -> countryId, county-id -> countyId
    - Replace parentEventId with subEvents (string[] of sub-event ids) on CreateEventDto/UpdateEventDto, per spec
    - User.role is a new required field on the User response interface
    - Remove isSaved from SubEvent (not present in SubEventResponse)
    - Search result items use the spec's BaseValueObject shape: id is { value: string }, not a plain string

## 2.1.3

### Patch Changes

- e3e8417: Add removeEventFromCollections endpoint with optimistic isSaved cache toggle

    - Add `removeEvent(eventId)` method to CollectionsClient (DELETE /api/v1/collections/events/{event-id})
    - Add `useRemoveEventFromCollectionsMutation` hook with optimistic `isSaved: false` update on events cache and rollback on error
    - Extract shared optimistic cache helpers to `events.cache.ts` (`createOptimisticIsSavedUpdater`, `createIsSavedRollback`)
    - Invalidate collections cache on settle for both save and remove mutations

## 2.1.2

### Patch Changes

- eb3399d: Add removeEventFromCollections endpoint and hook
    - Add `removeEvent(eventId)` method to CollectionsClient (DELETE /api/v1/collections/events/{event-id})
    - Add `useRemoveEventFromCollectionsMutation` hook

## 2.1.1

### Patch Changes

- 28d7016: Event ids on create collection should be optional

## 2.1.0

### Minor Changes

- 95d7dce: Add useSaveEventMutation with optimistic events cache toggle for isSaved field
    - Add `isSaved` field to `Event` and `SubEvent` interfaces
    - Add `useSaveEventMutation` hook that toggles `isSaved` optimistically
      across all cached event list and detail queries, with rollback on error
    - Invalidate collections cache on settle (no events refetch)

## 2.0.0

### Major Changes

- 2094090: Refactor event entity to use parent/child linking instead of inline sub-events

    - Remove `SubEventDto` interface and `subEvents` field from `CreateEventDto`/`UpdateEventDto`
    - Add `parentEventId` to `CreateEventDto`/`UpdateEventDto` for linking sub-events to a parent
    - Add `parentEvent` (BaseValueObject) to `Event` response interface
    - Add `features` and `attendeeCount` fields to `SubEvent` response interface

    BREAKING CHANGE: Sub-events are no longer created inline within the parent event payload. Create child events separately and reference the parent via `parentEventId`. The `SubEventDto` export has been removed.

## 0.2.0

### Minor Changes

- 79f1991: Add missing API endpoints and new resources from OpenAPI spec

    - Add social login to Auth
    - Add getById to Events
    - Add createOrganizer, createSubOrganizer, verifyUser to Users
    - Add Onboardings resource (getByUser, create, update)
    - Add EventAttendances resource (getAll, create, remove)
    - Add ForgotPassword resource (create, changePassword)
    - Add Countries resource (getAll, getById)
    - Add Counties resource (getAll, getById)
    - Add Cities resource (getAll, getById)
    - Move shared types (BaseValueObject, FileVo, Coordinates, CountryVo) to common/types.ts

## 0.1.1

### Patch Changes

- eaf9bd1: Fix npm publishing configuration with proper permissions and non-scoped package name.

## 0.1.0

### Minor Changes

- 1aff63a: Initial release of EventHR HTTP Client library with full API support for Auth, Events, Categories, Users, Files, and Collections.
