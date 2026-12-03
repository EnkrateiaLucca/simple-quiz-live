# Quiz App: Plan

## Goal

A static web app that turns a markdown file of questions and answers into an interactive quiz. The user uploads the file, takes the quiz, sees a score, and exports the results as CSV. No backend, no build step, no dependencies.

## Tech stack

- Plain HTML, CSS and JavaScript (ES modules)
- Settings persist in `localStorage`
- Runs locally with any static server: `python3 -m http.server` or `npx serve`
- ES modules do not load over `file://`, so double-clicking `index.html` will not work
- Optional deployment: `vercel` from the project folder (static site, no `vercel.json` needed)

## File structure

```
index.html        # all three screens + settings dialog
style.css         # theme tokens, layout
app.js            # state, screen rendering, timer, CSV export
parser.js         # parseQuiz(markdown) -> { title, questions } (pure function)
test-parser.js    # assert-based check: `node test-parser.js` (Node 22+)
sample-quiz.md    # example file covering all three question types
```

## Markdown format

```markdown
# JavaScript Basics

## What is 2 + 2?
- [ ] 3
- [x] 4
- [ ] 5

## The sky is green.
Answer: false

## Explain closures in JS.
Answer: A function that keeps access to its outer scope.
```

Parsing rules:

| Element | Rule |
|---|---|
| `# Title` | Optional, first line. Defaults to the file name. |
| `## ...` | Starts a new question. Heading text is the question. |
| `- [ ]` / `- [x]` | Options. Block becomes **multiple choice**. Exactly one `[x]` required. |
| `Answer: true` / `Answer: false` | Block becomes **true/false** (case-insensitive). |
| `Answer: <anything else>` | Block becomes **open-ended**. Text is the model answer. |
| Blank lines, other text | Ignored. |

Errors the parser reports, with the question number and line number:

- No questions found
- Question has neither options nor an `Answer:` line
- Multiple-choice question has zero or more than one `[x]`
- Multiple-choice question has fewer than two options

The home screen shows these errors and does not start the quiz.

## Screens

All screens live in `index.html` as `<section>` elements. The app shows one at a time.

### 1. Home

- Title and a short description of the format, with a link to download `sample-quiz.md`
- File picker (`<input type="file" accept=".md,.markdown,.txt">`) plus drag-and-drop on the same area
- Parse errors appear below the drop zone
- After a successful parse, show the quiz title and question count, then a **Start** button

### 2. Quiz

- Progress indicator: "Question 3 of 10" and a progress bar
- Timer display, when the timer is on
- Question text and an input that matches its type:
  - **Multiple choice:** radio buttons
  - **True/false:** two radio buttons
  - **Open-ended:** `<textarea>`
- **Submit** button, disabled until the user gives an answer
- Open-ended flow: on submit, reveal the model answer next to the user's answer, then show **I got it right** / **I got it wrong**. This self-grade step happens on every open-ended question, whatever the instant feedback setting.
- Multiple choice and true/false with instant feedback on: show correct/incorrect and the correct answer, then **Next**
- Multiple choice and true/false with instant feedback off: submit goes straight to the next question
- No back button. Answers lock on submit.

### 3. Results

- Score as `7 / 10 (70%)`
- Per-question review list: question, user answer, correct answer, ✓/✗
- Buttons:
  - **Retake quiz**: same questions, reshuffled if shuffle is on
  - **New quiz**: back to Home, clears the loaded quiz
  - **Export CSV**

### Settings dialog

A native `<dialog>`, opened from a gear button in the header and available on every screen.

| Setting | Default | Notes |
|---|---|---|
| Theme | System | Light / Dark / System |
| Shuffle questions | Off | Applied when a quiz starts or restarts |
| Shuffle options | Off | Multiple choice only |
| Instant feedback | On | Multiple choice and true/false only |
| Timer (minutes) | 0 | 0 = off. Whole-quiz countdown. |

Changes to shuffle and timer apply from the next start. Theme applies at once.

## State

One plain object in `app.js`:

```js
const state = {
  quiz: null,        // { title, questions: [{ type, text, options?, answer }] }
  items: [],         // questions for this run, shuffled if enabled
  current: 0,
  phase: 'answer',   // 'answer' | 'review' | 'grade'
  responses: [],     // { given, correct: true | false }, null while unanswered
  deadline: null,    // timestamp when the timer ends
  settings: {},      // loaded from / saved to localStorage
};
```

Each screen has one `render*()` function that reads `state`. Event handlers update `state`, then call the render function.

## Timer

- On start, set `deadline = Date.now() + minutes * 60_000`
- A `setInterval` of 1 second updates the display from `deadline - Date.now()`, which avoids drift
- When time runs out, mark every unanswered question as incorrect with the answer `(no answer)` and go to Results

## Scoring

- Multiple choice and true/false: graded automatically
- Open-ended: graded by the user's self-grade click
- Score = correct / total. Unanswered questions count as incorrect.

## CSV export

- Columns: `number, type, question, your_answer, correct_answer, result`
- Wrap every field in double quotes and escape `"` as `""`, which handles commas and newlines
- Prefix fields that start with `=`, `+`, `-` or `@` with `'` to block spreadsheet formula injection
- Download with `Blob` + `URL.createObjectURL` + a temporary `<a download>`
- File name: `<quiz-title>-results-YYYY-MM-DD.csv`

## Theming

- Colors are CSS custom properties on `:root`
- `[data-theme="dark"]` and `[data-theme="light"]` on `<html>` override them
- "System" removes the attribute and falls back to `@media (prefers-color-scheme: dark)`
- Set the saved theme in an inline `<script>` in `<head>` to avoid a flash of the wrong theme

## Security and accessibility

- Render all text from the uploaded file with `textContent`, never `innerHTML`. The file is untrusted input.
- Real `<label>`s for every input, visible focus styles, and keyboard support (Enter submits)
- Use `aria-live="polite"` on the feedback area so screen readers announce correct/incorrect
- Color is never the only signal: pair it with ✓/✗ and text

## Build order

Each step ends with something you can try in the browser.

1. **Parser + test.** Write `parser.js`, `sample-quiz.md` and `test-parser.js`. Check: `node test-parser.js` passes, including the error cases.
2. **Home screen.** Upload, drag-and-drop, parse, show errors or the quiz summary. Check: the sample file loads, and a broken file shows a line-numbered error.
3. **Quiz screen.** Render all three types, submit flow, open-ended self-grade. Check: you can answer every sample question.
4. **Results screen.** Score, review list, retake, new quiz. Check: the score matches your answers, and retake restarts cleanly.
5. **CSV export.** Check: the file opens in Excel/Numbers with correct columns, including a question that contains a comma and quotes.
6. **Settings.** Dialog, `localStorage`, theme, shuffle, instant feedback, timer. Check: settings survive a reload, and the timer expiry lands on Results.
7. **Polish + deploy.** Mobile layout check at 375px width, then `vercel`. Check: the deployed URL works end to end.

## Out of scope

- Accounts, server storage or score history
- LLM grading for open-ended answers
- Multiple-select questions (more than one correct option)
- Images, code blocks or rich markdown inside questions
- Going back to previous questions
- Per-question explanations, a likely next feature (`Explanation:` line, shown with instant feedback)
