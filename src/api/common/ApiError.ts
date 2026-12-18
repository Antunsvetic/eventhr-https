import axios from 'axios';

export class ApiError extends Error {
    constructor(
        message: string,
        public readonly status?: number,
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
    const message =
        details && typeof details === 'object' && 'message' in details
            ? String(details.message)
            : error.message;
    return new ApiError(message, error.response?.status, details);
};
