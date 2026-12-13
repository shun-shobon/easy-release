import * as v from "valibot";
import { describe, expect, it, vi } from "vitest";

import { configSchema } from "./config";
import type { ReleaseRepository } from "./definitions";
import { ReleaseService } from "./releases";

const sha = "a".repeat(40);
const release = {
  id: 9,
  tag: "v1.2.3",
  commit: sha,
  draft: true,
  prerelease: false,
  url: "https://github.com/o/r/releases/9",
};
const config = v.parse(configSchema, { packageFiles: [] });

function repository() {
  return {
    listTags: vi.fn<ReleaseRepository["listTags"]>(),
    getBranch: vi.fn<ReleaseRepository["getBranch"]>(),
    getTag: vi.fn<ReleaseRepository["getTag"]>(),
    getAnnotatedTag: vi.fn<ReleaseRepository["getAnnotatedTag"]>(),
    getCommitMessage: vi.fn<ReleaseRepository["getCommitMessage"]>(),
    createCommit: vi.fn<ReleaseRepository["createCommit"]>(),
    listOpenPullRequests: vi.fn<ReleaseRepository["listOpenPullRequests"]>(),
    closePullRequest: vi.fn<ReleaseRepository["closePullRequest"]>(),
    deleteBranch: vi.fn<ReleaseRepository["deleteBranch"]>(),
    createBranch: vi.fn<ReleaseRepository["createBranch"]>(),
    createPullRequest: vi.fn<ReleaseRepository["createPullRequest"]>(),
    listReleases: vi.fn<ReleaseRepository["listReleases"]>(),
    getRelease: vi.fn<ReleaseRepository["getRelease"]>(),
    createTag: vi.fn<ReleaseRepository["createTag"]>(),
    updateTag: vi.fn<ReleaseRepository["updateTag"]>(),
    createDraft: vi.fn<ReleaseRepository["createDraft"]>(),
    listAssets: vi.fn<ReleaseRepository["listAssets"]>(),
    publishRelease: vi.fn<ReleaseRepository["publishRelease"]>(),
  };
}

