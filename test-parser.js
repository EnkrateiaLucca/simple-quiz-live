// Run with: node test-parser.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseQuiz } from './parser.js';

// Plan example: one question of each type.
const example = parseQuiz(`# JavaScript Basics

## What is 2 + 2?
- [ ] 3
- [x] 4
- [ ] 5

## The sky is green.
Answer: FALSE

## Explain closures in JS.
Answer: A function that keeps access to its outer scope.
`);
assert.deepEqual(example, {
  title: 'JavaScript Basics',
  errors: [],
  questions: [
    { type: 'mc', text: 'What is 2 + 2?', options: ['3', '4', '5'], answer: '4' },
    { type: 'tf', text: 'The sky is green.', answer: 'False' },
    { type: 'open', text: 'Explain closures in JS.', answer: 'A function that keeps access to its outer scope.' },
  ],
});

// Sample file parses cleanly and covers all three types.
const sample = parseQuiz(readFileSync(new URL('./sample-quiz.md', import.meta.url), 'utf8'));
assert.deepEqual(sample.errors, []);
assert.deepEqual(new Set(sample.questions.map((q) => q.type)), new Set(['mc', 'tf', 'open']));

// Title falls back; CRLF line endings work.
const crlf = parseQuiz('## Q?\r\nAnswer: true\r\n', 'my-file');
assert.equal(crlf.title, 'my-file');
assert.equal(crlf.questions[0].answer, 'True');

// Error cases, with question and line numbers.
assert.deepEqual(parseQuiz('just some text').errors, ['No questions found. Start each question with "## ".']);
assert.match(parseQuiz('## Q\n- [ ] a\n- [ ] b').errors[0], /Question 1 \(line 1\).*found 0/);
assert.match(parseQuiz('## Q\n- [x] a\n- [x] b').errors[0], /found 2/);
assert.match(parseQuiz('## Q\n- [x] a').errors[0], /at least two options/);
assert.match(parseQuiz('## A\nAnswer: x\n\n## B\nnothing').errors[0], /Question 2 \(line 4\).*Answer:/);
assert.match(parseQuiz('## Q\nAnswer:').errors[0], /empty/);

console.log('parser: all checks passed');
