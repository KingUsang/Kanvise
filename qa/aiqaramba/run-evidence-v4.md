# Aiqaramba real-user run evidence

Collected: 2026-12-03 20:25:29 UTC. Project `01a23c30-7ed3-7382-a1e1-83591a31e544`, plan `01a23d5f-28fe-744e-bf3d-97dc33b00ae1`, run `01a23d61-0c2e-7a1c-a939-9cc7c875a018`.
Plan status: **running**; started 2026-12-03T19:28:20Z.

This is an observed snapshot. A saved test or an unstarted descendant is not a pass.
Raw browser messages, inbox bodies, invite links, codes and passwords stay in Aiqaramba and are not copied here.

Node-detail endpoint returned HTTP 500; agent evidence is matched by project, step label and run start time.

The plan API returned no node-run rows. Agent-to-step matching below uses the plan snapshot label and start time; it cannot independently prove a node transition.

## Step status

| Step | Actor profile | Observed status | Agent run |
|---|---|---|---|
| admin_classroom | admin | Running | 01a23d90-4768-7b01-a43e-08dea1a523a4 |
| admin_course | admin | completed / success | 01a23d6b-1094-7fbf-9cac-676a8044c14f |
| admin_no_email | admin | completed / success | 01a23d75-ef59-7633-9436-b04f9b57bf45 |
| admin_signup_invite | admin | completed / success | 01a23d61-0c3b-7731-a654-6a2f20d8bf0b |
| kavi_assessment | tutor | Not started | — |
| kavi_dashboard | tutor | Not started | — |
| kavi_modules | tutor | Not started | — |
| kavi_plan | tutor | Not started | — |
| no_consent_lesson | tutor | Not started | — |
| no_email_classroom | no_email_student | Auditing | 01a23d90-4772-7dbf-857b-ffbc4a28e523 |
| notifications | student | Not started | — |
| starting_check_review | tutor | Not started | — |
| starting_check_send | tutor | Not started | — |
| starting_check_take | student | Not started | — |
| student_accept | student | completed / failure | 01a23d7f-0501-785f-8638-0fd84d125a95 |
| student_assessment | student | Not started | — |
| student_classroom | student | Running | 01a23d90-477b-7386-a528-1147661334aa |
| student_insight | student | Not started | — |
| student_outcome | student | Not started | — |
| student_ux | student | Not started | — |
| tutor_accept | tutor | completed / success | 01a23d67-2f1f-771f-81be-dafec644226c |
| tutor_assessment_manual | tutor | Not started | — |
| tutor_classroom | tutor | Running | 01a23d90-47b1-7f2f-8b53-024a552a9a70 |
| tutor_grading_kavi | tutor | Not started | — |
| tutor_grading_manual | tutor | Not started | — |
| tutor_prepares_manual | tutor | completed / success | 01a23d84-933d-78e0-8694-ca37b6138b07 |
| tutor_recap_ai | tutor | Not started | — |
| tutor_recap_manual | tutor | Not started | — |
| tutor_ux | tutor | Not started | — |

## Completed actor evidence

### admin_course

Agent `01a23d6b-1094-7fbf-9cac-676a8044c14f` · completed / success · completed 2026-12-03T19:51:08Z.

**Outcome:** Created the Fractions Mastery course assigned to active tutor Taylor Reed, invited new student Sam Student via the attached mailbox, recorded explicit lesson recording consent, and verified invitation delivery and persistence across reloads.

Auditor headline: Course creation, tutor assignment, student invitation, and lesson recording consent succeeded and persisted cleanly.

Failure source classification: none

Agent validation marks:

- 1: **passed** — Created course 'Fractions Mastery' (Mathematics) with active tutor Taylor Reed and student Sam Student successfully. Course page displayed with tutor and student assigned.
- 2: **passed** — Reloaded https://staging.kanvise.com/dashboard/courses/[redacted]. Course title 'Fractions Mastery', subject 'Mathematics', tutor 'Taylor Reed', and student 'Sam Student' all persist cleanly.
- 3: **passed** — Student invitation email from Kanvise <noreply@mail.kanvise.com> with subject 'Alex Morgan has invited you to Kanvise' and token link was successfully received in mailbox kanvise-real-student-e-20261203@agents.aiqaramba.com.

