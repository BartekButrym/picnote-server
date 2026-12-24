import { Cluster, Redis } from 'ioredis';

export const REDIS = Symbol('REDIS');
export type RedisClient = Redis | Cluster;
