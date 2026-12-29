# Test report and improvement plan (29 Dec 2026)

Tested on the `dev` working tree, including the uncommitted UI changes, against a throwaway local database.
Email, SMS and AI were switched off, so real delivery and real AI output were **not** tested.
"Seen" means reproduced in the running app. "Code" means read in the source, not reproduced.

## Checks

| Check | Result |
|---|---|
| Backend lint and type check | Pass |
| Backend tests | 88 pass, 1 skipped (needs Redis); 95 pass after the fixes below |
| Frontend lint and build | Pass |
| Frontend tests | 21 pass; 28 pass after the fixes below |
| `npm audit`, backend | 14 packages: 2 critical (`mongoose`, `mongodb`), 9 high, 3 moderate |
| `npm audit`, frontend | Could not run: "Invalid package tree" |

## Features used

| Feature | Result |
|---|---|
| Register, password login, email-code login, email verification, logout | Works |
| Generate a workflow (built-in template), create, search, sort, delete | Works, see bugs 2, 3 and 9 |
| Tasks: assign, status, priority, deadline | Works, see bug 1 |
| Task chat, live between two users | Works |
| Meetings: schedule, reject past dates, Join button | Works |
| Notifications, People, Activity | Works, see bugs 10 and 12 |
| Access by someone outside the workflow | Correctly blocked (404) |
| HTML typed into titles and comments | Safely shown as text |
| Phone layout (375 px) | Good, no sideways scrolling |

Not tested on screen: password reset (covered by the backend tests), tablet width, Docker, several servers with Redis.

## Bugs

### Critical and high

**All 8 are fixed**, each with a test that fails without its fix. The rows describe the behaviour before the fix.

| # | Bug | How | Where | Fix |
|---|---|---|---|---|
| 1 | **Unsaved task edits vanish.** When a teammate saves any task, all your unsaved edits on that workflow reset silently. | Seen | `workflow-details.component.ts:631` | Keep edits for cards the user has changed; refresh only the others |
| 2 | **One failed request breaks the workflow list until reload.** Search stops and the dashboard stays on its loading box. | Seen | `workflow-store.service.ts:31` | `catchError` inside the `switchMap`, and reset `loading` |
| 3 | **Only 10 workflows are shown**, with no next page. 18 existed. | Seen | `workflow-store.service.ts:39` | Add paging; the API already supports it |
| 4 | **`?limit=abc` removes the page-size cap.** One admin request crashed the server at the Dockerfile's 160 MB heap. Ordinary users can pull everything they can see. | Seen | `utils/pagination.ts:2-3` | Fall back to defaults when the number is invalid |
| 5 | **Removed people keep receiving live data.** A removed participant still got new comments. A demoted admin still got the admin feed and could join any workflow's room. | Seen | `socket/index.ts:39-54` | On role or participant change, make those sockets leave or disconnect; re-check the role on join |
| 6 | **Several first sign-ups can all become admin.** 6 out of 6 did. | Seen | `auth.service.ts:43` | Choose the admin atomically, or from an environment setting |
| 7 | **The request limit is shared by a whole office.** 300 requests per 15 min per IP. Once reached, session renewal is refused too, and the app treats that as an expired session. | Limit seen, logout from code | `rateLimiter.middleware.ts:21` | Limit by user when signed in; do not sign out on 429 |
| 8 | **The next user briefly sees the previous user's data** after logout and login in the same tab (about 0.3 s locally, longer on slow networks). | Seen | `auth-state.service.ts:55` and the three stores | Clear the stores on logout |

### Medium

| # | Bug | How | Fix |
|---|---|---|---|
| 9 | **(Fixed)** Deleting a workflow, with all its tasks and comments, asks for no confirmation | Seen | Confirm, as meetings already do |
| 10 | **(Fixed)** Filters and search stay active after leaving a page while the controls show "All" or empty. A search also changes the dashboard count. | Seen | Reset on page open, or show the active filter |
| 11 | **(Fixed)** Finishing the last tasks together sent 5 identical "completed" notifications; three quick "Done" clicks sent 3 | Seen | Make the status change conditional in the database and only notify when it changed something |
| 12 | **(Fixed)** "Mark as read" on an email notification always fails with "Notification not found" | Seen | Show the button for in-app items only |
| 13 | **(Fixed)** Opening a deleted workflow shows a blank page; the "not available" message exists but is not used on first load | Seen | Handle the error on the first load (`workflow-details.component.ts:388`) |
| 14 | **(Fixed)** A workflow's status change does not reach other open pages until they reload | Seen | Send a socket event for it |
| 15 | **(Fixed)** A completed workflow stays "completed" after a task is reopened or added | Seen | Reopen it, or block the change |
| 16 | **(Fixed)** Removing or renaming a stage leaves tasks on a stage that no longer exists, and those tasks then cannot be saved (API only) | Seen | Block it, or move the tasks |
| 17 | **(Fixed)** Someone removed from a workflow stays assigned to its tasks | Seen | Unassign on removal |
| 18 | **(Fixed)** Non-admins lose a workflow's whole history once it is deleted | Seen | Store the audience on the log entry |
| 19 | **(Text fixed)** Admins see everyone's private meetings, with Join links | Seen | Intended (an existing test says so); the page now tells admins that they see everyone's |
| 20 | **(Fixed)** Anyone who registers can see every member's email address | Seen | Emails are hidden from non-admins, like phone numbers |
| 21 | SMS can never be sent: it is off by default and nothing can turn it on. Email preferences cannot be changed either. | Code | Add a preferences page and endpoint |

