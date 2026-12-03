import assert from "node:assert/strict";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { gitIn, makeWorkspace, run } from "./fixture.mjs";

// pr:N 대상. gh는 PR 정보를 JSON으로 돌려주는 가짜로 바꾼다(네트워크 없음). 픽스처 레포에는 origin 원격이 없어 PR head를 가져오는 fetch는 늘 실패한다
let fx;
let stubDir;
before(() => {
  fx = makeWorkspace();
  gitIn(fx.repo, "update-ref", "refs/remotes/origin/main", "main");
  stubDir = join(fx.ws, "stub-bin");
  mkdirSync(stubDir, { recursive: true });
  writeFileSync(join(stubDir, "gh"), "#!/bin/sh\ncat \"$FAKE_GH_JSON\"\n");
  chmodSync(join(stubDir, "gh"), 0o755);
});
after(() => fx.cleanup());

function preparePr(headRefOid) {
  const json = join(fx.ws, "gh-pr.json");
  writeFileSync(json, JSON.stringify({
    number: 7, title: "feat x", url: "https://example.invalid/pr/7", headRefName: "feat/x", headRefOid,
    baseRefName: "main", state: "OPEN", author: { login: "someone" }, body: "",
  }));
  return run(fx.ws, "prepare.mjs", ["demo", "pr:7", "--no-fetch", "--season", "off"], {
    env: { PATH: `${stubDir}:${process.env.PATH}`, FAKE_GH_JSON: json },
  });
}

test("pr:N: 로컬에 이미 있는 PR head 커밋을 있는 것으로 읽는다(cat-file -e는 성공해도 아무것도 찍지 않음)", () => {
  const head = gitIn(fx.repo, "rev-parse", "feat/x");
  const r = preparePr(head);
  assert.equal(r.code, 0, r.err);
  const ctx = JSON.parse(readFileSync(join(fx.ws, r.out.match(/^RUN_DIR=(.+)$/m)[1], "context.json"), "utf8"));
  assert.equal(ctx.target.sha, head);
  assert.equal(ctx.target.pr.number, 7);
  assert.equal(ctx.base.ref, "origin/main");
});

test("pr:N: 가져오지 못한 PR head 커밋이면 멈춘다", () => {
  const r = preparePr("0123456789abcdef0123456789abcdef01234567");
  assert.notEqual(r.code, 0);
  assert.match(r.err + r.out, /PR head 커밋을 가져오지 못함/);
});
