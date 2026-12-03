// src/lib/logger.ts
import pino from "pino";

export const logger = pino({
  // `LOG_LEVEL` overrides it (the tests use `silent`).
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === "production" ? "info" : "debug"),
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