### Low

- **(Fixed)** Dashboard numbers are misleading: "Active workflows" counts loaded rows (maximum 10, any status), activity stops at 20, and "Live system connected" is fixed text.
- **(Fixed)** Opening a workflow keeps the old scroll position, so you land mid-page.
- **(Fixed)** `asha@test` passes the form but the server rejects it with only "Validation failed".
- **(Fixed)** Accepted without warning: duplicate stage names, 1990 deadlines, double-booked meetings, a meeting in the year 9999 (the list does not show the year).
- An access token still works after logout until it expires (up to 15 minutes).
- **(Fixed)** Workflow rows cannot be opened with the keyboard.
- **(Fixed)** Avatar initials are lowercase on the sidebar (`styles.css:148`).

### Missing from the screens

Edit or delete a task, edit a workflow, manage participants, edit a profile, change a password, mark all as read.
The API already supports deleting tasks and editing workflows and participants.

## Second round: every feature used by hand

Done in the browser after bugs 1 to 8 were fixed, as three people (an admin and two members), on a fresh database.
Everything here was seen in the running app. No app code was changed. Email, SMS and AI were off.

**Worked:** sign-up and its field errors, wrong password, password reset (mismatch, success, reused link), email confirmation
(old and new link), emailed-code login, returning to the page you asked for after login, workflow generation (template) and
manual creation, paging, adding and saving tasks, chat, automation rules, scheduling and joining meetings, live alerts, role changes.

### New bugs

| # | Severity | Bug | Where | Fix |
|---|---|---|---|---|
| 22 | High | **(Fixed)** **A search or filter empties other pages** (bug 10, worse than first listed). Search workflows for "zzz", open the dashboard: "No workflows yet" and 0. Come back: still empty, with an empty search box. Activity and Notifications do the same. | `currentQuery` / `querySubject` in the three stores | Reset the filters when a page opens |
| 23 | High | **(Fixed)** **In chat you do not see your own new message.** The list stays at the top. With a long chat the comment box is also below the screen (911 px on a 900 px screen). | `.task-chat-thread` in `workflow-details.component.ts` | Scroll to the newest message; limit the panel to the screen height |
| 24 | High | **(Fixed)** **The status shown is wrong** (bugs 14 and 15). After the last task is done the page still says "Active". After reopening a task it says "Completed". | `workflow-details.component.ts` | Send a socket event on status change; reopen the workflow |
| 25 | Medium | **(Fixed)** The Meetings list is not live. The alert arrives, but the meeting shows only after leaving the page and coming back. | `meetings.component.ts` | Reload on `notification-created` |
| 26 | Medium | **(Fixed)** Leaving a page with unsaved task edits loses them without a warning | `workflow-details.component.ts` | Mark unsaved cards; ask before leaving |
| 27 | Medium | **(Fixed)** No success message anywhere: create, generate, save, delete, schedule. A generated workflow appears below the visible screen, so it looks as if nothing happened. | List, details, meetings | Short message; open the new workflow |
| 28 | Medium | **(Fixed)** Making someone an admin happens on one click of a dropdown, with no question, and is not in the activity log | `users.component.ts` | Confirm and log it |
| 29 | Medium | **(Fixed)** Activity can be searched only by database ID, which is not shown anywhere but the address bar. No match leaves a blank page. | `activity.component.ts` | Search by title; add an empty message |
| 30 | Medium | **(Fixed)** Notifications cannot be clicked to open the workflow, task or meeting | `notifications.component.ts` | Link to the item |
| 31 | Low | **(Fixed)** If a workflow is deleted while you have it open, you are moved to the list with no explanation | `workflow-details.component.ts` | Show a message |
| 32 | Low | **(Fixed)** A title or comment of only spaces is accepted by the form, then fails with just "Validation failed" | Workflow and comment forms | Trim before validating; show the server's field error |
| 33 | Low | **(Fixed)** Wrong labels: "Active workflows" also counted a completed one and stops at 10; hand-made workflows without a description say "AI-generated"; a search with no match says "No workflows yet" | `dashboard.component.ts:20,54`, `workflow-list.component.ts` | Correct the text and use the real total |
| 34 | Low | **(Fixed)** Line breaks in comments and agendas are lost | `styles.css` | `white-space: pre-line` |
| 35 | Low | **(Fixed)** Sign-up says "invite the rest of the team", but there is no invite feature | `register.component.ts` | Change the text, or add invitations |
| 36 | Low | **(Fixed)** Small text issues: missing full stop in "has expired You can request"; sign-in form errors appear twice (form and popup); a past deadline is accepted and never marked overdue | `verify-email.component.ts:56`, auth forms, task form | Text and display fixes |

