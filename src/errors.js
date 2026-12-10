// 业务错误：统一的错误响应 { error: { code, message, ... } }。
export class ApiError extends Error {
  constructor(status, code, message, extra = {}) {
    super(code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.publicMessage = message;
    this.extra = extra;
  }
}

export const sendError = (reply, status, code, message, extra = {}) =>
  reply.code(status).send({ error: { code, message, ...extra } });
