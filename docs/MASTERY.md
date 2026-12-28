# How understanding is judged

The principle: measure how deeply someone understands and retains knowledge, not how many questions they get right.
The code is `server/learn/mastery.ts`; the tests that protect it are in `tests/unit.test.ts`.

## What one answer can prove
| Answer | Most it can prove |
|---|---|
| Multiple choice, right | Recognises |
| Written, Recall or Meaning level | Recalls |
| Wording copied from the book | Recalls |
| Marked by the built-in engine (no AI) | Recalls |
| Written, Explain or Teach level | Understands |
| Written, Apply, Analyse, Question or Scenario level | Applies |
| Two or more hints, answer revealed, a guess on multiple choice, or uncertain marking | Nothing (practice) |

## Retention
Days between the first and latest proof of understanding, with no misunderstanding in between. **Retained** needs 7 days or more. A misunderstanding resets it.
A hundred right multiple-choice answers therefore never produce "Understands", and a perfect first day never produces "Retained".

## Marking
1. The AI gives a verdict on each key idea (shown, partial, missing, wrong) and cites the learner's own sentences. A verdict without real evidence is thrown away.
2. The code, not the AI, calculates the score from the weights: correctness 40, ideas covered 25, reasoning 20, clarity 10, application 5 (editable). Parts a question does not ask for are left out.
3. If the learner contradicts the book but may be right, that idea is not counted and the book gets a note.
4. "I disagree" asks a second examiner who is not told the first mark. A mark can never go down. If the two disagree, the kinder mark stands but proves nothing until another answer confirms it.

## Completeness
Every passage must end in a concept or be listed with a reason (link, label, page furniture). Statements the AI misses are asked for again, and then kept by a safety net.
This guarantees no passage is silently dropped. It cannot guarantee that every fine shade of meaning inside a passage became its own concept.

## Revision
FSRS (the open-source `ts-fsrs` library): wrong shortens the gap; success lengthens it; hints and guesses count as hard. Replaceable in `server/learn/schedule.ts`.