Also confirmed again: 9 (delete does not ask), 12 (mark email as read fails), 13 (blank page for a missing workflow), no year on meeting dates, no warning for a double booking, no way to edit or delete a task.

### Screen size and layout

Seven signed-in pages were checked at 320, 375, 768, 1024, 1040, 1280, 1920 and 2560 px, plus a phone on its side; sign-in and sign-up at
320, 768 and 1366 px or wider. **No signed-in page scrolls sideways at any of these sizes, and no low-contrast text was found on solid backgrounds.**

| # | Severity | Sizes | Problem | Where | Fix |
|---|---|---|---|---|---|
| S1 | High | **(Fixed)** Over 1024 px | **The sidebar scrolls away with the page.** On long pages the menu is gone, leaving an empty green column, and Logout is at the very bottom (2,928 px down at 1280x720). Even the short pages need scrolling to reach Logout at 1440x900. | `styles.css:52` | `position: sticky; top: 0; height: 100vh; overflow: auto` |
| S2 | High | **(Fixed)** 1280 px and below | Opening a chat jumps about 1,900 px down, below every task. Close does not take you back. | `workflow-details.component.ts` `openConversation` | Show it as an overlay, or return to the card |
| S3 | Medium | All, worst on phones | **(Fixed)** The workflow page is very long: 5 tasks take 3,760 px at 1440 px, because every task is a full edit form | `workflow-details.component.ts` | Compact cards that open for editing |
| S4 | Medium | Over 1024 px | **(Fixed)** Large empty gap above "AI Prompt" on the builder, bigger on narrower laptops | `styles.css:634,783` | `align-content: start` on that form |
| S5 | Medium | Phones | **(Fixed)** People page: emails and long names break in the middle of a word ("meeranair@exa / mple.test") | `styles.css:2374` onwards | Put the role below the name |
| S6 | Medium | Over 640 px | **(Fixed)** The "back to Workflow Builder" link is hidden, although tablets have no sidebar either | `styles.css:1970` | Show it at every size |
| S7 | Medium | Laptop and desktop | **(Fixed)** A page opens at the previous page's scroll position, so you can land in the middle | `app-routing.module.ts` | `scrollPositionRestoration: "enabled"` |
| S8 | Low | Over 1024 px | **(Fixed)** The lightbulb icon in the sidebar tip is cut in half (9 px of 22) | `styles.css:226` | `flex: none` |
| S9 | Low | Over 1024 px | **(Fixed)** Sidebar avatar letter is lowercase ("p" for Priya) | `styles.css:140` | Remove `text-transform: lowercase` |
| S10 | Low | Over 1024 px | **(Fixed)** No unread count in the sidebar; phones and tablets have one | `shell.component.ts` | Reuse the badge |
| S11 | Low | All | **(Fixed)** Invite checkboxes shrink next to long names | `styles.css:2238` | `flex: none` |
| S12 | Low | Tablets | **(Fixed)** "Create manually" is pressed against the Generate button; its headings are larger than other panel headings | `styles.css:771` | Add space; use the normal size |
| S13 | Low | Small phones, short laptops | **(Fixed)** Sign-in fields start below the first screen at 320x568; the sign-up button is below it at 1366x650 | `styles.css` auth rules | Shorten the intro |

## Third round: as an admin

A new workspace with one admin and three members, everyone signed in at the same time. All of these were seen in the running app, except A8 (found in the code). All are fixed, each with a test.

| # | Severity | Bug | Fix |
|---|---|---|---|
| A1 | High | **(Fixed)** Two admins removing each other at the same moment left the workspace with no admin, and no way back | The change is undone if no admin is left |
| A2 | High | **(Fixed)** After a role change, open pages kept the old role: "Admin", role menus and Delete buttons that then failed | The page gets the new role at once, says so and reloads its data |
| A3 | Medium | **(Fixed)** Other people's new, changed or deleted workflows and meetings did not appear live for admins | Admins get those live events too |
| A4 | Medium | **(Fixed)** Nobody was told when an admin deleted their workflow | The members get a notification |
| A5 | Medium | **(Fixed)** Activity Logs and Notifications showed only the newest 20 entries | "Show older" button |
| A6 | Low | **(Fixed)** A workflow owner who is assigned a task got two notifications for it | One is enough |
| A7 | Low | **(Fixed)** You were notified about your own actions | Skipped, except when an automation rule made the change |
| A8 | Low | **(Fixed)** With a filter on, Notifications still added new ones that do not match it | The list is asked again from the server |

