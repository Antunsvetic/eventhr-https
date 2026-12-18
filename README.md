# eventhr-http-client

Configurable HTTP client for the EventHR API — generated, typed services and React Query hooks.

## Install

Published privately to **GitHub Packages** (like `ceps-http-client`), so installing needs a GitHub token with `read:packages`.

Each consuming app has an `.npmrc` in its root (committed, no secret inside):

```
@antunsvetic:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
allow-remote=all
```

and declares the package through an npm alias, so code keeps importing `eventhr-http-client`:

```json
"eventhr-http-client": "npm:@antunsvetic/eventhr-http-client@^4.0.0"
```

`NODE_AUTH_TOKEN` must be a real environment variable (npm doesn't read `.env`): export it in `~/.zshrc` locally, and add it as a secret on CI and EAS builds.

## Usage

```typescript
import EventhrHttp, { QueryClientProvider, queryClient, useGetEvents } from 'eventhr-http-client';

EventhrHttp.configure({ baseUrl: 'https://api.example.com' });

const EventsList = () => {
    const { data, isLoading, error } = useGetEvents({ page: 1, size: 20 });
    // data: PageEventResponse, error: ApiError
};
```

- **Hooks:** one per endpoint, named after its operationId: `useGetEvents`, `useGetEvent`, `useCreateCollection`, `useGetProfile`, ...
- **Types:** every backend schema is exported by name (`EventResponse`, `CollectionResponse`, ...), plus `components`, `paths` and `operations`.
- **Enums:** named types and value arrays: `EventFeature` + `EVENT_FEATURE_VALUES`, `UserRole` + `USER_ROLE_VALUES`, `FileType`, `SocialProvider`.
- **Infinite lists:** every paged GET also gets an infinite hook (`useGetEventsInfinite(params)`) that starts at page 1 and stops at the last page. `Page<T>` and `PageItem<PageEventResponse>` cover paged shapes.
- **`select`:** query hooks are generic, so `useGetEvents(params, { select: (page) => page.content })` returns the selected type.
- **Services:** `EventhrHttp.Event.v1.getEvents(params)` (or `EventApi.v1.getEvents(params)`) for calls outside React.
- **Query keys:** `eventKeys.all`, `eventKeys.getEvents(params)`, ... Every mutation invalidates its own entity; pass `invalidate: [otherKeys.all]` for more.
- **Errors:** hooks reject with `ApiError` (`message`, `status`, backend `code`, `details`). Calling services directly gives axios errors, so auth interceptors can read `error.response`.
- **Saving events:** `useToggleEventInCollection` and `useUnsaveEvent` (hand-written in `src/extensions/`) update `isSaved` optimistically.
- **Pagination:** the backend uses 1-based pages (`API_FIRST_PAGE`).

## Regenerating the API client

```bash
cp .env.example .env     # set API_BASE_URL to the backend
npm run generate:api
```

This fetches `${API_BASE_URL}/v3/api-docs` and regenerates everything under `src/api/` except `src/api/common/`. Never edit generated files by hand: change `scripts/generate-api.mjs`, or put hand-written code in `src/extensions/`.

The generator also smooths over the spec:

- Springdoc's deduplicated operationIds (`getAll_1`, `update_2`, ...) become `getEvents`, `updateCollection`, ... using the controller tag. Clashes fail the run; resolve them in `OPERATION_ID_OVERRIDES`.
- Response schema properties are marked required (the backend always sends every key). Fields that can be null are listed in `NULLABLE_RESPONSE_FIELDS`.
- Inline enums are hoisted into named types, one per distinct value set. Names come from the property (`features` → `Feature`); rename them in `ENUM_NAMES`. An ambiguous name fails the run.
- The output is deterministic: regenerating an unchanged spec produces no diff.

The **Regenerate API** workflow (Actions → Regenerate API → Run workflow) does the same on CI. It needs an `API_BASE_URL` repository secret or variable. If anything changed, it opens a PR with a patch changeset.

## Releasing

Publishing is automated by `.github/workflows/release.yml` on pushes to `develop`:

```bash
npm run changeset        # describe the change, pick semver bump
git add . && git commit && git push
```

The workflow versions the package, publishes to GitHub Packages using `GITHUB_TOKEN` (no secrets to configure) and pushes tags. Publishing runs on every push and only uploads versions that aren't published yet, so a failed publish is retried by the next push.
