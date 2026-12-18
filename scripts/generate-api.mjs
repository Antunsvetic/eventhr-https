import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import openapiTS, { astToString } from 'openapi-typescript';
import { format, resolveConfig } from 'prettier';
import { loadEnv } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiRoot = path.join(root, 'src', 'api');
const API_PREFIX = '/api/v1/';
const HAND_WRITTEN_DIRS = new Set(['common']);

// ---------------------------------------------------------------------------
// Fetch spec
// ---------------------------------------------------------------------------

const mode = globalThis.process.env.NODE_ENV ?? 'development';
const env = loadEnv(mode, root, '');
const apiBaseUrl = env.API_BASE_URL?.replace(/\/$/, '');
if (!apiBaseUrl) {
    throw new Error('API_BASE_URL is required to generate the API client (set it in .env)');
}
const specUrl = `${apiBaseUrl}/v3/api-docs`;
const specResponse = await globalThis.fetch(specUrl);
if (!specResponse.ok) {
    throw new Error(
        `Failed to fetch OpenAPI document: ${specResponse.status} ${specResponse.statusText}`,
    );
}
const spec = await specResponse.json();
if (!spec || typeof spec !== 'object' || !('paths' in spec)) {
    throw new Error('The fetched OpenAPI document does not contain paths');
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const prettierConfig = await resolveConfig(path.join(root, 'package.json'));
const writeGenerated = async (filePath, content) => {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, await format(content, { ...prettierConfig, filepath: filePath }));
};
const toPascal = (value) =>
    value
        .split(/[^a-zA-Z0-9]+/)
        .filter(Boolean)
        .map((part) => part[0].toUpperCase() + part.slice(1))
        .join('');
const toCamel = (value) => {
    const pascal = toPascal(value);
    return pascal[0].toLowerCase() + pascal.slice(1);
};
const plural = (word) => (word.endsWith('y') ? `${word.slice(0, -1)}ies` : `${word}s`);
const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'];

// ---------------------------------------------------------------------------
// Normalize operationIds
//
// The backend reuses generic controller method names (getAll, getById, create,
// update, delete), which springdoc deduplicates as getAll_1, update_2, ...
// Those names would leak into hooks (useGetAll1), so they are renamed here
// using the entity from the controller tag: event getAll -> getEvents.
// ---------------------------------------------------------------------------

const OPERATION_ID_OVERRIDES = {
    // DELETE /collections/events/{event-id} would otherwise read like deleting an event.
    'collection:deleteEvent': 'removeEventFromCollections',
};
const GENERIC_OPERATIONS = {
    getAll: (entity) => `get${plural(entity)}`,
    getById: (entity) => `get${entity}`,
    getByUser: (entity) => `get${entity}`,
    create: (entity) => `create${entity}`,
    update: (entity) => `update${entity}`,
    delete: (entity) => `delete${entity}`,
};

const entityOf = (operation) => operation.tags[0].replace(/-controller$/, '');
const seenOperationIds = new Map();
for (const [url, pathItem] of Object.entries(spec.paths)) {
    for (const [method, operation] of Object.entries(pathItem)) {
        if (!HTTP_METHODS.includes(method) || !operation.operationId) continue;
        const entity = entityOf(operation);
        const baseId = operation.operationId.replace(/_\d+$/, '');
        const override = OPERATION_ID_OVERRIDES[`${entity}:${baseId}`];
        const generic = GENERIC_OPERATIONS[baseId];
        const operationId = override ?? (generic ? generic(toPascal(entity)) : baseId);
        const clash = seenOperationIds.get(operationId);
        if (clash) {
            throw new Error(
                `operationId "${operationId}" is used by both ${clash} and ${method.toUpperCase()} ${url}. Add an entry to OPERATION_ID_OVERRIDES.`,
            );
        }
        seenOperationIds.set(operationId, `${method.toUpperCase()} ${url}`);
        operation.operationId = operationId;
    }
}

// ---------------------------------------------------------------------------
// Response schemas: required keys
//
// Springdoc marks no property as required, so every response field would be
// optional. The backend always serializes every key, so properties of
// non-request schemas are marked required. Fields the backend can send as null
// are listed in NULLABLE_RESPONSE_FIELDS and typed `| null`.
// ---------------------------------------------------------------------------

