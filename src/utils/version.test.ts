import { describe, expect, it } from "vitest";

import {
  bumpVersion,
  isPrerelease,
  isReleaseVersion,
  isStableVersion,
  latestVersion,
  nextVersion,
  previousReleaseTag,
  versionTags,
} from "./version";

describe("versionTags", () => {
  it.each([
    ["v1.2.3", "v", ["v1", "v1.2"]],
    ["app/0.2.3", "app/", ["app/0", "app/0.2"]],
    ["1.0.0", "", ["1", "1.0"]],
    ["release21.2.3", "release2", ["release21", "release21.2"]],
  ])("derives major and minor tags from %s", (tag, prefix, expected) => {
    expect(versionTags(tag, prefix)).toEqual(expected);
  });

  it("does not derive version tags from prereleases", () => {
    expect(versionTags("v1.2.3-rc.1", "v")).toEqual([]);
  });

  it.each(["other1.2.3", "v1.2", "v01.2.3", "v1.2.3-rc", "v1.2.3+build", "v1.2.3\n"])(
    "rejects invalid release tag %j",
    (tag) => {
      expect(() => versionTags(tag, "v")).toThrow();
    },
  );
});

describe("isStableVersion", () => {
  it("accepts only canonical stable versions", () => {
    expect(isStableVersion("1.2.3")).toBe(true);

    for (const version of ["v1.2.3", "1.2.3-beta", "1.2.3+build", "1.2.3\n", "=1.2.3"]) {
      expect(isStableVersion(version)).toBe(false);
    }
  });
});

describe("isReleaseVersion", () => {
  it.each(["1.2.3", "1.2.3-beta.0", "1.2.3-rc.12", "1.2.3-next-1.0", "1.2.3-0a.1"])(
    "accepts %j",
    (version) => {
      expect(isReleaseVersion(version)).toBe(true);
    },
  );

  it.each([
    "v1.2.3",
    "1.2.3-beta",
    "1.2.3-beta.01",
    "1.2.3-beta.1.2",
    "1.2.3-1.0",
    "1.2.3-beta.x",
    "1.2.3-beta.1+build",
    "1.2.3-beta.9007199254740992",
  ])("rejects %j", (version) => {
    expect(isReleaseVersion(version)).toBe(false);
  });
});

describe("isPrerelease", () => {
  it("distinguishes prereleases from stable versions", () => {
    expect(isPrerelease("1.2.3-beta.0")).toBe(true);
    expect(isPrerelease("1.2.3")).toBe(false);
  });
});

describe("bumpVersion", () => {
  it("increments the selected component and resets lower components", () => {
    expect(bumpVersion("1.2.3", "major")).toBe("2.0.0");
    expect(bumpVersion("1.2.3", "minor")).toBe("1.3.0");
    expect(bumpVersion("1.2.3", "patch")).toBe("1.2.4");
    expect(bumpVersion("0.0.0", "patch")).toBe("0.0.1");
  });

  it.each([
    "v1.2.3",
    "1.2",
    "01.2.3",
    "1.2.3-beta.1",
    "1.2.3+build",
    "1.2.3\n",
    "9007199254740992.0.0",
  ])("rejects invalid version %j", (version) => {
    expect(() => bumpVersion(version, "patch")).toThrow(/version/i);
  });

  it("rejects increments beyond the safe integer range", () => {
    expect(() => bumpVersion("9007199254740991.0.0", "major")).toThrow(/version/i);
    expect(() => bumpVersion("1.9007199254740991.0", "minor")).toThrow(/version/i);
    expect(() => bumpVersion("1.2.9007199254740991", "patch")).toThrow(/version/i);
  });
});

