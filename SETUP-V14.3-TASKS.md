# KAI-TEQ app V14.3: edit tasks and plan them for My Day

## What's new
- **Edit any task.** Click a task's title (or the pencil) on the Tasks board, a project or product board, or My Day. The same form as "Add task" opens, filled in: change the title, link, assignee, due date, type, status and details. If you hand the task to someone new, it offers to email them, as before.
- **Change the due date** in that form (clear the date box to remove it).
- **Plan a task for My Day or This week.** In the form ("Show on My Day"), from the small "Plan…" menu at the bottom of each card on the Tasks board, or with the sun / calendar icons on each My Day row.
  - My Day → the task shows under **Today** on My Day.
  - This week → the task shows under **This week** on My Day (this section was called "Next 7 days").
  - Tasks that are due today or in the next 7 days still show there as before.
  - A planned task stays planned until you finish it or take it off. Planned tasks get a small amber "My Day" / "This week" tag on the boards.

## Files to upload (GitHub repo kaiteq-app)
| File in this folder | Put it at |
|---|---|
| src/App.jsx | src/App.jsx (replace) |
| src/index.css | src/index.css (replace) |
| SETUP-V14.3-TASKS.md | SETUP-V14.3-TASKS.md (new, repo root) |

src/App.jsx already includes the V14.2 repeating-meetings changes. If V14.2 isn't on GitHub yet, upload those files too (kaiteq-app-v14.2-meetings folder), or the build will fail on the missing imports.

## Database
Nothing to run. Planning is saved on the task record itself (fields myDay and myDayAt), which already syncs.

## Edge functions
No changes.
