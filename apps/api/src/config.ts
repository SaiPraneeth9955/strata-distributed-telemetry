import { z } from 'zod';
export const config = z.object({
  MYSQL_HOST: z.string().default('mysql'), MYSQL_PASSWORD: z.string().min(1),
  MONGO_URL: z.string().default('mongodb://mongo:27017/strata'),
  REDIS_URL: z.string().default('redis://redis:6379'),
  KAFKA_BROKERS: z.string().default('kafka:9092'), JWT_SECRET: z.string().min(32),
  INGEST_TOKEN: z.string().min(24), DEMO_PASSWORD: z.string().min(12),
  PROCESSOR_URL: z.string().default('http://processor:8000'),
  ELASTIC_URL: z.url().optional(), GRAPH_URL: z.url().optional(), WORKFLOW_TOKEN: z.string().min(24),
  PORT: z.coerce.number().default(3000),
  AUTH_LOGIN_PER_MINUTE: z.coerce.number().int().min(1).max(300).default(30),
  HEARTBEAT_TIMEOUT_MS: z.coerce.number().int().min(1000).default(900000),
  HEARTBEAT_INTERVAL_MS: z.coerce.number().int().min(1000).default(15000)
}).parse(process.env);
