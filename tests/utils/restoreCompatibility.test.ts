import { describe, expect, it } from 'vitest'
import {
  compatibleRestoreTargets,
  restoreVersionCompatible,
} from '~/utils/restoreCompatibility'

describe('restoreVersionCompatible', () => {
  it.each([
    ['16', '16', true],
    ['16', '18', true],
    ['8', '8.2', true],
    ['7.4', '8', true],
    ['8', '8.0', true],
    ['18', '16', false],
    ['8.2', '6', false],
    ['8.2', '8', false],
    ['latest', 'latest', true],
    ['latest', '16', false],
    ['', '16', false],
  ])('source %s into target %s is %s', (source, target, expected) => {
    expect(restoreVersionCompatible(source, target)).toBe(expected)
  })
})

describe('compatibleRestoreTargets', () => {
  // Regression guard for both cases from the review: older targets must
  // not be offered in the picker.
  it('hides older redis targets from a redis 8.2 snapshot', () => {
    const source = { id: 'src', engine: 'redis', engine_version: '8.2' }
    const targets = compatibleRestoreTargets(source, [
      source,
      { id: 'redis6', engine: 'redis', engine_version: '6' },
      { id: 'redis82', engine: 'redis', engine_version: '8.2' },
    ])
    expect(targets.map((d) => d.id)).toEqual(['src', 'redis82'])
  })

  it('hides older postgres targets from a postgres 18 dump', () => {
    const source = { id: 'src', engine: 'postgres', engine_version: '18' }
    const targets = compatibleRestoreTargets(source, [
      source,
      { id: 'pg16', engine: 'postgres', engine_version: '16' },
      { id: 'pg18', engine: 'postgres', engine_version: '18' },
    ])
    expect(targets.map((d) => d.id)).toEqual(['src', 'pg18'])
  })

  it('keeps newer targets and drops other engines', () => {
    const source = { id: 'src', engine: 'postgres', engine_version: '16' }
    const targets = compatibleRestoreTargets(source, [
      { id: 'pg18', engine: 'postgres', engine_version: '18' },
      { id: 'mysql', engine: 'mysql', engine_version: '18' },
    ])
    expect(targets.map((d) => d.id)).toEqual(['pg18'])
  })
})
