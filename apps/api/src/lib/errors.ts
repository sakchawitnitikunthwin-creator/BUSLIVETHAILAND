import type { ApiErrorBody, ApiErrorCode } from "@blt/shared";

const statusByCode = {
  BAD_REQUEST: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  UPSTREAM_ERROR: 502,
  INTERNAL: 500,
} as const satisfies Record<ApiErrorCode, number>;

export class HttpError extends Error {
  readonly status: (typeof statusByCode)[ApiErrorCode];
  constructor(
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
    this.status = statusByCode[code];
  }
  toBody(): ApiErrorBody {
    return { error: { code: this.code, message: this.message } };
  }
}

export const notFound = (what: string) => new HttpError("NOT_FOUND", `${what} not found`);
