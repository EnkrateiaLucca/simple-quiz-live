// Turns a markdown quiz into { title, questions, errors }. Format: see PLAN.md.
export function parseQuiz(markdown, fallbackTitle = 'Quiz') {
  const lines = markdown.replace(/^﻿/, '').split(/\r\n|\r|\n/);
  let title = fallbackTitle;
  const blocks = [];
  let block = null;

  lines.forEach((raw, i) => {
    const line = raw.trim();
    let m;
    if ((m = line.match(/^##\s+(.+)$/))) {
      block = { text: m[1].trim(), line: i + 1, options: [], answer: null };
      blocks.push(block);
    } else if ((m = line.match(/^#\s+(.+)$/))) {
      if (!block) title = m[1].trim();
    } else if (!block) {
      // Text before the first question is ignored.
    } else if ((m = line.match(/^[-*]\s+\[([ xX])\]\s+(.+)$/))) {
      block.options.push({ text: m[2].trim(), correct: m[1] !== ' ' });
    } else if ((m = line.match(/^answer:\s*(.*)$/i))) {
      block.answer = m[1].trim();
    }
  });

  const questions = [];
  const errors = [];

  blocks.forEach((b, i) => {
    const where = `Question ${i + 1} (line ${b.line})`;
    if (b.options.length) {
      const correct = b.options.filter((o) => o.correct);
      if (b.options.length < 2) {
        errors.push(`${where}: multiple choice needs at least two options.`);
      } else if (correct.length !== 1) {
        errors.push(`${where}: mark exactly one option with [x] (found ${correct.length}).`);
      } else {
        questions.push({ type: 'mc', text: b.text, options: b.options.map((o) => o.text), answer: correct[0].text });
      }
    } else if (b.answer === null) {
      errors.push(`${where}: add options (- [ ] / - [x]) or an "Answer:" line.`);
    } else if (!b.answer) {
      errors.push(`${where}: the "Answer:" line is empty.`);
    } else if (/^(true|false)$/i.test(b.answer)) {
      questions.push({ type: 'tf', text: b.text, answer: b.answer.toLowerCase() === 'true' ? 'True' : 'False' });
    } else {
      questions.push({ type: 'open', text: b.text, answer: b.answer });
    }
  });

  if (!blocks.length) errors.push('No questions found. Start each question with "## ".');

  return { title, questions, errors };
}