describe("latestVersion", () => {
  it("selects the highest SemVer regardless of tag or lexical order", () => {
    expect(latestVersion(["v1.9.0", "v1.10.0", "v1.2.0"], "v")).toBe("1.10.0");
  });

  it("uses only canonical stable tags matching the prefix", () => {
    expect(
      latestVersion(
        [
          "v1.2.3",
          "v99",
          "v99.99",
          "v9.0.0-beta.1",
          "v9.0.0+build",
          "v01.0.0",
          "other-9.0.0",
          "v9.0.0\n",
          "v9007199254740992.0.0",
        ],
        "v",
      ),
    ).toBe("1.2.3");
  });

  it("supports custom and empty prefixes", () => {
    expect(latestVersion(["app/1.2.3", "v9.0.0"], "app/")).toBe("1.2.3");
    expect(latestVersion(["1.2.3", "v9.0.0"], "")).toBe("1.2.3");
  });

  it.each([{ tags: [] }, { tags: ["other", "v1.0.0-rc.1"] }])(
    "starts from 0.0.0 when no tags match: %j",
    ({ tags }) => {
      expect(latestVersion(tags, "v")).toBe("0.0.0");
    },
  );
});

describe("nextVersion", () => {
  it("bumps the latest stable tag without a prerelease identifier", () => {
    expect(nextVersion(["v1.2.3", "v1.3.0-beta.0"], "v", "minor", undefined)).toEqual({
      previousVersion: "1.2.3",
      version: "1.3.0",
    });
  });

  it.each([
    { tags: ["v1.2.3"], id: "beta", version: "1.3.0-beta.0", previous: "1.2.3" },
    {
      tags: ["v1.2.3", "v1.3.0-beta.0", "v1.3.0-beta.1"],
      id: "beta",
      version: "1.3.0-beta.2",
      previous: "1.3.0-beta.1",
    },
    {
      tags: ["v1.2.3", "v1.3.0-beta.9", "v1.3.0-beta.10"],
      id: "beta",
      version: "1.3.0-beta.11",
      previous: "1.3.0-beta.10",
    },
    {
      tags: ["v1.2.3", "v1.3.0-beta.1"],
      id: "rc",
      version: "1.3.0-rc.0",
      previous: "1.3.0-beta.1",
    },
    {
      tags: ["v1.2.3", "v1.3.0-beta.1", "v1.3.0-rc.0"],
      id: "beta",
      version: "1.3.0-beta.2",
      previous: "1.3.0-beta.1",
    },
    {
      tags: ["v1.2.3", "v2.0.0-beta.4", "other1.3.0-beta.7", "v1.4.0-beta.3"],
      id: "beta",
      version: "1.3.0-beta.0",
      previous: "1.2.3",
    },
    { tags: [], id: "alpha", version: "0.1.0-alpha.0", previous: "0.0.0" },
  ])("numbers $version from existing tags", ({ tags, id, version, previous }) => {
    expect(nextVersion(tags, "v", "minor", id)).toEqual({ previousVersion: previous, version });
  });

  it.each(["", "beta.1", "1", "beta_1", "beta+1", "ベータ"])(
    "rejects the prerelease identifier %j",
    (id) => {
      expect(() => nextVersion(["v1.2.3"], "v", "minor", id)).toThrow(/prerelease identifier/i);
    },
  );

  it("rejects prerelease numbers beyond the safe integer range", () => {
    expect(() =>
      nextVersion(["v1.2.3", "v1.3.0-beta.9007199254740990"], "v", "minor", "beta"),
    ).toThrow(/version/i);
  });
});

describe("previousReleaseTag", () => {
  const tags = ["v1.2.3", "v1.3.0-beta.0", "v1.3.0-rc.0", "v1.3.0", "v2.0.0-beta.0", "x1.2.9"];

  it("compares a stable release with the previous stable release", () => {
    expect(previousReleaseTag(tags, "v", "1.3.0")).toBe("v1.2.3");
    expect(previousReleaseTag(tags, "v", "2.0.0")).toBe("v1.3.0");
  });

  it("compares a prerelease with the previous tag in SemVer order", () => {
    expect(previousReleaseTag(tags, "v", "1.3.0-rc.1")).toBe("v1.3.0-rc.0");
    expect(previousReleaseTag(tags, "v", "1.3.0-beta.0")).toBe("v1.2.3");
  });

  it("returns undefined without an earlier release", () => {
    expect(previousReleaseTag(tags, "v", "1.2.3")).toBeUndefined();
    expect(previousReleaseTag([], "", "0.1.0-alpha.0")).toBeUndefined();
  });
});
