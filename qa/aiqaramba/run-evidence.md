# Aiqaramba real-user run evidence

Collected: 2026-12-03 19:21:26 UTC. Project `01a23c30-7ed3-7382-a1e1-83591a31e544`, plan `01a23c3f-468c-7ee4-9c34-896ff6861b2e`, run `01a23c3f-b847-7b73-af2e-5cef02bfdc95`.
Plan status: **failed**; started 2026-12-03T14:12:18Z.

This is an observed snapshot. A saved test or an unstarted descendant is not a pass.
Raw browser messages, inbox bodies, invite links, codes and passwords stay in Aiqaramba and are not copied here.

Node-detail endpoint returned HTTP 500; agent evidence is matched by project, step label and run start time.

The plan API returned no node-run rows. Agent-to-step matching below uses the plan snapshot label and start time; it cannot independently prove a node transition.

## Step status

| Step | Actor profile | Observed status | Agent run |
|---|---|---|---|
| admin_classroom | admin | Not started | — |
| admin_course | admin | completed / success | 01a23c4d-554b-7038-bc65-9059f927db3a |
| admin_no_email | admin | completed / success | 01a23c53-f94f-7e0d-8019-f4fc43a4061c |
| admin_signup_invite | admin | completed / success | 01a23c3f-b85a-786c-bd8e-08431d4257ba |
| kavi_assessment | tutor | Not started | — |
| kavi_dashboard | tutor | Not started | — |
| kavi_modules | tutor | Not started | — |
| no_consent_lesson | tutor | Not started | — |
| no_email_classroom | no_email_student | Not started | — |
| notifications | student | Not started | — |
| starting_check_review | tutor | Not started | — |
| starting_check_send | tutor | Not started | — |
| starting_check_take | student | Not started | — |
| student_accept | student | completed / success | 01a23c5f-bd2d-7729-8e3f-237094cb93f8 |
| student_assessment | student | Not started | — |
| student_classroom | student | Not started | — |
| student_insight | student | Not started | — |
| student_outcome | student | Not started | — |
| tutor_accept | tutor | completed / success | 01a23c46-25ae-7472-9d0c-4e3202095f14 |
| tutor_classroom | tutor | Not started | — |
| tutor_grading | tutor | Not started | — |
| tutor_prepares | tutor | completed / failure | 01a23c64-ab64-7382-acff-a3d8090ec8bc |
| tutor_recap | tutor | Not started | — |
| ux_investigation | critic | Not started | — |

## Completed actor evidence

### admin_course

Agent `01a23c4d-554b-7038-bc65-9059f927db3a` · completed / success · completed 2026-12-03T14:34:25Z.

**Outcome:** Successfully created a fractions course assigned to the active tutor Taylor Tutor, invited a new student (Sam Student) to the course via the attached mailbox, verified persistence across page reload, and confirmed delivery of the student invitation email.

Auditor headline: Successfully created course with assigned tutor, invited student, and verified persistence and invitation email delivery

Failure source classification: none

Agent validation marks:

- 1: **passed** — Course 'Fractions Fundamentals' was successfully created and assigned to active tutor Taylor Tutor.
- 2: **passed** — Course and tutor assignment (Taylor Tutor to Fractions Fundamentals) persisted across a page reload.
- 3: **passed** — Student invitation email was delivered to kanvise-real-student-d-20261203@agents.aiqaramba.com with subject 'Alex Admin has invited you to Kanvise' and invite link.

Observed steps:

