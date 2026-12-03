import { extractIds, headings, maskLines, sectionEnd } from "./md.mjs";

const STORY = /^User Story\s+(\d+)\b\s*[-–—:]?\s*(.*?)\s*(?:\(Priority:\s*(P\d+)\s*\))?$/;
const ITEM = (tag) => new RegExp(`^\\s*[-*]\\s+\\*\\*${tag}-(\\d+)\\*\\*`);

function listItems(lines, tag) {
  const start = ITEM(tag);
  const items = [];
  lines.forEach((line, i) => {
    const m = start.exec(line);
    if (m) {
      items.push({ n: Number(m[1]), id: `${tag}-${m[1]}`, line: i + 1, text: line });
      return;
    }
    const last = items[items.length - 1];
    if (last && last.end === undefined) {
      if (/^\s+\S/.test(line) && !/^\s*[-*]\s+\*\*[A-Z]+-\d+\*\*/.test(line)) last.text += `\n${line}`;
      else last.end = i;
    }
  });
  return items;
}

const STORY_TAG = /\[((?:US\d+)(?:\s*[,·]\s*US\d+)*|공통)\]/g;

export function storyTags(text) {
  const stories = new Set();
  let common = false;
  for (const m of text.matchAll(STORY_TAG)) {
    if (m[1] === "공통") common = true;
    else for (const n of m[1].matchAll(/US(\d+)/g)) stories.add(Number(n[1]));
  }
  return { stories: [...stories].sort((a, b) => a - b), common };
}

export function parseSpec(text) {
  const lines = maskLines(text);
  const heads = headings(lines);
  const stories = [];
  heads.forEach((h, i) => {
    const m = h.level === 3 && STORY.exec(h.text);
    if (!m) return;
    const end = sectionEnd(heads, i, lines.length);
    const body = lines.slice(h.line, end);
    const at = body.findIndex((l) => /\*\*Acceptance Scenarios\*\*/.test(l));
    const numbered = at < 0 ? [] : body.slice(at + 1).filter((l) => /^\s*\d+\.\s+\S/.test(l));
    stories.push({
      n: Number(m[1]),
      title: m[2],
      priority: m[3] || null,
      line: h.line,
      text: [h.text, ...body].join("\n"),
      why: body.some((l) => /\*\*Why this priority\*\*/.test(l)),
      independentTest: body.some((l) => /\*\*Independent Test\*\*/.test(l)),
      scenarios: numbered.length,
      looseScenarios: numbered.filter((l) => !(/Given/.test(l) && /When/.test(l) && /Then/.test(l))).length,
    });
  });
  const clarify = [];
  lines.forEach((line, i) => {
    for (const _ of line.matchAll(/\[NEEDS CLARIFICATION/g)) clarify.push(i + 1);
  });
  return { lines, heads, stories, frs: listItems(lines, "FR"), scs: listItems(lines, "SC"), clarify };
}

const TASK = /^T(\d{3,})((?: \[P\])?)(?: \[US(\d+)\])? (\S.*)$/;
const PATHLIKE = /`[^`]+`|[\w.-]+\/[\w./-]+|\b[\w-]+\.[A-Za-z]{1,6}\b/;

export function parseTasks(text) {
  const lines = maskLines(text);
  const heads = headings(lines).filter((h) => h.level === 2);
  const phaseAt = (line) => {
    const h = [...heads].reverse().find((x) => x.line < line);
    if (!h || !/^Phase\b/i.test(h.text)) return null;
    const story = /User Story\s*(\d+)/i.exec(h.text) || /\bUS\s*-?(\d+)\b/.exec(h.text);
    const shared = /Setup|Foundational|Polish|Cross-Cutting/i.test(h.text);
    return { title: h.text, story: story ? Number(story[1]) : null, shared: !story && shared };
  };
  const tasks = [];
  const malformed = [];
  lines.forEach((line, i) => {
    const box = /^- \[[ xX]\] (.*)$/.exec(line);
    if (!box) return;
    const m = TASK.exec(box[1]);
    if (!m) {
      malformed.push({ line: i + 1, text: line });
      return;
    }
    tasks.push({
      id: `T${m[1]}`,
      n: Number(m[1]),
      parallel: Boolean(m[2]),
      story: m[3] ? Number(m[3]) : null,
      text: m[4],
      line: i + 1,
      phase: phaseAt(i + 1),
      hasPath: PATHLIKE.test(m[4]),
    });
  });
  return { lines, tasks, malformed };
}

export const frCitations = (text) => extractIds(maskLines(text).join("\n"), ["FR-"]);
