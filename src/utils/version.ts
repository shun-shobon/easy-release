import { gt, inc, lt, major, minor, parse, type SemVer } from "semver";

export type ReleaseType = "major" | "minor" | "patch";

function parseCanonical(version: string): SemVer | undefined {
  const parsed = parse(version);

  if (parsed === null || parsed.version !== version || parsed.build.length > 0) {
    return undefined;
  }

  return parsed;
}

export function isStableVersion(version: string): boolean {
  return parseCanonical(version)?.prerelease.length === 0;
}

export function isReleaseVersion(version: string): boolean {
  const parsed = parseCanonical(version);

  if (parsed === undefined) {
    return false;
  }

  if (parsed.prerelease.length === 0) {
    return true;
  }

  const [id, number, ...rest] = parsed.prerelease;

  // semver keeps numeric identifiers beyond the safe integer range as strings.
  return typeof id === "string" && typeof number === "number" && rest.length === 0;
}

export function assertReleaseVersion(version: string): void {
  if (!isReleaseVersion(version)) {
    throw new Error(
      `Invalid version; expected X.Y.Z or X.Y.Z-<id>.<n> with safe integers: ${version}`,
    );
  }
}

export function isPrerelease(version: string): boolean {
  assertReleaseVersion(version);

  return !isStableVersion(version);
}

export function versionTags(tag: string, prefix: string): string[] {
  if (!tag.startsWith(prefix)) {
    throw new Error("The release tag does not match the tag prefix.");
  }

  const version = tag.slice(prefix.length);

  if (isPrerelease(version)) {
    return [];
  }

  return [`${prefix}${major(version)}`, `${prefix}${major(version)}.${minor(version)}`];
}

export function bumpVersion(current: string, type: ReleaseType): string {
  if (!isStableVersion(current)) {
    throw new Error(`Invalid version; expected X.Y.Z with safe integers: ${current}`);
  }

  const next = inc(current, type);

  if (next === null || !isStableVersion(next)) {
    throw new Error(`Cannot increment version: ${current}`);
  }

  return next;
}

function prefixedVersions(tags: string[], prefix: string): string[] {
  return tags
    .filter((tag) => tag.startsWith(prefix))
    .map((tag) => tag.slice(prefix.length))
    .filter(isReleaseVersion);
}

function highest(versions: string[]): string | undefined {
  let result: string | undefined;

  for (const version of versions) {
    if (result === undefined || gt(version, result)) {
      result = version;
    }
  }

  return result;
}

export function latestVersion(tags: string[], prefix: string): string {
  return highest(prefixedVersions(tags, prefix).filter(isStableVersion)) ?? "0.0.0";
}

function precedingVersion(versions: string[], version: string): string | undefined {
  const stable = isStableVersion(version);
  const candidates = versions.filter(
    (candidate) => lt(candidate, version) && (!stable || isStableVersion(candidate)),
  );

  return highest(candidates);
}

export function previousReleaseTag(
  tags: string[],
  prefix: string,
  version: string,
): string | undefined {
  const previous = precedingVersion(prefixedVersions(tags, prefix), version);

  return previous === undefined ? undefined : prefix + previous;
}

export function nextVersion(
  tags: string[],
  prefix: string,
  type: ReleaseType,
  prerelease: string | undefined,
): { previousVersion: string; version: string } {
  const versions = prefixedVersions(tags, prefix);
  const target = bumpVersion(latestVersion(tags, prefix), type);
  let version = target;

  if (prerelease !== undefined) {
    if (!isReleaseVersion(`0.0.0-${prerelease}.0`)) {
      throw new Error(`Invalid prerelease identifier: ${prerelease}`);
    }

    let number = 0;

    for (const candidate of versions) {
      const parsed = parse(candidate);
      const [id, current] = parsed?.prerelease ?? [];

      if (parsed?.compareMain(target) === 0 && id === prerelease && typeof current === "number") {
        number = Math.max(number, current + 1);
      }
    }

    version = `${target}-${prerelease}.${number}`;
    assertReleaseVersion(version);
  }

  return { previousVersion: precedingVersion(versions, version) ?? "0.0.0", version };
}