- 1. Navigate to /dashboard/courses → Courses page loaded cleanly (https://staging.kanvise.com/dashboard/courses)
- 2. Open 'Create a course' modal and enter course details → Course name 'Fractions Fundamentals' and subject 'Mathematics' entered (https://staging.kanvise.com/dashboard/courses)
- 3. Select active tutor Taylor Tutor → Tutor checkbox checked (https://staging.kanvise.com/dashboard/courses)
- 4. Invite student Sam Student (kanvise-real-student-d-20261203@agents.aiqaramba.com) → Student added to course invitation list (https://staging.kanvise.com/dashboard/courses)
- 5. Submit course creation → Redirected to new course page with tutor and student listed (https://staging.kanvise.com/dashboard/courses/[redacted])
- 6. Reload course details page → Course title, tutor, and student persist after reload (https://staging.kanvise.com/dashboard/courses/[redacted])
- 7. Check student mailbox for invitation email → Invitation email received with valid acceptance URL (https://staging.kanvise.com/dashboard/courses/[redacted])

Technical record: 57 agent iterations; 116 trace messages; browser_click 9, browser_execute_js 1, browser_find_element 16, browser_navigate 1, browser_select_option 1, browser_snapshot 11, browser_type 5, complete 1, emails_read 1, todo_write 3, update_validation 3, validations_read 2, wait 3; browser chrome; device browser.

### admin_no_email

Agent `01a23c53-f94f-7e0d-8019-f4fc43a4061c` · completed / success · completed 2026-12-03T14:47:16Z.

**Outcome:** Successfully added a no-email student ('Jamie Fractions-NoEmail') to the fractions course without fabricating an email. Verified how they attend via unique personal join links and verified clear explanation of access limits and follow-up capabilities.

Auditor headline: No-email student creation, personal join link identification, and access limit messaging verified successfully

Failure source classification: none

Agent validation marks:

- 1: **passed** — Successfully added student 'Jamie Fractions-NoEmail' without providing any email address. The system natively supports no-email students and displays them with a 'No email' status tag and dedicated 'No email' tab.
- 2: **passed** — Verified that the personal join link is uniquely generated per student ('input[aria-label="Join link for Jamie"]'). The copy explicitly notes: 'Anyone with this link joins as Jamie, so send it only to Jamie.' When opened, it connects the student directly to Taylor Tutor's classroom as Jamie without requiring login or credentials.
- 3: **passed** — Access limits and follow-up capabilities are explicitly explained in the UI: 'Jamie has no email, so they join lessons from the links you send and can\'t see homework, quizzes or summaries in Kanvise. Add an email to give them homework, quizzes and summaries.' Also, the join link UI states 'Anyone with this link joins as Jamie, so send it only to Jamie.' and the join link provides direct lesson entry without student account features.

Observed steps:

- 1. Navigate to Students dashboard and open Add student modal → Add student modal displayed with input fields (https://staging.kanvise.com/dashboard/students)
- 2. Create student 'Jamie Fractions-NoEmail' with blank email → Student created and listed with 'No email' badge (https://staging.kanvise.com/dashboard/students)
- 3. Open Jamie's student profile and enroll into Fractions Fundamentals course → Student successfully enrolled in Fractions Fundamentals (https://staging.kanvise.com/dashboard/students/[redacted])
- 4. Schedule a new lesson in Fractions Fundamentals → Lesson created and personal join link generated for Jamie (https://staging.kanvise.com/dashboard/lessons/[redacted])
- 5. Navigate to Jamie's personal join link → Join page identifies student as Jamie without requiring email or password (https://staging.kanvise.com/join/lesson/[redacted])
- 6. Return to Jamie's student profile and inspect summary banner → Banner clearly explains access limitations (no access to homework, quizzes, or summaries) and instructs how to upgrade by adding an email (https://staging.kanvise.com/dashboard/students/[redacted])

Technical record: 87 agent iterations; 176 trace messages; browser_click 17, browser_execute_js 4, browser_find_element 25, browser_go_back 1, browser_navigate 4, browser_select_option 2, browser_snapshot 18, browser_type 3, complete 1, todo_write 2, update_validation 3, validations_read 1, wait 6; browser chrome; device browser.

### admin_signup_invite

Agent `01a23c3f-b85a-786c-bd8e-08431d4257ba` · completed / success · completed 2026-12-03T14:19:19Z.

**Outcome:** Successfully registered the agency 'Apex Fractions Academy' with admin email verification, verified dashboard identity persistence, navigated to Tutors via sidebar, and issued a verified tutor invitation email.

Auditor headline: Tutoring agency registration, session persistence, and tutor invitation flow succeeded cleanly

Failure source classification: none

Agent validation marks:

- 1: **passed** — Registered fresh agency account with kanvise-real-admin-d-20261203@agents.aiqaramba.com, received verification email with code [code redacted], verified successfully and redirected to dashboard.
- 2: **passed** — Dashboard reload confirmed agency identity: 'Apex Fractions Academy' under TUTORING AGENCY, and user identity 'Alex Admin' (Admin · Apex Fractions Academy) displayed correctly.
- 4: **passed** — Admin navigated directly from the sidebar under PEOPLE -> Tutors without guessing any URL route. On the page, clear 'Add tutor' action buttons are prominently visible.
- 3: **passed** — Tutor invitation email was delivered to kanvise-real-tutor-d-20261203@agents.aiqaramba.com with subject 'You’re invited to teach at Apex Fractions Academy' and a valid invitation link.

Observed steps:

- 1. Navigate to registration page and select Tutoring agency account type → Agency registration form displayed with appropriate fields (https://staging.kanvise.com/auth/register)
- 2. Submit agency details and admin credentials → Redirected to email verification page; 6-digit code delivered to admin inbox (https://staging.kanvise.com/auth/register)
- 3. Enter 6-digit verification code and verify → Successfully verified and redirected to the agency dashboard (https://staging.kanvise.com/auth/register)
- 4. Reload dashboard to test identity persistence → Agency identity ('Apex Fractions Academy') and admin session persisted correctly (https://staging.kanvise.com/dashboard)
- 5. Navigate to Tutors section via sidebar → Tutors management page loaded with 'Add tutor' action available (https://staging.kanvise.com/dashboard/tutors)
- 6. Fill and submit Add Tutor modal form → Tutor added with 'invited' status and invitation email received in tutor inbox (https://staging.kanvise.com/dashboard/tutors)

Findings:

- **low · product: Invalid Sentry DSN configuration causes console error on page load.** Client-side error monitoring via Sentry fails to initialize properly.

Technical record: 71 agent iterations; 144 trace messages; browser_click 7, browser_find_element 22, browser_navigate 2, browser_snapshot 11, browser_type 8, complete 1, emails_read 2, todo_write 6, update_validation 4, validations_read 1, wait 7; browser chrome; device browser.

### student_accept

Agent `01a23c5f-bd2d-7729-8e3f-237094cb93f8` · completed / success · completed 2026-12-03T14:52:40Z.

**Outcome:** Successfully received and accepted student invitation for Fractions Fundamentals, confirmed enrollment persistence across reload, and verified privacy isolation.

Auditor headline: Student onboarding and mobile experience verified successfully

Failure source classification: none

Agent validation marks:

- 1: **passed** — Invitation email for student Sam was delivered to kanvise-real-student-d-20261203@agents.aiqaramba.com, opened via token link, and account setup was completed successfully with email/password.
- 2: **passed** — Student sees the intended course 'Fractions Fundamentals' by Taylor Tutor under Apex Fractions Academy, and it persists and displays correctly after page reload.
- 3: **passed** — Checked student profile, courses, lessons, and homework views. Only the current student's personal information (Sam Student, kanvise-real-student-d-20261203@agents.aiqaramba.com) and tutor/course information (Taylor Tutor, Apex Fractions Academy) are visible. No other student's private data, submissions, or profile details are exposed.

Observed steps:

- 1. Read invitation email sent to student address. → Found invitation email from Taylor for Apex Fractions Academy. (about:blank)
- 2. Navigate to invitation URL and complete registration form with email/password. → Account created successfully for Sam and redirected to student onboarding. (https://staging.kanvise.com/invite)
- 3. Navigate into Student Dashboard and Courses view. → Enrolled course 'Fractions Fundamentals' rendered correctly. (https://staging.kanvise.com/dashboard/student/courses)
- 4. Reload the courses page to test state persistence. → Enrolled course data remained intact after reload. (https://staging.kanvise.com/dashboard/student/courses)
- 5. Inspect Course Details, Quizzes tab, Lessons, Homework, and Profile views. → All tabs loaded cleanly showing empty/scheduled states and correct student profile information. (https://staging.kanvise.com/dashboard/student/me)

Findings:

- **low · product: Invalid Sentry DSN configuration causes console error on page load.** Client-side error tracking via Sentry fails to initialize properly.

Technical record: 64 agent iterations; 130 trace messages; browser_click 9, browser_execute_js 1, browser_find_element 16, browser_navigate 4, browser_snapshot 14, browser_type 1, complete 1, emails_read 1, todo_read 1, todo_write 2, update_validation 3, wait 11; browser chrome; device browser.

### tutor_accept

Agent `01a23c46-25ae-7472-9d0c-4e3202095f14` · completed / success · completed 2026-12-03T14:27:10Z.

**Outcome:** Accepted tutor invitation for Taylor Tutor to join Apex Fractions Academy, verified active tutor membership persists across reloads, confirmed assigned work and empty states, tested classroom readiness, and verified admin-only settings routes are properly blocked.

Auditor headline: Tutor onboarding, role persistence, permission restrictions, and classroom testing completed successfully.

Failure source classification: none

Agent validation marks:

- 1: **passed** — Received invitation email for Taylor Tutor to Apex Fractions Academy, accepted the invitation with password creation, and successfully joined the agency as a Tutor.
- 2: **passed** — Tutor membership is active at Apex Fractions Academy (Taylor Tutor, Tutor role) and persists upon page reload / navigation.
- 3: **passed** — Verified that tutor account (Taylor Tutor) cannot access admin-only controls. The settings menu only displays Personal settings (My profile, Sign-in and security), and direct navigation to admin/agency routes (/dashboard/settings/agency, /dashboard/settings/team) is blocked with 'We can\'t show this page... If you think you should see it, ask your admin.'

Observed steps:

- 1. Read recent emails to extract tutor invitation link. → Found fresh invitation link for Apex Fractions Academy. (https://staging.kanvise.com/invite)
- 2. Complete account registration with password. → Account registered and redirected to tutor dashboard. (https://staging.kanvise.com/auth/complete-invitation)
- 3. Verify membership details and reload dashboard. → Role ('Tutor · Apex Fractions Academy') persisted properly upon reload. (https://staging.kanvise.com/dashboard)
- 4. Attempt direct navigation to admin-only agency and team settings. → Access properly blocked with descriptive unauthorized notice ('We can\\'t show this page'). (https://staging.kanvise.com/dashboard/settings/agency)
- 5. Inspect Courses, Lessons, and Students sections. → Descriptive empty states displayed indicating admin assignment requirements. (https://staging.kanvise.com/dashboard/courses)
- 6. Enter and leave the test classroom sandbox. → Classroom loaded, connected as listener, and exited cleanly. (https://staging.kanvise.com/class/test)

Technical record: 71 agent iterations; 144 trace messages; browser_click 12, browser_find_element 15, browser_navigate 6, browser_snapshot 15, browser_type 2, complete 1, emails_read 1, todo_write 3, update_validation 3, validations_read 1, wait 12; browser chrome; device browser.

### tutor_prepares

Agent `01a23c64-ab64-7382-acff-a3d8090ec8bc` · completed / failure · completed 2026-12-03T15:27:01Z.

**Outcome:** Successfully prepared fractions course plan, uploaded teaching files, verified Kavi draft behavior, and retrieved the scheduled lesson & student join URLs.

Auditor headline: Kavi course plan drafting fails to save draft due to 404 Not Found API response

Failure source classification: app

Agent validation marks:

- 1: **passed** — Kavi draft remains in modal editable and does not silently publish or mutate the course without explicit user confirmation.
- 2: **passed** — Course plan was created, saved and survives reload; rejected suggestion is not applied.
- 3: **passed** — Both fractions teaching files (fractions_notes.pdf and fractions_worksheet.pdf) were successfully uploaded and retrieved in the resources library.
- 4: **passed** — Scheduled lesson is properly assigned to the student Jamie (no email) with personal join URL available.

Observed steps:

- 1. Navigate to Courses and open Fractions Fundamentals course page → Course details page rendered with course tabs (Summary, Course plan, Resources, etc.). (https://staging.kanvise.com/dashboard/courses/[redacted])
- 2. Click 'Draft with Kavi', provide course topic prompt, and click 'Save as draft' → Kavi generated a draft, but clicking 'Save as draft' triggered a 404 Not Found response on POST /course-hub/{courseId}/plan/from-kavi and displayed a red 'Not found.' error. (https://staging.kanvise.com/dashboard/courses/[redacted])
- 3. Close Kavi modal, navigate to Course plan tab, and use 'Start blank' to add module and topic manually → Module and fractions addition topic were added successfully. (https://staging.kanvise.com/dashboard/courses/[redacted])
- 4. Navigate to Resources and upload PDF lesson notes and worksheet attached to Fractions Fundamentals → Both PDF files uploaded successfully and were listed under Resources. (https://staging.kanvise.com/dashboard/resources)
- 5. Navigate to Lessons and open scheduled lesson for student Jamie → Lesson detail loaded, and student personal join URL with access token was retrieved. (https://staging.kanvise.com/dashboard/lessons/[redacted])

Findings:

- **high · product: Kavi 'Save as draft' endpoint returns 404 Not Found preventing course plan saving.** Tutors cannot accept and save AI-generated course plans created via Kavi, forcing them to manually re-enter modules and topics.

Technical record: 178 agent iterations; 358 trace messages; browser_click 28, browser_console_logs 1, browser_execute_js 7, browser_find_element 47, browser_network_events 2, browser_scroll 1, browser_select_option 3, browser_snapshot 34, browser_type 3, browser_upload_file 6, complete 1, file_list 6, file_read 2, file_write 6, record_output 2, todo_write 2, update_validation 4, validations_read 1, wait 22; browser chrome; device browser.

## Delivered email metadata

### Admin mailbox

- 2026-12-03T16:00:04Z: There’s a reason we asked you to be here 💛 from Kanvise <noreply@mail.kanvise.com>
- 2026-12-03T14:14:53Z: Welcome to Kanvise 👋 from Kanvise <noreply@mail.kanvise.com>
- 2026-12-03T14:14:12Z: Wait, don’t leave yet 👀 from Kanvise <noreply@mail.kanvise.com>

### Tutor mailbox

- 2026-12-03T16:00:04Z: There’s a reason we asked you to be here 💛 from Kanvise <noreply@mail.kanvise.com>
- 2026-12-03T14:21:24Z: Welcome to Kanvise 👋 from Kanvise <noreply@mail.kanvise.com>
- 2026-12-03T14:18:05Z: You’re invited to teach at Apex Fractions Academy from Kanvise <noreply@mail.kanvise.com>

### Student mailbox

- 2026-12-03T14:31:27Z: Alex Admin has invited you to Kanvise from Kanvise <noreply@mail.kanvise.com>

