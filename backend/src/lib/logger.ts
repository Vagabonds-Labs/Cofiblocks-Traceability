// src/lib/logger.ts
import pino from "pino";

export const logger = pino({
  // `LOG_LEVEL` overrides it (the tests use `silent`).
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === "production" ? "info" : "debug"),
  // Pino only serializes errors under `err` by default: an Error under `error`
  // would be logged as `{}`, since its message and stack are not enumerable.
  serializers: { err: pino.stdSerializers.err, error: pino.stdSerializers.err },
  transport: {
    target: "pino-pretty",
    options: {
      colorize: true,
      singleLine: true,
      translateTime: "SYS:standard",
      ignore: "pid,hostname",
    },
  },
});
