# Product requirements: Relay boards

## Summary
A deliberately simple tool with two Kanban boards. The team tracks partner companies through a sales pipeline, and running projects (candidate sourcing, data creation) through delivery and payouts. A super admin controls who can open each board and who is the POC for each card.

This replaces an earlier, broader version: tasks, notes, dashboard, My Work and Slack. The team chose simplicity over breadth. That version is archived in `Task Note - backup before boards.tar.gz`.

## Users
- **Super admin.** Runs the workspace: adds people, grants board access, assigns POCs and shapes the columns.
- **Member.** Works the board(s) they've been given: adds cards, drags them through stages and keeps details current.

## Requirements

### Boards
1. There are two boards:
   - **Companies pipeline.** Default columns: Qualified, Meeting set, Cold, NDA signed, Completed.
   - **Current projects.** Default columns: Candidate sourcing, Project started, Dataset prepared, Tasks in progress, Delivered, Completed, Payouts completed.
2. A toggle at the top of the page switches between the boards. Only boards the user can access are shown.
3. **Drag and drop** between columns changes a card's stage. Dropping within a column reorders it. The move is saved straight away, and it's undone with an error message if saving fails.
4. A super admin can **rename, add, reorder and delete columns**. Non-empty columns can't be deleted. This lets the same board serve different kinds of project, such as candidate sourcing or data creation.
5. Search and a POC filter (including *My cards*) are on every board.

### Cards
6. A **company card** has a name, contact person, contact email, website and notes.
7. A **project card** has:
   - project name
   - company name (with suggestions from the pipeline)
   - internal or external
   - payout details
   - description
8. Every card has a **history**: when it was added, every move between stages, edits and POC changes.

### POCs
9. Whoever adds a card becomes its POC. Only a super admin can assign or change POCs, including choosing a different POC when adding a card.
10. Each project can have a **different POC per stage**. The card shows the POC of its current stage, and falls back to the project POC.

### Access (RBAC)
11. The **Users** page (super admin only) lists everyone, with an on/off switch per board. It's also where a super admin adds users, edits them, sets passwords and deactivates or reactivates them.
12. Access to a board means **full edit** on that board: add, edit, move and delete cards. (The team chose this over separate view and edit levels.)
13. Members without access to a board get a 404 for it. Members with no boards see a "no access yet" screen.
14. All rules are enforced on the server.

## Decisions and assumptions
- **Super admin** is the existing Admin role. There are only two roles: Super admin and Member.
- **Company name on a project** is free text with suggestions, rather than a hard link to a pipeline card. Projects can exist for companies that aren't in the pipeline, and internal projects can have no company. Suggestions are only shown to people who can see the pipeline.
- **Cards are hard-deleted**, after a confirmation prompt. History is deleted with the card.
- **Users are never deleted**, only deactivated, so card history stays intact. Deactivated users can't sign in and don't appear in POC pickers.
- **Demo data protection:** the seed refuses to run once any real (non-demo) user exists.

## Out of scope (possible next steps)
- Comments and attachments on cards.
- Notifications when you're made POC or a card reaches your stage, by email or Slack.
- Due dates or "days in stage" indicators on cards.
- Email invites and password-reset emails.
- More than two boards, or a board per project type.