Two ideas from this round are built too:

- **Comments notify people.** The task's assignee, its creator and everyone who commented before get an in-app notification, if they can still see the workflow. Until they read it, more comments on that task don't add another. Opening or answering the conversation marks it as read.
- **The workflow list names the owner** of each workflow.

## What will make production slow

Measured with 2,000 users, 20,000 workflows, 200,000 tasks, 300,000 activity rows and 300,000 notifications.
The database was on the same machine, so a hosted one will add network time to every query.

| # | Cause | Measured | Fix |
|---|---|---|---|
| 1 | Deleting a workflow scans every notification | 1,308 ms; **15 ms** with the index | Index `metadata.workflowId` |
| 2 | Admin activity feed and task list read the whole collection | 242 ms and 153 ms. An index alone barely helped (211 and 145 ms) because the total count is the slow part | Index `createdAt` **and** use `estimatedDocumentCount` for unfiltered lists. Queries alone: about 3 ms + 1 ms |
| 3 | A busy user's notifications are sorted in memory | 169 ms; **20 ms** with the index | Index `{ userId: 1, createdAt: -1 }` |
| 4 | Every save makes every viewer reload | 4 requests for the saver, 2 per other viewer: about 22 per save with 10 viewers, so about 13 saves use up one office's limit | Send the changed task in the socket event and update it in place |
| 5 | Password hashing runs in JavaScript on the main thread | 25 logins together: other requests went from 3 ms to 379 ms median, 1,385 ms worst | Native `bcrypt`, which uses a thread pool |
| 6 | Files are sent uncompressed and uncached when Express serves the app (Render setup) | Main file 540 KB; about 127 KB compressed | Compression, and a one-year cache for hashed files. `nginx.conf` sets neither, too |
| 7 | One completed task notifies each member separately | 200 members: 1.4 s, other requests up to 459 ms | Insert in bulk; move to a queue later |
| 8 | The people list is sent whole on each workflow and meetings page | 388 KB for 2,006 users | Search-as-you-type with a limit; send only name and id |
| 9 | Registration, login-code and reset requests wait for the email to send | Code | Send in the background. This also stops timing from revealing which emails have accounts |
| 10 | AI generation has no limit of its own | 60 in a burst accepted | Per-user limit, for cost as much as speed |
| 11 | The events, activity and notifications collections grow forever | Code | Expire processed events and old notifications |
| 12 | Free hosting sleeps: about a minute to wake (from `docs/DEPLOY.md`) | Not measured | Paid instance or an uptime ping before sharing the link |

## Plan

**Phase 1: safe to show**
1. Put the code on `main` (see below) and make CI run on it. Verify: the badge is green on the default branch.
2. (Done) Fix bugs 1 to 8. Verify: one test for each that fails before the fix.
3. Update `mongoose`, `mongodb` and the other packages with non-breaking fixes. Verify: tests pass, audit shows no critical.

**Phase 2: fast**
1. Three index changes plus the count fix. Verify: re-run the timings above.
2. Compression and caching. Verify: response headers.
3. Update tasks in place from socket events. Verify: a save causes no reloads for viewers.
4. Native `bcrypt`, bulk notifications, background email, AI limit.

**Phase 3: complete**
1. (Done, except 21) Bugs 9 to 36 and layout items S1 to S13. Bug 21 needs the preferences page below.
2. Task edit and delete, participants, profile and preferences.
3. Browser tests (Playwright) for: register, generate, complete a task, two users live.

**Phase 4: stand out (pick one or two)**
- Automation rule editor. The engine exists; only the screen is missing.
- Kanban board with drag and drop.
- Due-date reminders.
- Separate workspaces with invitations, which also solves bugs 6 and 20.

## Before sharing the GitHub link

- In the local copy of the remote, the default branch `main` has only a README and **no code**; the project is on `master` and `dev`. The two histories have diverged.
- CI runs on pushes to `master` only.
- The README says 79 backend tests (there are 89), and its demo link is still a placeholder.
- `https://ai-workflow.ethiodeploy.app` failed the certificate check from this computer. Open it from a phone to see whether that is the site or this computer.
- No `.env` file and no OpenAI, Gemini, Twilio or MongoDB credentials were found in the git history.
