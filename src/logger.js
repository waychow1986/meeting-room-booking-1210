// 日志：JSON 一行一条，level 为文字；不记录请求体、请求头与错误消息（可能带出客户内容）。
export function loggerOptions({ level = 'info', stream } = {}) {
  const opts = {
    level,
    formatters: { level: (label) => ({ level: label }) },
    serializers: {
      req: (req) => ({ method: req.method, url: (req.url || '').split('?')[0] }),
      res: (res) => ({ statusCode: res.statusCode }),
      err: (err) => ({ type: err?.name || 'Error', ...(err?.code ? { code: String(err.code) } : {}) }),
    },
  };
  if (stream) opts.stream = stream;
  return opts;
}