const isRequestSchema = (name) => /(Request|Dto)$/.test(name);
const NULLABLE_RESPONSE_FIELDS = new Set(['parentEvent', 'updatedAt']);
const makeNullable = (schema) => {
    if (schema.$ref) return { anyOf: [schema, { type: 'null' }] };
    if (typeof schema.type === 'string') return { ...schema, type: [schema.type, 'null'] };
    return schema;
};
for (const [name, schema] of Object.entries(spec.components?.schemas ?? {})) {
    if (isRequestSchema(name) || !schema.properties) continue;
    schema.required = Object.keys(schema.properties);
    for (const field of Object.keys(schema.properties)) {
        if (NULLABLE_RESPONSE_FIELDS.has(field)) {
            schema.properties[field] = makeNullable(schema.properties[field]);
        }
    }
}

// ---------------------------------------------------------------------------
// Named enums
//
// Springdoc inlines enums, so e.g. event features would be repeated as an
// anonymous union in five places. Each distinct value set is hoisted into a
// named schema (types) and emitted as an `as const` array (runtime values).
// The name comes from the property (`features` -> `Feature`); the longest name
// wins when several properties share a value set. ENUM_NAMES renames them.
// ---------------------------------------------------------------------------

const ENUM_NAMES = {
    Feature: 'EventFeature',
    Role: 'UserRole',
    Provider: 'SocialProvider',
};
const singular = (word) =>
    word.endsWith('ies') ? `${word.slice(0, -3)}y` : word.replace(/s$/, '');
const enumSites = [];
const collectEnum = (holder, key, propertyName) => {
    const schema = holder[key];
    const target = schema?.type === 'array' ? schema.items : schema;
    if (!target?.enum || target.$ref) return;
    enumSites.push({
        holder: schema?.type === 'array' ? schema : holder,
        key: schema?.type === 'array' ? 'items' : key,
        values: target.enum,
        name: toPascal(singular(propertyName)),
    });
};
for (const schema of Object.values(spec.components?.schemas ?? {})) {
    for (const property of Object.keys(schema.properties ?? {})) {
        collectEnum(schema.properties, property, property);
    }
}
for (const pathItem of Object.values(spec.paths)) {
    for (const operation of Object.values(pathItem)) {
        for (const parameter of operation?.parameters ?? []) {
            collectEnum(parameter, 'schema', parameter.name);
        }
    }
}
const enumsByValues = new Map();
for (const site of enumSites) {
    const signature = JSON.stringify(site.values);
    const known = enumsByValues.get(signature);
    if (!known || site.name.length > known.name.length) {
        enumsByValues.set(signature, { name: site.name, values: site.values });
    }
}
const namedEnums = [...enumsByValues.entries()].map(([signature, { name, values }]) => ({
    signature,
    name: ENUM_NAMES[name] ?? name,
    values,
}));
for (const { name } of namedEnums) {
    if (
        namedEnums.filter((other) => other.name === name).length > 1 ||
        spec.components.schemas[name]
    ) {
        throw new Error(`Enum name "${name}" is ambiguous. Add an entry to ENUM_NAMES.`);
    }
}
for (const { signature, name, values } of namedEnums) {
    spec.components.schemas[name] = { type: 'string', enum: values };
    for (const site of enumSites.filter((s) => JSON.stringify(s.values) === signature)) {
        site.holder[site.key] = { $ref: `#/components/schemas/${name}` };
    }
}

// ---------------------------------------------------------------------------
// Collect operations
// ---------------------------------------------------------------------------