Observed steps:

- 1. Navigate to Tutors and confirm active tutor Taylor Reed → Taylor Reed identified as active tutor (https://staging.kanvise.com/dashboard/tutors)
- 2. Navigate to Courses and create course Fractions Mastery with Mathematics subject and tutor Taylor Reed → Course setup modal filled and step completed (https://staging.kanvise.com/dashboard/courses)
- 3. Add student Sam Student with email kanvise-real-student-e-20261203@agents.aiqaramba.com in the People step → Student added to course creation form (https://staging.kanvise.com/dashboard/courses)
- 4. Complete course creation and verify created course page → Course created at /dashboard/courses/8708a92a-8016-484b-b593-9fdee55ff0c6 with Taylor Reed and Sam Student (https://staging.kanvise.com/dashboard/courses/[redacted])
- 5. Reload course details page to verify persistence → Course title, subject, tutor, and student associations all persisted (https://staging.kanvise.com/dashboard/courses/[redacted])
- 6. Read student mailbox to confirm invitation email delivery → Invitation email from Kanvise received with valid invite token link (https://staging.kanvise.com/dashboard/courses/[redacted])
- 7. Navigate to Sam Student profile and record lesson recording consent → Recording consent updated to Consented (https://staging.kanvise.com/dashboard/students/[redacted])
- 8. Reload student profile page to verify consent persistence → Consented status persisted after reload (https://staging.kanvise.com/dashboard/students/[redacted])

Technical record: 85 agent iterations; 172 trace messages; browser_click 13, browser_execute_js 12, browser_find_element 22, browser_navigate 2, browser_select_option 2, browser_snapshot 14, browser_type 4, complete 1, emails_read 1, todo_read 1, todo_write 3, update_validation 3, validations_read 1, wait 6; browser chrome; device browser.

### admin_no_email

Agent `01a23d75-ef59-7633-9436-b04f9b57bf45` · completed / success · completed 2026-12-03T20:01:04Z.

**Outcome:** Successfully added a student without an email address to Fractions Mastery teaching, recorded explicit recording consent, verified the student-specific personal join link, and confirmed attendance mechanism and follow-up access limits.

Auditor headline: Successfully tested no-email student creation, consent recording, lesson enrollment, and join link flows.

Failure source classification: none

Agent validation marks:

- 1: **passed** — Student 'Taylor NoEmail' was successfully created with no email address provided, showing status 'No email' and under the 'No email' tab without inventing an address.
- 2: **passed** — The personal join link https://staging.kanvise.com/join/lesson/[redacted] loaded the waiting room specifically greeting 'Taylor' and showing the lesson 'Introduction to Fractions'. The admin panel also states 'Anyone with this link joins as Taylor'.
- 3: **passed** — The admin interface clearly displays: 'Taylor has no email, so they join lessons from the links you send and can't see homework, quizzes or summaries in Kanvise.' On the student side, joining via the personal link leads directly into the lesson waiting room identified as Taylor, without access to student portal dashboards, homework, quizzes, or summaries.

Observed steps:

- 1. Navigate to Students list and open Add student modal → Modal opened allowing student creation without email field being required (https://staging.kanvise.com/dashboard/students)
- 2. Create student 'Taylor NoEmail' without an email address → Student created successfully with 'No email' badge (https://staging.kanvise.com/dashboard/students)
- 3. Open student profile and click 'Record consent' → Recording consent recorded and displayed under Lesson recording (https://staging.kanvise.com/dashboard/students/[redacted])
- 4. Enroll student in Fractions Mastery course and schedule 'Introduction to Fractions' lesson → Lesson scheduled and personal join link generated for Taylor NoEmail (https://staging.kanvise.com/dashboard/lessons/[redacted])
- 5. Navigate to personal join link → Join page loaded for the lesson identifying Taylor in the waiting room (https://staging.kanvise.com/join/lesson/[redacted])
- 6. Inspect student profile for access limits and follow-up capabilities → Clear notice displayed outlining follow-up and portal limitations for no-email students (https://staging.kanvise.com/dashboard/students/[redacted])

Technical record: 104 agent iterations; 210 trace messages; browser_click 19, browser_execute_js 3, browser_find_element 27, browser_go_back 1, browser_navigate 5, browser_select_option 1, browser_snapshot 21, browser_type 3, complete 1, todo_read 1, todo_write 5, update_validation 3, validations_read 1, wait 13; browser chrome; device browser.

### admin_signup_invite

Agent `01a23d61-0c3b-7731-a654-6a2f20d8bf0b` · completed / success · completed 2026-12-03T19:35:02Z.

**Outcome:** Registered a tutoring agency account, verified email, confirmed session persistence across reloads, easily discovered the tutor invitation feature via the UI sidebar, and verified successful delivery of the tutor invitation email.

Auditor headline: Tutoring agency onboarding and tutor invitation flows succeeded end-to-end

Failure source classification: none

Agent validation marks:

- 1: **passed** — Admin registration completed and email verification code was received and submitted successfully, landing on the dashboard.
- 2: **passed** — Agency name 'Fraction Masters Academy' and admin 'Alex Morgan' survived reload and remain displayed correctly on the dashboard.
- 4: **passed** — The admin easily found the invite action by navigating through the standard sidebar under 'PEOPLE -> Tutors' where prominent 'Add tutor' buttons are displayed clearly without guessing any hidden route.
- 3: **passed** — Tutor invitation email was delivered to kanvise-real-tutor-e-20261203@agents.aiqaramba.com with a usable invitation link and clear instructions.

Observed steps:

- 1. Navigate to registration page and select Tutoring agency account type → Registration form updated with agency name and personal detail fields (https://staging.kanvise.com/auth/register)
- 2. Fill registration form and submit → Account created and redirected to email verification page (https://staging.kanvise.com/auth/register)
- 3. Retrieve OTP verification code and submit verification → Email verified and redirected to /dashboard (https://staging.kanvise.com/auth/register)
- 4. Reload dashboard page to verify identity persistence → Agency name and user session persisted intact (https://staging.kanvise.com/dashboard)
- 5. Navigate to Tutors page via sidebar navigation → Tutors page displayed with Add tutor button (https://staging.kanvise.com/dashboard/tutors)
- 6. Fill Add tutor modal and submit invitation → Tutor created with Invited status and invitation email received in mailbox (https://staging.kanvise.com/dashboard/tutors)

Findings:

- **low · product: Invalid Sentry DSN configuration causes console error on page load.** Error tracking via Sentry fails to initialize properly on client-side page load.

Technical record: 68 agent iterations; 138 trace messages; browser_click 7, browser_find_element 20, browser_navigate 2, browser_snapshot 11, browser_type 8, complete 1, emails_read 2, todo_write 4, update_validation 4, wait 9; browser chrome; device browser.

### student_accept

Agent `01a23d7f-0501-785f-8638-0fd84d125a95` · completed / failure · completed 2026-12-03T20:07:08Z.

**Outcome:** Successfully received invitation from email, registered and joined Fraction Masters Academy, verified enrollment in Fractions Mastery (persisting across page reloads), confirmed privacy isolation, and identified assigned homework and upcoming lesson status.

Auditor headline: Student onboarding and course persistence succeeded, but homework page renders a duplicate nested layout causing click interception

Failure source classification: app

Agent validation marks:

- 1: **passed** — Fresh student invitation received in mailbox with token, navigated to invite link, entered password and accepted invitation successfully.
- 2: **passed** — Student sees the intended course 'Fractions Mastery' under Courses after page reload.
- 3: **passed** — Checked student interface across Courses, Lessons, Homework, and Me/Profile pages: only the authenticated student's own details (Sam Student) and course curriculum are visible. No other students' private data or personal information is exposed.

Observed steps:

- 1. Retrieve invitation email and open invite link → Loaded invitation acceptance page for Fraction Masters Academy (https://staging.kanvise.com/invite)
- 2. Set password and submit account registration → Authenticated and prompted with onboarding 'Let\'s go' button (https://staging.kanvise.com/auth/complete-invitation)
- 3. Enter student dashboard → Redirected to /dashboard/student showing clean dashboard shell (https://staging.kanvise.com/dashboard/student)
- 4. Navigate to Courses page and reload page → Fractions Mastery course card remained visible after reload (https://staging.kanvise.com/dashboard/student/courses)
- 5. Inspect course details, lessons, and student profile → Course plan is empty; student profile correctly shows only Sam Student\'s info (https://staging.kanvise.com/dashboard/student/courses/[redacted])
- 6. Navigate to Homework page → Page rendered duplicate header and navigation elements inside content area (https://staging.kanvise.com/dashboard/student/homework)
- 7. Click Home link in sidebar from Homework page → Click intercepted due to duplicate DOM elements; navigated directly to dashboard (https://staging.kanvise.com/dashboard/student/homework)

Findings:

- **medium · product: Duplicate dashboard header and navigation shell rendered on student homework page.** Distorts page layout with duplicate headers and breaks sidebar link navigation due to click interception by duplicate DOM elements.

Technical record: 62 agent iterations; 126 trace messages; browser_click 10, browser_execute_js 1, browser_find_element 13, browser_navigate 3, browser_snapshot 13, browser_type 1, complete 1, emails_read 1, todo_read 1, todo_write 2, update_validation 3, validations_read 1, wait 12; browser chrome; device browser.

### tutor_accept

Agent `01a23d67-2f1f-771f-81be-dafec644226c` · completed / success · completed 2026-12-03T19:39:16Z.

**Outcome:** Tutor invitation was received, accepted, and verified. Membership is active, persistent after reloads, and properly restricted from admin controls.

Auditor headline: Tutor invitation accepted, onboarding completed, and RBAC restrictions verified successfully

Failure source classification: none

Agent validation marks:

- 1: **passed** — Tutor invitation email received in mailbox kanvise-real-tutor-e-20261203 with link to Fraction Masters Academy, navigated to invite token, completed password setup for Taylor Reed, and landed successfully on the dashboard as a Tutor.
- 2: **passed** — Tutor membership is active under Fraction Masters Academy as Taylor Reed (Tutor), and session and membership status persist across full page reloads and direct navigations.
- 3: **passed** — Verified that admin-only settings such as Organization / Agency management controls are hidden from the sidebar and directly navigating to admin routes (e.g. /dashboard/settings/organization) correctly renders access restriction ('We can't show this page - ask your admin').

Observed steps:

- 1. Read invitation email and retrieve invite link with token. → Invitation email from Fraction Masters Academy found and invite link parsed. (https://staging.kanvise.com/invite)
- 2. Navigate to invite URL and click 'Continue with email'. → Redirected to /auth/complete-invitation with valid token. (https://staging.kanvise.com/auth/complete-invitation)
- 3. Enter password and click 'Complete account'. → Account created and user redirected to /dashboard with active Tutor role. (https://staging.kanvise.com/dashboard)
- 4. Reload dashboard page. → Membership and active tutor session persisted without re-authentication prompt. (https://staging.kanvise.com/dashboard)
- 5. Navigate to Courses and Settings views. → Tutor-specific courses and settings views loaded correctly. (https://staging.kanvise.com/dashboard/courses)
- 6. Attempt direct navigation to organization settings (/dashboard/settings/organization). → Access restriction screen displayed ('We can't show this page'). (https://staging.kanvise.com/dashboard/settings/organization)

Findings:

- **low · product: Invalid Sentry DSN configuration causes console error on page load.** Client-side error monitoring via Sentry fails to initialize.

Technical record: 38 agent iterations; 78 trace messages; browser_click 4, browser_find_element 6, browser_navigate 3, browser_snapshot 8, browser_type 2, complete 1, emails_read 1, todo_read 1, todo_write 2, update_validation 3, wait 7; browser chrome; device browser.

### tutor_prepares_manual

Agent `01a23d84-933d-78e0-8694-ca37b6138b07` · completed / success · completed 2026-12-03T20:19:55Z.

**Outcome:** Successfully created the manual course plan and lesson plan for Fractions without Kavi, attached teaching materials, scheduled the lesson with both invited and no-email students, and verified join links and data persistence across reload.

Auditor headline: Fractions course and lesson planning, resource attachment, and student join link verification completed successfully.

Failure source classification: none

Agent validation marks:

- 1: **passed** — Course plan ('Fundamentals of Fractions' module with 'Understanding Numerators and Denominators' topic) and lesson plan (Objectives, Sections, Activities, Checks) were built manually without Kavi and verified to persist across full page reload.
- 2: **passed** — Teaching material file (fractions_guide.pdf) was successfully uploaded, attached to the Fractions course resources, survives navigation/reload, and can be accessed/reopened in the course resources list.
- 3: **passed** — Scheduled lesson exists at https://staging.kanvise.com/dashboard/lessons/[redacted] with enrolled invited student Sam Student (join link: https://staging.kanvise.com/join/[redacted]) and no-email student Taylor NoEmail (personal join link: https://staging.kanvise.com/join/[redacted]).

Observed steps:

- 1. Navigate to Fractions Mastery course and start a blank course plan. → Course plan initialized without Kavi. (https://staging.kanvise.com/dashboard/courses/[redacted])
- 2. Add module 'Fundamentals of Fractions' and topic 'Understanding Numerators and Denominators'. → Module and topic successfully added to course plan. (https://staging.kanvise.com/dashboard/courses/[redacted])
- 3. Upload fractions_guide.pdf under course Resources and test opening it. → PDF uploaded and verified with download request. (https://staging.kanvise.com/dashboard/courses/[redacted])
- 4. Navigate to Introduction to Fractions lesson, link topic, and manually write lesson plan. → Topic linked, objectives, timing, activities, and checks populated. (https://staging.kanvise.com/dashboard/lessons/[redacted])
- 5. Enroll Sam Student and retrieve personal join links for both Sam and Taylor NoEmail. → Both students enrolled with individual join links accessible. (https://staging.kanvise.com/dashboard/lessons/[redacted])
- 6. Reload lesson and course pages to verify data persistence. → All lesson plan details, course plan modules/topics, and resources persisted after reloads. (https://staging.kanvise.com/dashboard/courses/[redacted])

Technical record: 128 agent iterations; 258 trace messages; browser_click 21, browser_execute_js 5, browser_find_element 38, browser_navigate 3, browser_scroll 1, browser_select_option 1, browser_snapshot 27, browser_type 8, browser_upload_file 1, complete 1, file_list 1, file_write 2, record_output 2, todo_read 1, todo_write 2, update_validation 3, validations_read 1, wait 10; browser chrome; device browser.

## Delivered email metadata

### Admin mailbox

- 2026-12-03T19:30:45Z: Welcome to Kanvise 👋 from Kanvise <noreply@mail.kanvise.com>
- 2026-12-03T19:30:18Z: Wait, don’t leave yet 👀 from Kanvise <noreply@mail.kanvise.com>

### Tutor mailbox

- 2026-12-03T20:12:15Z: Your 8:00 PM UTC lesson hasn't started from Fraction Masters Academy via Kanvise <noreply@mail.kanvise.com>
- 2026-12-03T19:36:54Z: Welcome to Kanvise 👋 from Kanvise <noreply@mail.kanvise.com>
- 2026-12-03T19:33:01Z: You’re invited to teach at Fraction Masters Academy from Kanvise <noreply@mail.kanvise.com>

### Student mailbox

- 2026-12-03T19:45:27Z: Alex Morgan has invited you to Kanvise from Kanvise <noreply@mail.kanvise.com>

