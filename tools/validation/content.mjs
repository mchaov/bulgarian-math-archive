import { verifyMath } from './math.mjs';

export function check(value, context) {
  if (!value) throw Error(context);
}

export function unique(items, label, key = x => x.id) {
  const values = new Map();
  for (const item of items) {
    const id = key(item);
    check(!values.has(id), 'Duplicate ' + label + ' ' + id);
    values.set(id, item);
  }
  return values;
}

export function presentation(p, assets, used) {
  const images = new Map();
  for (const i of p.images) {
    const asset = assets.get(i.assetId);
    check(asset?.usage === 'published' && asset.width === i.width && asset.height === i.height,
      'Unknown image or mismatched dimensions ' + i.assetId);
    used.add(i.assetId);
    if (p.solutionSteps) check(!images.has(i.assetId), 'Ambiguous image association');
    images.set(i.assetId,i.role);
  }
  verifyMath(p.statement);
  verifyMath(p.answer);
  const steps = p.solution?.split(/\r?\n(?:[ \t]*\r?\n)+/) ?? [];
  steps.forEach(verifyMath);
  check(steps.length || !p.images.some(i => i.role === 'solution'), 'Solution image has no solution');
  const assigned = new Set();
  for (const {step, images: names} of unique(p.solutionSteps ?? [],'solution step',item => item.step).values()) {
    check(step <= steps.length, 'Solution step out of range');
    for (const name of names) {
      check(images.get(name) === 'solution' && !assigned.has(name), 'Invalid step image ' + name);
      assigned.add(name);
    }
  }
  if (p.responseType === 'marking') check(p.images.some(i => i.role === 'question'), 'Missing marking diagram');
  const options = unique(p.choices ?? [],'choice label',opt => opt.label);
  for (const opt of options.values()) {
    check(!/\\[()[\]]/.test(opt.label), 'Choice labels must be literal');
    if (opt.text) verifyMath(opt.text);
    if (opt.image) check(images.get(opt.image) === 'choice', 'Unknown illustrated choice ' + opt.image);
  }
  for (const [file, role] of images) if (role === 'choice') {
    check(p.choices?.some(c => c.image === file), 'Orphan choice picture ' + file);
  }
  if (p.responseType === 'choice') {
    check((p.acceptedChoices ?? [p.correctChoice]).every(label => options.has(label)), 'Unknown accepted choice');
  }
}

export const NO_ANSWER = 'No answer available';

// Check the effective presentation. A repeat can have its own grading evidence.
export function checkAnswerAvailability(a, content) {
  const missing = a.answerBasis === 'best-effort' && a.solutionBasis === 'unavailable';
  check((content.answer === NO_ANSWER) === missing, 'Unavailable answer marker mismatch');
  if (!missing) return;
  check(['written', 'drawing', 'marking'].includes(content.responseType) && content.statement?.trim(),
    'Unavailable answer requires a complete non-choice statement');
  check(!['choices','correctChoice','acceptedChoices','solution','solutionSteps'].some(k => k in content) &&
    !content.images?.some(i => ['answer','choice','solution'].includes(i.role)),
    'Unavailable answer cannot include grading content');
  check(a.citations.every(c => c.roles.every(role => role === 'question')),
    'Unavailable answer cannot claim grading evidence');
}

export function evidence(a, content) {
  const roles = new Set(a.citations.flatMap(c => c.roles));
  check(roles.has('question'), 'Missing question evidence');
  check(roles.has('key') === (a.answerBasis === 'official-key'), 'Key evidence mismatch');
  check(roles.has('solution') === (a.solutionBasis === 'official-solution'), 'Solution evidence mismatch');
  check(!roles.has('correction') || roles.has('key'), 'Missing corrected key');
  checkAnswerAvailability(a, content);
  check(a.answerBasis === 'official-key' || a.answerBasis === a.solutionBasis || content.answer === NO_ANSWER,
    'Inconsistent grading basis');
  check((a.solutionBasis === 'unavailable') === !content.solution, 'Solution availability mismatch');
}

// Reordering a choice changes the label. An explicitly conflicting key stands on its own.
export function reordered(primary, repeat, original, alternate) {
  const answer = original.choices?.find(c => c.label === original.correctChoice);
  if (!answer || !alternate?.choices) return;
  const accepted = alternate.acceptedChoices ?? [alternate.correctChoice];
  const matches = alternate.choices.filter(c => c.text === answer.text && c.image === answer.image);
  let valid = !matches.length || matches.some(c => accepted.includes(c.label));
  if (answer.text === 'друг отговор' && !answer.image) {
    const result = alternate.answer.replace(/\.$/, '');
    const option = alternate.choices.find(c => c.text === result && !c.image);
    if (option && !original.choices.some(c => c.text === result)) valid = accepted.includes(option.label);
  }
  check(valid || (primary.answerBasis === 'official-key' && repeat.answerBasis === 'official-key' &&
    primary.paperId !== repeat.paperId && repeat.solutionBasis === 'unavailable'), 'Incorrect reordered choice');
}