const toParam = ({ name, required }) => ({ name, arg: toCamel(name), required: !!required });
const operations = Object.entries(spec.paths).flatMap(([url, pathItem]) =>
    url.startsWith(API_PREFIX)
        ? Object.entries(pathItem)
              .filter(
                  ([method, operation]) => HTTP_METHODS.includes(method) && operation.operationId,
              )
              .map(([method, operation]) => ({
                  method,
                  url,
                  id: operation.operationId,
                  entity: entityOf(operation),
                  contentType: Object.keys(operation.requestBody?.content ?? {})[0],
                  pathParams: (operation.parameters ?? [])
                      .filter(({ in: location }) => location === 'path')
                      .map(toParam),
                  queryParams: (operation.parameters ?? [])
                      .filter(({ in: location }) => location === 'query')
                      .map(toParam),
                  hasBody: !!operation.requestBody,
                  binary: Object.values(operation.responses ?? {}).some((response) =>
                      Object.values(response?.content ?? {}).some(
                          (media) =>
                              media?.schema?.type === 'string' &&
                              ['byte', 'binary'].includes(media?.schema?.format),
                      ),
                  ),
              }))
        : [],
);
const groups = Object.groupBy(operations, ({ entity }) => entity);
const binaryOperationIds =
    operations
        .filter(({ binary }) => binary)
        .map(({ id }) => `'${id}'`)
        .join(' | ') || 'never';

// ---------------------------------------------------------------------------
// Clean previously generated entity folders (keeps hand-written common/)
// ---------------------------------------------------------------------------

