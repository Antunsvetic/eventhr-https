import { toApiError } from './ApiError';

interface ResponseWithData<T> {
    data: T;
}

/** Resolves a service call to its response body and normalizes failures to `ApiError`. */
export const unwrap = async <T>(request: Promise<ResponseWithData<T>>): Promise<T> => {
    try {
        const response = await request;
        return response.data;
    } catch (error) {
        throw toApiError(error);
    }
};
