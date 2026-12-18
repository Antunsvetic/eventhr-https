import instance from '../../instance';

export abstract class HttpClient {
    abstract endpoint: string;

    readonly client = instance;
}