for (const entry of await fs.readdir(apiRoot, { withFileTypes: true })) {
    if (entry.isDirectory() && !HAND_WRITTEN_DIRS.has(entry.name)) {
        await fs.rm(path.join(apiRoot, entry.name), { recursive: true, force: true });
    }
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

// Spring page schemas can list `first`/`last` twice — drop the second leaf-property
// declaration inside each object so the emitted types stay valid TS.
const dedupeObjectProps = (source) => {
    const scopes = [new Set()];
    const result = [];
    for (const line of source.split('\n')) {
        const prop = line.match(/^\s*([A-Za-z_$][\w$]*)\??:/);
        const top = scopes[scopes.length - 1];
        const isDuplicate = prop && top.has(prop[1]) && !line.includes('{') && !line.includes('}');
        if (!isDuplicate) result.push(line);
        if (prop) top.add(prop[1]);
        const opens = (line.match(/\{/g) ?? []).length;
        const closes = (line.match(/\}/g) ?? []).length;
        for (let i = 0; i < opens - closes; i += 1) scopes.push(new Set());
        for (let i = 0; i < closes - opens; i += 1) {
            if (scopes.length > 1) scopes.pop();
        }
    }
    return result.join('\n');
};

await writeGenerated(
    path.join(apiRoot, 'api-types.ts'),
    `// Generated by scripts/generate-api.mjs — do not edit.\n${dedupeObjectProps(astToString(await openapiTS(spec)))}`,
);

const schemaNames = Object.keys(spec.components?.schemas ?? {});
await writeGenerated(
    path.join(apiRoot, 'schemas.ts'),
    `// Generated by scripts/generate-api.mjs — do not edit.
import type { components } from './api-types';

type Schemas = components['schemas'];

${schemaNames.map((name) => `export type ${name} = Schemas['${name}'];`).join('\n')}
`,
);

const toUpperSnake = (value) => value.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
await writeGenerated(
    path.join(apiRoot, 'enums.ts'),
    `// Generated by scripts/generate-api.mjs — do not edit.
import type { ${namedEnums.map(({ name }) => name).join(', ')} } from './schemas';

${namedEnums
    .map(
        ({ name, values }) =>
            `export const ${toUpperSnake(name)}_VALUES = ${JSON.stringify(values)} as const satisfies readonly ${name}[];`,
    )
    .join('\n\n')}
`,
);

await writeGenerated(
    path.join(apiRoot, 'operation-types.ts'),
    `// Generated by scripts/generate-api.mjs — do not edit.
import type { operations } from './api-types';

export type OperationId = keyof operations;
type Operation<K extends OperationId> = operations[K];
export type OperationPath<K extends OperationId> = Operation<K>['parameters'] extends { path: infer P } ? P : never;
export type OperationQuery<K extends OperationId> = Operation<K>['parameters'] extends { query?: infer Q } ? NonNullable<Q> : never;
export type OperationBody<K extends OperationId> = NonNullable<Operation<K>['requestBody']> extends { content: infer C }
    ? C extends Record<string, infer B> ? B : never
    : never;
type SuccessResponse<R> = R extends Record<PropertyKey, unknown>
    ? R[Extract<keyof R, 200 | 201 | 202 | 204>]
    : never;
export type BinaryOperationId = ${binaryOperationIds};
export type OperationResult<K extends OperationId> = K extends BinaryOperationId
    ? Blob
    : Operation<K> extends { responses: infer R }
    ? SuccessResponse<R> extends { content: infer C }
        ? C extends Record<string, infer B> ? B : never
        : void
    : never;

/** Axios-version-independent response wrapper for service methods. */
export interface ApiResponse<T> { data: T }
`,
);

// ---------------------------------------------------------------------------
// Services + hooks per entity
// ---------------------------------------------------------------------------

const GENERATED_HEADER = '// Generated by scripts/generate-api.mjs — do not edit.';

// A required `data` can't follow optional `params`, so the body becomes optional too.
const paramsOptional = ({ queryParams }) =>
    queryParams.length > 0 && !queryParams.some(({ required }) => required);

const getArgs = (operation) => {
    const { id, pathParams, queryParams, hasBody } = operation;
    const optional = paramsOptional(operation) ? '?' : '';
    return [
        ...pathParams.map(({ name, arg }) => `${arg}: OperationPath<'${id}'>['${name}']`),
        ...(queryParams.length ? [`params${optional}: OperationQuery<'${id}'>`] : []),
        ...(hasBody ? [`data${optional}: OperationBody<'${id}'>`] : []),
    ];
};
const getCallArgs = ({ pathParams, queryParams, hasBody }) => [
    ...pathParams.map(({ arg }) => arg),
    ...(queryParams.length ? ['params'] : []),
    ...(hasBody ? ['data'] : []),
];

// GET endpoints with a `page` query param also get a `use<Op>Infinite` hook.
const isPaged = ({ method, queryParams }) =>
    method === 'get' && queryParams.some(({ name }) => name === 'page');
const getInfiniteArgs = (operation) => {
    const { id, pathParams, queryParams } = operation;
    const optional = queryParams.some(({ name, required }) => required && name !== 'page')
        ? ''
        : '?';
    return [
        ...pathParams.map(({ name, arg }) => `${arg}: OperationPath<'${id}'>['${name}']`),
        `params${optional}: Omit<OperationQuery<'${id}'>, 'page'>`,
    ];
};
const getInfiniteCallArgs = ({ pathParams }) => [...pathParams.map(({ arg }) => arg), 'params'];

for (const [entity, entityOperations] of Object.entries(groups)) {
    const entityName = toPascal(entity);
    const keysName = `${toCamel(entity)}Keys`;
    const entityBasePath = entityOperations[0].url.split('/').slice(0, 4).join('/');
    const argumentTypes = [
        entityOperations.some(({ pathParams }) => pathParams.length) && 'OperationPath',
        entityOperations.some(({ queryParams }) => queryParams.length) && 'OperationQuery',
        entityOperations.some(({ hasBody }) => hasBody) && 'OperationBody',
    ].filter(Boolean);

    const methods = entityOperations
        .map((operation) => {
            const { id, method, url, queryParams, hasBody, contentType, binary, pathParams } =
                operation;
            const args = getArgs(operation).join(', ');
            const axiosMethod = contentType === 'multipart/form-data' ? `${method}Form` : method;
            const config = [queryParams.length && 'params', binary && `responseType: 'blob'`]
                .filter(Boolean)
                .join(', ');
            let endpoint = url.replace(entityBasePath, '${this.endpoint}');
            for (const { name, arg } of pathParams) {
                endpoint = endpoint.replace(`{${name}}`, `\${${arg}}`);
            }
            const urlArgument =
                endpoint === '${this.endpoint}' ? 'this.endpoint' : '`' + endpoint + '`';
            const requestArgs = [urlArgument, hasBody && 'data', config && `{ ${config} }`]
                .filter(Boolean)
                .join(', ');
            return `    ${id}(${args}): Promise<ApiResponse<OperationResult<'${id}'>>> {
        return this.client.${axiosMethod}<OperationResult<'${id}'>>(${requestArgs});
    }`;
        })
        .join('\n\n');

    await writeGenerated(
        path.join(apiRoot, entity, 'v1', 'index.ts'),
        `${GENERATED_HEADER}
import { HttpClient } from '../../common/HttpClient';
import type { ${[...argumentTypes, 'OperationResult', 'ApiResponse'].join(', ')} } from '../../operation-types';

class ${entityName}Client extends HttpClient {
    endpoint = '${entityBasePath}';

${methods}
}

const v1 = new ${entityName}Client();
export default v1;
`,
    );

    const queries = entityOperations.filter(({ method }) => method === 'get');
    const mutations = entityOperations.filter(({ method }) => method !== 'get');
    const hasPaged = queries.some(isPaged);
    const tanstackImports = [
        hasPaged && 'useInfiniteQuery',
        mutations.length && 'useMutation',
        queries.length && 'useQuery',
        mutations.length && 'useQueryClient',
        hasPaged && 'type InfiniteData',
    ]
        .filter(Boolean)
        .join(', ');

    const queryKeys = queries
        .map((operation) => {
            const args = getArgs(operation).join(', ');
            const callArgs = getCallArgs(operation).join(', ');
            const key = `    ${operation.id}: (${args}) => [...${keysName}.all, '${operation.id}'${callArgs ? `, ${callArgs}` : ''}] as const,`;
            if (!isPaged(operation)) return key;
            const infiniteArgs = getInfiniteArgs(operation).join(', ');
            const infiniteCallArgs = getInfiniteCallArgs(operation).join(', ');
            return `${key}\n    ${operation.id}Infinite: (${infiniteArgs}) => [...${keysName}.all, '${operation.id}Infinite', ${infiniteCallArgs}] as const,`;
        })
        .join('\n');

    const hooks = entityOperations
        .map((operation) => {
            const { id, method } = operation;
            const hookName = `use${toPascal(id)}`;
            const args = getArgs(operation);
            const callArgs = getCallArgs(operation);
            if (method === 'get') {
                const signature = [
                    ...args,
                    `options?: UseQueryOptions<OperationResult<'${id}'>, TData>`,
                ].join(', ');
                const queryHook = `export const ${hookName} = <TData = OperationResult<'${id}'>>(${signature}) =>
    useQuery({
        ...options,
        queryKey: ${keysName}.${id}(${callArgs.join(', ')}),
        queryFn: () => unwrap(${entityName}.v1.${id}(${callArgs.join(', ')})),
    });`;
                if (!isPaged(operation)) return queryHook;
                const infiniteArgs = getInfiniteArgs(operation);
                const infiniteCallArgs = getInfiniteCallArgs(operation);
                const infiniteSignature = [
                    ...infiniteArgs,
                    `options?: UseInfiniteQueryOptions<OperationResult<'${id}'>, TData>`,
                ].join(', ');
                const requestArgs = [
                    ...operation.pathParams.map(({ arg }) => arg),
                    '{ ...params, page: pageParam }',
                ].join(', ');
                return `${queryHook}

export const ${hookName}Infinite = <TData = InfiniteData<OperationResult<'${id}'>, number>>(${infiniteSignature}) =>
    useInfiniteQuery({
        ...options,
        queryKey: ${keysName}.${id}Infinite(${infiniteCallArgs.join(', ')}),
        queryFn: ({ pageParam }) => unwrap(${entityName}.v1.${id}(${requestArgs})),
        initialPageParam: API_FIRST_PAGE,
        getNextPageParam: (lastPage, _pages, lastPageParam) => getNextPage(lastPage, lastPageParam),
    });`;
            }
            const variableType = args.length ? `{ ${args.join('; ')} }` : 'void';
            const mutationFn = args.length
                ? `(variables: ${variableType}) => unwrap(${entityName}.v1.${id}(${callArgs.map((arg) => `variables.${arg}`).join(', ')}))`
                : `() => unwrap(${entityName}.v1.${id}())`;
            return `export const ${hookName} = (options?: MutationOptions<OperationResult<'${id}'>, ${variableType}>) => {
    const queryClient = useQueryClient();
    const { invalidate = [], onSuccess, ...mutationOptions } = options ?? {};
    return useMutation({
        ...mutationOptions,
        mutationFn: ${mutationFn},
        onSuccess: async (...args) => {
            await invalidateQueries(queryClient, [${keysName}.all, ...invalidate]);
            await onSuccess?.(...args);
        },
    });
};`;
        })
        .join('\n\n');

    await writeGenerated(
        path.join(apiRoot, entity, `${entity}.hooks.ts`),
        `${GENERATED_HEADER}
import { ${tanstackImports} } from '@tanstack/react-query';
import ${entityName} from './index';
import { unwrap } from '../common/unwrap';
${mutations.length ? `import { invalidateQueries } from '../common/invalidation';` : ''}
${hasPaged ? `import { API_FIRST_PAGE, getNextPage } from '../common/pagination';` : ''}
import type { ${[...argumentTypes, 'OperationResult'].join(', ')} } from '../operation-types';
import type { ${[mutations.length && 'MutationOptions', queries.length && 'UseQueryOptions', hasPaged && 'UseInfiniteQueryOptions'].filter(Boolean).join(', ')} } from '../common/types';

export const ${keysName} = {
    all: ['${entity}'] as const,
${queryKeys}
};

${hooks}
`,
    );

    await writeGenerated(
        path.join(apiRoot, entity, 'index.ts'),
        `${GENERATED_HEADER}
import v1 from './v1';

export * from './${entity}.hooks';

export const ${entityName}Api = { v1 };
export default ${entityName}Api;
`,
    );
}

// ---------------------------------------------------------------------------
// Client facade + barrel
// ---------------------------------------------------------------------------

const entities = Object.keys(groups).sort();
await writeGenerated(
    path.join(apiRoot, 'EventhrHttp.ts'),
    `${GENERATED_HEADER}
import {
    setBaseUrl,
    setHeaders,
    removeHeader,
    addRequestInterceptor,
    removeRequestInterceptor,
} from '../instance';
import type { InternalAxiosRequestConfig } from 'axios';
${entities.map((entity) => `import ${toPascal(entity)} from './${entity}';`).join('\n')}

export interface EventhrHttpConfig {
    baseUrl?: string;
    headers?: Record<string, string>;
}

export class EventhrHttpClient {
${entities.map((entity) => `    readonly ${toPascal(entity)} = ${toPascal(entity)};`).join('\n')}

    configure({ baseUrl, headers }: EventhrHttpConfig): void {
        if (baseUrl !== undefined) {
            setBaseUrl(baseUrl);
        }
        if (headers !== undefined) {
            setHeaders(headers);
        }
    }

    removeHeader(key: string): void {
        removeHeader(key);
    }

    addInterceptor(
        onFulfilled: (
            config: InternalAxiosRequestConfig,
        ) => InternalAxiosRequestConfig | Promise<InternalAxiosRequestConfig>,
        onRejected?: (error: unknown) => unknown,
    ): number {
        return addRequestInterceptor(onFulfilled, onRejected);
    }

    removeInterceptor(id: number): void {
        removeRequestInterceptor(id);
    }
}

const EventhrHttp = new EventhrHttpClient();
export default EventhrHttp;
`,
);

await writeGenerated(
    path.join(apiRoot, 'index.ts'),
    `${GENERATED_HEADER}
export { EventhrHttpClient, type EventhrHttpConfig } from './EventhrHttp';
export type { components, operations, paths } from './api-types';
export type * from './schemas';
export * from './enums';
export type { OperationBody, OperationId, OperationPath, OperationQuery, OperationResult } from './operation-types';
export { ApiError, toApiError } from './common/ApiError';
export { HttpClient } from './common/HttpClient';
export type { ApiErrorBody } from './common/ApiError';
export type { MutationOptions, UseInfiniteQueryOptions, UseQueryOptions } from './common/types';
export * from './common/invalidation';
export * from './common/pagination';
${entities.map((entity) => `export * from './${entity}';`).join('\n')}
`,
);

console.log(
    `Generated ${operations.length} operations across ${entities.length} entities from ${specUrl}`,
);
