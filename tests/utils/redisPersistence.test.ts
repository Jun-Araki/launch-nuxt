import { describe, expect, it } from 'vitest'
import { restoreBlockedByAof } from '~/utils/redisPersistence'

describe('restoreBlockedByAof', () => {
  it('blocks a Redis that runs with AOF on', () => {
    expect(
      restoreBlockedByAof({
        engine: 'redis',
        build_config: { redis_appendonly: true },
      }),
    ).toBe(true)
  })

  it.each([
    ['AOF switched off', { redis_appendonly: false }],
    ['setting never chosen', {}],
    ['no build config', null],
    ['a value that is not a boolean', { redis_appendonly: 'yes' }],
  ])('allows a Redis with %s', (_name, buildConfig) => {
    expect(
      restoreBlockedByAof({ engine: 'redis', build_config: buildConfig }),
    ).toBe(false)
  })

  it('ignores the key on another engine', () => {
    expect(
      restoreBlockedByAof({
        engine: 'postgres',
        build_config: { redis_appendonly: true },
      }),
    ).toBe(false)
  })
})