describe("ReleaseService", () => {
  it("validates the tag and assets before publishing", async () => {
    const repo = repository();
    repo.getRelease.mockResolvedValue(release);
    repo.getTag.mockResolvedValue({ type: "commit", sha });
    repo.listAssets.mockResolvedValue([{ state: "uploaded" }]);
    repo.publishRelease.mockResolvedValue({ ...release, draft: false });

    await expect(
      new ReleaseService(repo).publish({ releaseId: 9, tag: release.tag, commit: sha }),
    ).resolves.toMatchObject({ releaseId: 9 });
    expect(repo.listAssets.mock.invocationCallOrder[0]).toBeLessThan(
      repo.publishRelease.mock.invocationCallOrder[0] ?? 0,
    );
    expect(repo.publishRelease).toHaveBeenCalledWith(9, true);
    expect(repo.getTag).toHaveBeenCalledTimes(1);
    expect(repo.createTag).not.toHaveBeenCalled();
    expect(repo.updateTag).not.toHaveBeenCalled();
  });

  it("publishes a prerelease without marking it latest or moving version tags", async () => {
    const repo = repository();
    const prerelease = { ...release, tag: "v1.3.0-rc.0", prerelease: true };
    repo.getRelease.mockResolvedValue(prerelease);
    repo.getTag.mockResolvedValue({ type: "commit", sha });
    repo.listAssets.mockResolvedValue([]);
    repo.publishRelease.mockResolvedValue({ ...prerelease, draft: false });

    await expect(
      new ReleaseService(repo).publish({
        releaseId: 9,
        tag: prerelease.tag,
        commit: sha,
        versionTags: { prefix: "v" },
      }),
    ).resolves.toMatchObject({ prerelease: true });
    expect(repo.publishRelease).toHaveBeenCalledWith(9, false);
    expect(repo.getTag).toHaveBeenCalledTimes(1);
    expect(repo.createTag).not.toHaveBeenCalled();
    expect(repo.updateTag).not.toHaveBeenCalled();
  });

  it.each(["missing", "commit", "tag"])(
    "updates %s version tags after publishing",
    async (state) => {
      const repo = repository();
      repo.getRelease.mockResolvedValue(release);
      repo.getTag.mockImplementation(async (tag) => {
        if (tag === release.tag) {
          return { type: "commit", sha };
        }

        if (state === "missing") {
          return undefined;
        }

        return { type: state === "tag" ? "tag" : "commit", sha: "old" };
      });
      repo.listAssets.mockResolvedValue([]);
      repo.publishRelease.mockResolvedValue({ ...release, draft: false });

      await new ReleaseService(repo).publish({
        releaseId: 9,
        tag: release.tag,
        commit: sha,
        versionTags: { prefix: "v" },
      });

      const mutation = state === "missing" ? repo.createTag : repo.updateTag;
      expect(mutation.mock.calls).toEqual([
        ["v1", sha],
        ["v1.2", sha],
      ]);
      expect(repo.publishRelease.mock.invocationCallOrder[0]).toBeLessThan(
        mutation.mock.invocationCallOrder[0] ?? 0,
      );
    },
  );

  it("rejects invalid version tags before publishing", async () => {
    const repo = repository();

    await expect(
      new ReleaseService(repo).publish({
        releaseId: 9,
        tag: "v1.2.3-rc",
        commit: sha,
        versionTags: { prefix: "v" },
      }),
    ).rejects.toThrow();

    expect(repo.getRelease).not.toHaveBeenCalled();
    expect(repo.publishRelease).not.toHaveBeenCalled();
  });

  it("does not move tags after a publish failure", async () => {
    const repo = repository();
    repo.getRelease.mockResolvedValue(release);
    repo.getTag.mockResolvedValue({ type: "commit", sha });
    repo.listAssets.mockResolvedValue([]);
    repo.publishRelease.mockRejectedValue(new Error("publish failed"));

    await expect(
      new ReleaseService(repo).publish({
        releaseId: 9,
        tag: release.tag,
        commit: sha,
        versionTags: { prefix: "v" },
      }),
    ).rejects.toThrow("publish failed");

    expect(repo.createTag).not.toHaveBeenCalled();
    expect(repo.updateTag).not.toHaveBeenCalled();
  });

  it.each(["get", "create", "update"])(
    "stops after a version tag %s failure",
    async (operation) => {
      const repo = repository();
      repo.getRelease.mockResolvedValue(release);
      repo.getTag.mockResolvedValueOnce({ type: "commit", sha });
      repo.listAssets.mockResolvedValue([]);
      repo.publishRelease.mockResolvedValue({ ...release, draft: false });
      if (operation === "get") {
        repo.getTag.mockRejectedValueOnce(new Error("tag failed"));
      } else if (operation === "create") {
        repo.createTag.mockRejectedValue(new Error("tag failed"));
      } else {
        repo.getTag.mockResolvedValueOnce({ type: "commit", sha: "old" });
        repo.updateTag.mockRejectedValue(new Error("tag failed"));
      }

      await expect(
        new ReleaseService(repo).publish({
          releaseId: 9,
          tag: release.tag,
          commit: sha,
          versionTags: { prefix: "v" },
        }),
      ).rejects.toThrow("tag failed");

      expect(repo.getTag.mock.calls).toEqual([[release.tag], ["v1"]]);
    },
  );

  it("does not publish with incomplete assets", async () => {
    const repo = repository();
    repo.getRelease.mockResolvedValue(release);
    repo.getTag.mockResolvedValue({ type: "commit", sha });
    repo.listAssets.mockResolvedValue([{ state: "starter" }]);

    await expect(
      new ReleaseService(repo).publish({ releaseId: 9, tag: release.tag, commit: sha }),
    ).rejects.toThrow("uploads");
    expect(repo.publishRelease).not.toHaveBeenCalled();
  });

  it("resolves nested tags and reuses the existing draft", async () => {
    const repo = repository();
    repo.listReleases.mockResolvedValue([release]);
    repo.getTag.mockResolvedValue({ type: "tag", sha: "b".repeat(40) });
    repo.getAnnotatedTag.mockResolvedValue({ type: "commit", sha });

    await expect(new ReleaseService(repo).ensureDraft(config, "1.2.3", sha)).resolves.toMatchObject(
      { releaseId: 9 },
    );
    expect(repo.createTag).not.toHaveBeenCalled();
    expect(repo.createDraft).not.toHaveBeenCalled();
    expect(repo.listTags).not.toHaveBeenCalled();
  });

  it.each([
    { version: "1.3.0", prerelease: false, previousTag: "v1.2.3" },
    { version: "1.3.0-beta.1", prerelease: true, previousTag: "v1.3.0-beta.0" },
    { version: "1.2.3", prerelease: false, previousTag: undefined },
  ])(
    "creates a draft for $version compared with $previousTag",
    async ({ version, prerelease, previousTag }) => {
      const repo = repository();
      const tag = `v${version}`;
      repo.listReleases.mockResolvedValue([]);
      repo.getTag.mockResolvedValue(undefined);
      repo.listTags.mockResolvedValue(["v1.2.3", "v1.3.0-beta.0", "v1.3.0-rc.0", tag]);
      repo.createDraft.mockResolvedValue({ ...release, tag, prerelease });

      await expect(
        new ReleaseService(repo).ensureDraft(config, version, sha),
      ).resolves.toMatchObject({ tag, prerelease });
      expect(repo.createTag).toHaveBeenCalledWith(tag, sha);
      expect(repo.createDraft).toHaveBeenCalledWith({ tag, commit: sha, prerelease, previousTag });
    },
  );

  it("computes the next version from all tags", async () => {
    const repo = repository();
    repo.listTags.mockResolvedValue(["v1.2.3", "v1.3.0-beta.0"]);

    await expect(new ReleaseService(repo).nextVersion("v", "minor", "beta")).resolves.toEqual({
      previousVersion: "1.3.0-beta.0",
      version: "1.3.0-beta.1",
    });
  });
});
