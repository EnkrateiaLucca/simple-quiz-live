# Simple Quiz Live

Turn a markdown file of questions and answers into an interactive quiz. Plain HTML, CSS and JavaScript, with no build step.

**Live app:** https://simple-quiz-live.vercel.app

## Features

- Upload a `.md` file (file picker or drag and drop)
- Multiple choice, true/false and open-ended (self-graded) questions
- Score ring, per-question review, retake, and CSV export
- Settings: light/dark/system theme, shuffle questions and options, instant feedback, timer
- QR code to open the app on your phone

## File format

```markdown
# Quiz title (optional)

## Multiple choice question?
- [ ] Wrong option
- [x] Correct option

## A true/false statement.
Answer: false

## An open-ended question?
Answer: The model answer you grade yourself against.
```

See `sample-quiz.md` for a full example.

## Run locally

```bash
python3 -m http.server 8000   # then open http://localhost:8000
node test-parser.js           # parser checks (Node 22+)
```

ES modules don't load over `file://`, so use a local server.

## Deploy

```bash
vercel deploy --prod
```

`PLAN.md` has the full design plan.
