export const engine = 'mini-engine.js';

export function validate(data) {
  const errs = [];
  const steps = data.stage && data.stage.steps;
  if (!Array.isArray(steps) || steps.length === 0) errs.push('stage.steps: 단계를 1개 이상 적어요.');
  else steps.forEach((s, i) => { if (!s || typeof s.title !== 'string' || !s.title) errs.push(`stage.steps[${i}].title: 제목을 적어요.`); });
  return errs;
}

export function scenesOf(data) {
  return data.stage.steps.map((s, i) => {
    const o = { id: `scene-${i + 1}`, title: s.title };
    if (s.covers) o.covers = s.covers;
    if (s.branch) o.branch = s.branch;
    return o;
  });
}

export function stageHtml(data, viz) {
  const items = data.stage.steps
    .map((s, i) => (s.branch ? '' : `<li id="scene-${i + 1}"><button type="button" class="btn" data-n="${i + 1}">${viz.esc(s.title)}</button><p>${viz.md(s.text, { terms: data.terms })}</p></li>`))
    .join('');
  return `<section class="panel"><h2>단계</h2><ol class="steps" id="fx-steps">${items}</ol></section>`;
}
