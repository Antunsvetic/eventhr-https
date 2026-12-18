import axios from 'axios';

/** Error body the backend returns for 4xx/5xx responses (`ErrorResponse` in the spec). */
export interface ApiErrorBody {
    message: string;
    code: number;
}

const isApiErrorBody = (value: unknown): value is ApiErrorBody =>
    !!value &&
    typeof value === 'object' &&
    typeof (value as ApiErrorBody).message === 'string' &&
    typeof (value as ApiErrorBody).code === 'number';

export class ApiError extends Error {
    constructor(
        message: string,
        /** HTTP status, undefined for network errors. */
        public readonly status?: number,
        /** Backend error code from the response body, for mapping to translated messages. */
        public readonly code?: number,
        /** Raw response body. */
        public readonly details?: unknown,
    ) {
        super(message);
        this.name = 'ApiError';
    }
}

export const toApiError = (error: unknown): ApiError => {
    if (error instanceof ApiError) return error;
    if (!axios.isAxiosError(error)) return new ApiError('An unexpected error occurred');

    const details = error.response?.data;
    if (isApiErrorBody(details)) {
        return new ApiError(details.message, error.response?.status, details.code, details);
    }
    return new ApiError(error.message, error.response?.status, undefined, details);
};
