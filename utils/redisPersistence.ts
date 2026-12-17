export interface RedisPersistenceSubject {
  engine: string
  build_config?: Record<string, unknown> | null
}

// Whether a managed Redis runs with AOF persistence. Only an explicit
// boolean true counts, like dockertypes.RedisAppendOnlyEnabled in
// launch-go.
export const redisAppendOnlyEnabled = (db: RedisPersistenceSubject): boolean =>
  db.engine === 'redis' && db.build_config?.redis_appendonly === true

// Mirrors redisRestoreBlockedByAOF in launch-go. A restore places
// dump.rdb, and a Redis with AOF on loads its AOF and ignores that file,
// so the API refuses such a restore.
export const restoreBlockedByAof = (target: RedisPersistenceSubject): boolean =>
  redisAppendOnlyEnabled(target)
