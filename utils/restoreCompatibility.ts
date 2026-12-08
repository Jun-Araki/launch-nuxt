export interface RestoreCandidate {
  id: string
  engine: string
  engine_version: string
}

const parseVersionParts = (version: string): number[] | null => {
  const trimmed = version.trim()
  if (!trimmed) return null
  const parts = trimmed.split('.')
  if (!parts.every((part) => /^\d+$/.test(part))) return null
  return parts.map(Number)
}

// Mirrors dockertypes.RestoreVersionCompatible in launch-go. An engine
// reads its own older snapshot formats but not newer ones, so the target
// must run the same or a newer version. Missing components count as 0
// ("8" < "8.2"). Unparseable versions only match the exact same string.
export const restoreVersionCompatible = (
  sourceVersion: string,
  targetVersion: string,
): boolean => {
  const source = parseVersionParts(sourceVersion)
  const target = parseVersionParts(targetVersion)
  if (!source || !target) {
    return sourceVersion.trim() === targetVersion.trim()
  }
  const length = Math.max(source.length, target.length)
  for (let i = 0; i < length; i++) {
    const s = source[i] ?? 0
    const t = target[i] ?? 0
    if (t !== s) return t > s
  }
  return true
}

// Databases a snapshot of `source` can be restored into: same engine and
// the same or a newer version. The source itself always stays listed
// because it is the default target.
export const compatibleRestoreTargets = <T extends RestoreCandidate>(
  source: RestoreCandidate,
  databases: T[],
): T[] =>
  databases.filter(
    (d) =>
      d.id === source.id ||
      (d.engine === source.engine &&
        restoreVersionCompatible(source.engine_version, d.engine_version)),
  )
