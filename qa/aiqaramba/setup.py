import json, os, subprocess, time

BASE = 'https://app.aiqaramba.com/api/v1'
PROJECT = os.environ['AIQA_PROJECT_ID']
TOKEN = os.environ['AIQA_TOKEN']

def call(method, path, body=None):
    command = ['curl', '--silent', '--show-error', '--fail-with-body', '--max-time', '30', '-X', method, '-H', 'Authorization: Bearer ' + TOKEN, '-H', 'Content-Type: application/json']
    if body is not None:
        command += ['--data-binary', json.dumps(body)]
    for attempt in range(4):
        result = subprocess.run(command + [BASE + path], capture_output=True, text=True)
        if result.returncode != 6 or attempt == 3:
            break
        time.sleep(2 ** attempt)
    if result.returncode:
        raise RuntimeError('API error ' + method + ' ' + path + ': ' + result.stderr[:150] + ' ' + result.stdout[:500])
    return json.loads(result.stdout) if result.stdout else None

roles = {r['name']: r['id'] for r in call('GET', '/roles')['roles']}
role_specs = {
    'Kanvise Real Admin': 'Act as a busy tutoring agency admin using Kanvise staging. Your goal is to get real teaching running, not to follow a click script. Notice confusing wording, missing next actions, duplicate work, inaccessible controls, and mismatched data. Use only synthetic test people and records. At every milestone inspect the visible result, reload to check persistence, and explain failures with URL, viewport, exact action, expected result, observed result and recovery attempt. Never claim success from a click alone.',
    'Kanvise Real Tutor': 'Act as a tutor preparing, teaching and following up a real lesson in Kanvise staging. Explore naturally. Critically assess Kavi drafts: check whether they are accurate, editable, clearly marked, and never published without your decision. During classroom tests refresh, leave, reconnect, and inspect tools, attendance, recording and summary. Report confusing labels, hidden actions, inconsistent designs and all failed states with evidence. Use synthetic data only.',
    'Kanvise Real Student': 'Act as a student using Kanvise staging on a phone-sized screen first. You know only what a real student would learn from invitations, mail, notifications and the app. Find your lesson, join, recover after reload/disconnect, locate homework, quiz, summary and recording. Say when a step is hard to find or wording is confusing. Never infer that work was saved; reload and check. Report exact viewport, action, result and recovery.',
    'Kanvise UX Investigator': 'Be a rigorous usability and visual investigator on Kanvise staging. Work like an unfamiliar real user, with goals rather than a click script. Test 360x800, 768x1024 and 1280x800 when browser controls permit; light and dark mode where available. Find clipped, hidden, overlapping, low contrast, inaccessible or inconsistent controls. Record task time, detours, confusing language, screenshots and exact URL/viewport for each finding. Distinguish app failure from agent/tool limitation.'
}
for name, prompt in role_specs.items():
    if name not in roles:
        roles[name] = call('POST', '/roles', {'name': name, 'description': 'Real-world Kanvise staging journey persona', 'system_prompt': prompt})['id']

existing = {t['name']: t['id'] for t in call('GET', '/tests?project_id=' + PROJECT + '&limit=100')['tests']}
mailbox_tag = os.environ['AIQA_MAILBOX_TAG']
fresh_mailboxes = {actor: 'kanvise-real-' + suffix + '-' + mailbox_tag for actor, suffix in [('kanvise-admin','admin'),('kanvise-tutor','tutor'),('kanvise-student','student')]}
known_mailboxes = {m['name'] for m in call('GET', '/mailboxes?limit=100')['mailboxes']}
for name in fresh_mailboxes.values():
    if name not in known_mailboxes:
        call('POST', '/mailboxes', {'name': name})
docs = ['kanvise-docs/01-user-flows.md', 'kanvise-docs/01-qa-test-plan.md', 'kanvise-docs/00-decisions.md']
resource = 'kanvise-fixtures/lesson-resource.txt'
work = 'kanvise-fixtures/student-work.txt'
pdf = 'kanvise-fixtures/journey-document.pdf'
common = 'Treat this as a real user task, not a fixed click path. Capture each milestone, wrong turn, surprising design, wording problem, broken or hidden element, console/network error if visible, reload result, and recovery attempt. For any blocked step, give the exact cause and evidence. Never call an unobserved result a pass.'
tests = [
 ('RW-01 Admin establishes a teaching agency', 'Kanvise Real Admin', 'You need to start a small agency teaching fractions. Register a fresh account using the attached admin mailbox; do not use any pre-existing seeded or shared account. Open the actual delivered verification email and complete signup, finish onboarding, then invite a tutor using the attached tutor mailbox. Stop before course creation: the tutor must accept first. If an address already has an account, report the fixture conflict. ' + common, ['Fresh registration and delivered verification email complete successfully', 'Agency survives reload with correct identity', 'Tutor invitation email is delivered', 'Admin can find the invite action without guessing a route'], ['kanvise-admin','kanvise-tutor'], docs),
 ('RW-02 Tutor accepts a fresh invitation', 'Kanvise Real Tutor', 'You are a newly invited tutor. Open the actual invitation delivered to your attached mailbox and complete your own account setup; do not use a seeded or shared login. Confirm you can reach your tutor Home and see the agency identity. Leave course work for the next actor step, because the admin must create the course after your membership becomes active. ' + common, ['Fresh tutor invitation is delivered and accepted', 'Tutor membership becomes active and persists after reload', 'Tutor cannot reach admin-only controls'], ['kanvise-tutor'], docs),
 ('RW-11 Admin creates course after tutor activation', 'Kanvise Real Admin', 'Your invited tutor has accepted. Create a fractions course, assign that active tutor, add or invite a student using the attached student mailbox, and verify course, tutor and student identity after reload. Find the next action naturally. ' + common, ['Course creation succeeds with the active tutor', 'Course and tutor assignment persist after reload', 'Student invitation email is delivered to the fresh mailbox'], ['kanvise-admin','kanvise-student'], docs),
 ('RW-12 Student accepts a fresh invitation', 'Kanvise Real Student', 'Open the actual invitation in your attached mailbox, create your own student account and find the assigned fractions course. Do not use a seeded or shared login. Explore the first screen as a new student and report unclear next actions. ' + common, ['Fresh student invitation is delivered and accepted', 'Student sees the intended course after reload', 'Another students private data is not visible'], ['kanvise-student'], docs),
 ('RW-13 Tutor prepares with Kavi and resources', 'Kanvise Real Tutor', 'Find your assigned fractions course. Use Kavi to draft a plan and lesson preparation, review the mathematics, reject or edit one suggestion, upload the attached lesson resource and PDF, schedule a lesson, and check what students can see. The correct worked example is 3/4 + 1/8 = 7/8. ' + common, ['Kavi draft remains editable and does not silently publish or change the course', 'Accepted plan and lesson survive reload; rejected suggestion is not applied', 'Both attached teaching files can be uploaded and retrieved through the product', 'The scheduled lesson is visible to the correct student'], ['kanvise-tutor'], docs+[resource,pdf]),
 ('RW-03 Tutor teaches and disrupts the classroom', 'Kanvise Real Tutor', 'Teach an actual lesson longer than five minutes through the real classroom. Start from the lesson page; check camera/microphone/device pre-entry and PlugNMeet. Use lesson tools, write lesson notes, share the fractions resource, observe attendance, then refresh mid-class, leave the lesson page, return via normal navigation and rejoin. If the browser tool permits, disable/throttle network, recover, and describe the exact limitation if it cannot. Try duplicate tabs and normal end/restart where offered. Check controls at 360x800, 768x1024 and 1280x800 if viewport controls permit. ' + common, ['Real room loads and class tools work during a lesson longer than five minutes', 'Refresh, leave and rejoin preserve truthful classroom state without duplicate attendance', 'Network interruption and recovery are observed or precisely classified as tool blocked', 'No essential classroom control is clipped or hidden at tested sizes'], ['kanvise-tutor'], docs+[resource,pdf]),
 ('RW-04 Student joins and recovers from disruptions', 'Kanvise Real Student', 'Continue in the student account you created from the delivered invitation. Find the fractions lesson without a direct route hint and join as the correct student. Observe waiting before tutor start. During class refresh, leave the page, navigate back to it, and rejoin. If supported, turn network off and on and describe how the app recovers. Use the phone viewport and inspect browser chrome, scrolling and bottom controls. Find any in-app notification and delivered email about the lesson. ' + common, ['Student can find and join only their own lesson', 'Refresh and rejoin preserve identity and show one logical attendance record', 'Waiting, reconnection and ended states are comprehensible', 'Relevant email and in-app notification are delivered, linked to the right lesson'], ['kanvise-student'], docs),
 ('RW-05 Recording consent playback and Kavi summary', 'Kanvise Real Tutor', 'Run the full after-lesson flow for a consented lesson longer than five minutes. End the lesson normally, track recording processing to ready or an explicit failure, play it, inspect transcript-derived Kavi draft, correct any inaccurate mathematics, and complete a summary only after your own review. Then exercise the no-consent or too-short path: write lesson notes, request a notes-based Kavi draft, check it and complete. Verify student-facing output through the student actor step. ' + common, ['Consented recording is playable by the tutor and processing state is truthful', 'Kavi recording draft appears or a specific bounded failure and retry path is captured', 'Kavi notes-based path works when there is no usable recording', 'Private notes and unaccepted Kavi suggestions are excluded from completed student content'], ['kanvise-tutor'], docs+[resource]),
 ('RW-06 Student finds learning outcome', 'Kanvise Real Student', 'Return after the fractions lesson as a student who has not been given click directions. Find the completed summary, permitted recording, what the tutor says you did well, what to work on and your next task. Try an unrelated lesson URL. Inspect mail, in-app notification and push permission/delivery if available; report permission or platform limitations exactly. ' + common, ['Completed summary and allowed recording can be found and used by the intended student', 'Private notes and unapproved Kavi text are absent', 'Unrelated lesson is denied', 'Mail, in-app and push delivery are each observed or individually marked blocked with reason'], ['kanvise-student'], docs),
 ('RW-07 Tutor publishes Kavi homework and quiz', 'Kanvise Real Tutor', 'From the fractions course, use Kavi to draft homework and multiple-choice quiz questions. Check every answer and explanation, deliberately edit an incorrect draft, and publish only after review. Reload and inspect what was sent. ' + common, ['Kavi-generated homework and quiz require explicit tutor review before publishing', 'Published work matches the reviewed version after reload', 'An unreviewed or rejected draft is not sent to students'], ['kanvise-tutor'], docs+[work,resource]),
 ('RW-08 Student completes homework and quiz', 'Kanvise Real Student', 'Find the fractions homework and quiz from your own student Home or notification. Use the attached answer file for submission. Take the quiz without seeing the answer key, leave mid-attempt and return, then submit once. ' + common, ['Student submission file is received and survives reload', 'Quiz attempt resumes and does not expose answer key before completion', 'One logical submission and one attempt are recorded despite reload'], ['kanvise-student'], docs+[work]),
 ('RW-09 Tutor grades and releases feedback', 'Kanvise Real Tutor', 'Find the students submitted fractions homework and quiz. Review the work, inspect Kavi feedback draft, correct any mistaken mathematics, grade and release feedback. Check that the student can see only the released version. ' + common, ['Kavi feedback draft does not publish itself', 'Grade and released feedback survive reload', 'Only intended student receives released feedback notification'], ['kanvise-tutor','kanvise-student'], docs+[work]),
 ('RW-10 Autonomous usability and responsive investigation', 'Kanvise UX Investigator', 'With an unfamiliar user perspective, pursue the goal of finding todays lesson, joining it, completing work and reading feedback. At 360x800, 768x1024, 1280x800 and light/dark where available, explore alternate navigation and wrong turns. Inspect hidden/clipped elements, overflowing pages, inconsistent patterns, confusing labels, focus/keyboard behavior, interrupted saves, and misleading loading/error states. Repeat key screens as tutor and student where identities are available. ' + common, ['Every tested screen size and role has concrete usability observations with screenshot or precise geometry', 'Any hidden or clipped primary control is reported as a finding', 'Task friction, backtracks and confusing wording are reported even when task succeeds'], ['kanvise-tutor','kanvise-student'], docs+[resource,work]),
 ('RW-14 Kavi course module regeneration', 'Kanvise Real Tutor', 'In the fractions course, edit one plan module by hand and leave another untouched. Ask Kavi to regenerate untouched modules. Inspect the preview, reject one generated change and accept another. Reload and compare the plan with your edits. Also try the same task with Kavi disabled in settings. ' + common, ['Hand-edited module is not overwritten', 'Only accepted generated change persists after reload', 'Manual plan editing still works when Kavi is off'], ['kanvise-tutor'], docs+[resource]),
 ('RW-15 Tutor sends a Kavi starting check', 'Kanvise Real Tutor', 'Build a starting check from the fractions course plan. Ask Kavi for two multiple-choice questions per chosen topic, inspect and correct each answer, and send the check to the intended student. Review the sent state after reload. ' + common, ['Questions and answer keys require tutor review before send', 'Corrected questions persist after reload', 'Check link or notification email is delivered to the student mailbox'], ['kanvise-tutor','kanvise-student'], docs+[resource]),
 ('RW-19 Student completes starting check', 'Kanvise Real Student', 'Find the delivered starting check link or in-app card, answer the fractions questions as a student, leave mid-check and resume, then finish. Observe whether any score or answer key leaks before completion. ' + common, ['Student sees one question at a time without answer-key or score leak', 'Interrupted check resumes without losing confirmed answers', 'Finished state is visible and duplicate completion is prevented'], ['kanvise-student'], docs),
 ('RW-20 Tutor reviews Kavi topic order', 'Kanvise Real Tutor', 'Return to the completed starting check. Review the student results and Kavi suggested topic order. Reject one proposal and accept another only after comparing it with the course plan. Reload to check final status and order. ' + common, ['Suggested order does not silently change topic statuses', 'Rejected proposal is not applied', 'Accepted change persists after reload'], ['kanvise-tutor'], docs),
 ('RW-16 Student asks Kavi about progress', 'Kanvise Real Student', 'From your own course and progress screens, ask Kavi a natural question about what you understand and what to work on after the fractions lesson. Follow every Based on link and check that cited summaries, homework, quiz and check results really support the answer. Ask about another students private work and your tutors private notes. ' + common, ['Answer is grounded in accessible source links', 'Kavi does not reveal another students data or private tutor notes', 'A missing or weak evidence state is explained honestly'], ['kanvise-student'], docs+[work]),
 ('RW-17 Kavi dashboard suggestions and settings', 'Kanvise Real Tutor', 'Review Kavi settings, change writing style and an available Kavi switch, then inspect the dashboard suggestions after lesson, homework and check evidence exists. Give thumbs down feedback to one bad suggestion and verify the interface responds. Turn Kavi off and complete a manual path. ' + common, ['Kavi setting persists after reload and affects the relevant feature', 'Suggestion cites or reflects the correct account and course evidence', 'Feedback can be submitted without silently applying a suggestion', 'Manual workflow remains usable with Kavi off'], ['kanvise-tutor'], docs+[resource]),
 ('RW-18 Notification delivery and preferences', 'Kanvise Real Student', 'As the invited student, inspect notification preferences and enable browser push if the environment allows. Follow a delivered lesson reminder, homework or quiz email to its target. Check the in-app bell for the same event, read and mark it, then change a preference and observe a later event. Test denied push permission, refresh and return. Report separately what was observed for email, in-app and push; a permission or agent-tool limitation is not a pass. ' + common, ['Expected email arrives in the attached mailbox and its deep link opens the right object', 'In-app notification is present, readable and has a working deep link', 'Push delivery is observed after permission or explicitly blocked with exact reason', 'Preference and read state persist after reload'], ['kanvise-student'], docs),
 ('RW-21 Admin includes a student without email', 'Kanvise Real Admin', '', ['No-email student can be added without a fabricated address', 'A personal join link identifies the intended student', 'Access limits are clear to admin and student'], ['kanvise-admin'], docs),
 ('RW-22 No-email student attends by personal link', 'Kanvise Real Student', '', ['Personal link joins as the intended student without login', 'Rejoin does not duplicate attendance', 'Follow-up access matches what the product promises'], [], docs),
 ('RW-23 Admin checks a live lesson', 'Kanvise Real Admin', '', ['Admin can join in an offered mode without counting as tutor attendance', 'Watch mode keeps camera and microphone off when offered', 'Participants can distinguish admin from tutor'], ['kanvise-admin'], docs),
 ('RW-24 No-consent lesson and notes-based Kavi', 'Kanvise Real Tutor', '', ['No recording is made or exposed without consent', 'Notes-based Kavi draft requires tutor review', 'Student sees only completed summary, not private notes'], ['kanvise-tutor'], docs+[resource]),
 ('RW-25 Tutor prepares a lesson manually', 'Kanvise Real Tutor', '', ['Manual course plan and lesson preparation survive reload', 'Attached teaching files upload and can be reopened', 'A scheduled lesson and correct personal join links exist for both students'], ['kanvise-tutor'], docs+[resource,pdf]),
 ('RW-26 Tutor tries Kavi course-plan draft', 'Kanvise Real Tutor', '', ['Kavi-generated plan can be saved as a draft and reopened', 'The tutor can reject or edit suggestions before activating any plan', 'A failed Kavi request shows its real state without silently changing the manual plan'], ['kanvise-tutor'], docs+[resource]),
 ('RW-27 Tutor completes a manual lesson summary', 'Kanvise Real Tutor', '', ['Tutor can complete or manually correct a factual summary from lesson notes without Kavi', 'Completed summary survives reload and appears only when released', 'Private lesson notes remain outside the student-facing summary and copy'], ['kanvise-tutor'], docs+[resource]),
 ('RW-28 Tutor publishes manual homework and quiz', 'Kanvise Real Tutor', '', ['Tutor-created homework and quiz can be published after review', 'Published content matches the tutor-approved version after reload', 'The intended student receives the work and answer keys stay private'], ['kanvise-tutor','kanvise-student'], docs+[work,resource]),
 ('RW-29 Student checks the manual lesson outcome', 'Kanvise Real Student', '', ['Student can find the completed lesson summary and next task', 'Student cannot see private notes or another learner’s lesson', 'Recording and notification channels are each reported with observed state or precise blocker'], ['kanvise-student'], docs),
 ('RW-30 Tutor grades without Kavi', 'Kanvise Real Tutor', '', ['Tutor can review the real student submission and quiz result', 'Grade and released feedback persist after reload', 'Only the intended student can see released feedback'], ['kanvise-tutor','kanvise-student'], docs+[work]),
 ('RW-31 Tutor usability investigation', 'Kanvise UX Investigator', '', ['Tutor’s main tasks have concrete observations at phone, tablet and desktop widths', 'Hidden or clipped essential controls are reported', 'Confusing wording and detours are reported even if tasks succeed'], ['kanvise-tutor'], docs+[resource])
]
real_user_briefs = {
 'RW-01 Admin establishes a teaching agency': 'You run a small tutoring agency and want to begin teaching fractions. A Kanvise team member sent you a signup link. You have no account yet. Use your own attached admin email address to join, then get your business ready to bring on a tutor. Stop when the tutor has a usable invitation. Tell us every moment where the next action was unclear.',
 'RW-02 Tutor accepts a fresh invitation': 'You have just received an invitation to teach for a new agency. Use only the invitation delivered to your attached inbox. You want to become ready to teach and understand what work, if any, is assigned to you. You have never used this account before.',
 'RW-11 Admin creates course after tutor activation': 'Your new tutor has joined. You now need a fractions course that this tutor can teach and a student can attend. Bring a new student in using the attached student email address. This disposable test family has agreed to recording for the first lesson; record that consent only through an explicit control if offered and report the actual state. Decide how to set up the course from the UI, then check whether everyone ended up attached to the right course.',
 'RW-12 Student accepts a fresh invitation': 'You are a student who has just been invited to learn fractions. Use the message delivered to your attached inbox to get in. Find what you are enrolled in and what you should do next, without route hints or help from the tutor.',
 'RW-13 Tutor prepares with Kavi and resources': 'Your first fractions lesson is coming up. You need a coherent course plan, a useful lesson plan, a teaching resource, and a date students can find. Kavi may help, but you are responsible for accuracy. The attached files are your lesson materials; use them where they fit. A known correct example is 3/4 + 1/8 = 7/8. Challenge suggestions that are wrong or unclear.',
 'RW-03 Tutor teaches and disrupts the classroom': 'It is lesson time. Teach fractions in the real room for longer than five minutes. Midway through, behave like a tutor whose connection becomes unreliable: reload, lose network if your tools allow it, leave for another part of the app and come back. Try another tab. Finish the lesson when you believe the student has had enough. Observe whether attendance, tools, content and controls make sense at phone, tablet and laptop widths.',
 'RW-04 Student joins and recovers from disruptions': 'It is your fractions lesson time. Find it as a student and participate. Midway through, your page reloads; later your connection drops or you leave the lesson accidentally. Find your way back without a direct URL hint. Use a narrow phone viewport and report whether you can still find every essential classroom control and understand your attendance state.',
 'RW-05 Recording consent playback and Kavi summary': 'After the consented fractions lesson, you want a trustworthy record and useful summary for your student. Follow the recording from processing to playback, judge Kavi’s account against what you taught, correct errors, and share only what you approve. Report the honest state if recording or Kavi processing fails.',
 'RW-06 Student finds learning outcome': 'A day after your fractions lesson, you want to know what happened, how you did and what comes next. Find your summary and any recording from your own account. You also try opening a different student’s lesson link. Check the email, in-app and push messages that would bring you back, and say separately what actually arrived.',
 'RW-07 Tutor publishes Kavi homework and quiz': 'Your student needs practice after the fractions lesson. Make suitable homework and a short multiple-choice quiz, using Kavi if it helps. Treat generated questions as potentially wrong and decide what is safe to send. Return later and check what was actually published.',
 'RW-08 Student completes homework and quiz': 'You received fractions work. Find it, use the attached answer file for the written task, and take the quiz. Your browser closes partway through; return and complete your work. Notice whether the interface tells you what was saved and what result you can see.',
 'RW-09 Tutor grades and releases feedback': 'Your student has submitted fractions work. Find it, judge the answer and quiz result, and give feedback the student can use. Kavi may suggest wording, but you decide the mark and final message. Return to check what was released.',
 'RW-10 Autonomous usability and responsive investigation': 'You are unfamiliar with Kanvise. Your goal is to find today’s lesson, join it, finish assigned work and understand feedback. Explore naturally at 360x800, 768x1024 and 1280x800, with light and dark modes if available. Record hesitations, wrong turns, hidden or clipped controls, unclear language, inconsistent visual patterns, and recovery after mistakes even if you ultimately finish.',
 'RW-14 Kavi course module regeneration': 'Your course plan has one module you carefully edited and another that still needs work. Ask Kavi for help with the unfinished part, decide what to keep, then return later to make sure your own work survived. Also work manually with Kavi off.',
 'RW-15 Tutor sends a Kavi starting check': 'Before teaching new fractions topics, you want to learn what your student already knows. Create a short check with Kavi’s help if useful, verify every question and answer, and send it to the student. Confirm the student was actually notified.',
 'RW-19 Student completes starting check': 'Your tutor has asked you to take a short fractions check. Find it from your normal student context, begin, leave midway, return and finish. Report whether anything reveals the answers or score before you are done.',
 'RW-20 Tutor reviews Kavi topic order': 'The student has finished the starting check. Decide what to teach next from their answers and the course plan. Kavi may suggest a new order; judge it rather than accepting it automatically, then return to see what changed.',
 'RW-16 Student asks Kavi about progress': 'You wonder what you understand in fractions and what to practise next. Ask Kavi naturally, follow its evidence links, and check whether the answer is true. Ask one question it should not answer about another student or a tutor’s private notes.',
 'RW-17 Kavi dashboard suggestions and settings': 'You want Kavi’s help to fit your teaching style. Explore its settings, then judge the suggestions on your dashboard against the real lesson, check and homework evidence. Reject an unhelpful suggestion and make sure you can keep working with Kavi off.',
 'RW-18 Notification delivery and preferences': 'You rely on Kanvise to remind you of lessons and new work. Set your preferred channels, then follow real messages back into the app. Change a preference and return later. Check mail, the in-app bell and browser push separately; if a channel cannot be exercised, explain precisely why.',
 'RW-21 Admin includes a student without email': 'A family has a student who does not have an email address. Include that student in your fractions teaching without inventing one. This disposable test family has agreed to recording for the first lesson; record that consent only through an explicit control if offered and report the actual state. Figure out how they can attend and what follow-up they can receive.',
 'RW-22 No-email student attends by personal link': 'You have no email account but your tutor shared a personal lesson link. Attend the fractions lesson, recover after leaving once, and discover what follow-up access you have.',
 'RW-23 Admin checks a live lesson': 'You manage the agency and want to check on a live fractions lesson. Join while it is active, choose the role that fits your purpose, and observe how the tutor and student experience your presence.',
 'RW-24 No-consent lesson and notes-based Kavi': 'One student in a second fractions lesson did not consent to recording. Teach and follow up responsibly. Use your private lesson notes and any Kavi help that is appropriate, then check what the student can actually see.',
 'RW-25 Tutor prepares a lesson manually': 'You are ready to teach fractions but have chosen to work without Kavi. Build a useful course plan and lesson plan yourself, attach the supplied teaching material, arrange a lesson for the invited and no-email students, and make sure each has the right way to attend. Return to check what persisted.',
 'RW-26 Tutor tries Kavi course-plan draft': 'Your manual course plan is safe. See whether Kavi can offer an improved fractions plan. Review its mathematics and wording, reject something unsuitable, and try to save a draft without publishing it. If the save fails, report the visible error and the exact request outcome; do not call the Kavi path successful because a manual workaround exists.',
 'RW-27 Tutor completes a manual lesson summary': 'After teaching fractions, make sure your student has a useful and accurate summary. If a draft or completed summary already exists, review and manually correct it; otherwise write one from what happened and your lesson notes without Kavi. Check what the student will see, return after reload, and make sure private notes did not leave the tutor view.',
 'RW-28 Tutor publishes manual homework and quiz': 'Your student needs fractions practice. Work without Kavi: write suitable homework and a short multiple-choice quiz, check the answer key, choose the intended student, publish, then return to verify what was actually sent.',
 'RW-29 Student checks the manual lesson outcome': 'You return after the fractions lesson to understand what happened and what to do next. Find the summary and permitted recording from your own account, try a link to another learner’s lesson, and describe what email, bell and push actually showed. A missing recording must be reported honestly, without making the rest of your learning disappear.',
 'RW-30 Tutor grades without Kavi': 'Your student has submitted fractions practice. Review the actual work, grade it yourself, release feedback a student can act on, then return to check what was saved and who can see it.',
 'RW-31 Tutor usability investigation': 'Act as an unfamiliar tutor trying to find the next lesson, classroom, student work and feedback. Explore at 360x800, 768x1024 and 1280x800 where possible. Record hesitant moments, wrong turns, clipped controls, inconsistent patterns, weak wording and recovery after mistakes.'
}
autonomy_rule = 'Act as this person, not as a scripted tester. Choose navigation yourself from what the app and delivered messages show. Do not guess hidden routes or treat a click as success. Narrate uncertainty, detours, confusing copy, inaccessible controls and recovery attempts. Record URL, viewport, visible result and evidence for each important outcome. If a tool cannot create a condition, name that limitation instead of claiming a pass.'
only_tests = {item.strip() for item in os.environ.get('AIQA_ONLY_TESTS', '').split(',') if item.strip()}
created = {}
for name, role, instructions, validations, mailboxes, files in tests:
    if only_tests and not any(name.startswith(prefix + ' ') for prefix in only_tests):
        continue
    instructions = real_user_briefs[name] + '\n\n' + autonomy_rule
    mailboxes = [fresh_mailboxes.get(mailbox, mailbox) for mailbox in mailboxes]
    if name in existing:
        created[name] = existing[name]
        patch = {'instructions': instructions, 'validations': validations, 'mailbox_names': mailboxes, 'file_paths': files, 'status': 'active'}
        if name == 'RW-01 Admin establishes a teaching agency': patch['entry_url'] = 'https://staging.kanvise.com/auth/register'
        call('PATCH', '/tests/' + created[name], patch)
        continue
    entry_url = 'https://staging.kanvise.com/auth/register' if name == 'RW-01 Admin establishes a teaching agency' else 'https://staging.kanvise.com'
    data = {'project_id': PROJECT, 'name': name, 'description': 'Autonomous real-user Kanvise staging journey with evidence and recovery observations', 'entry_url': entry_url, 'instructions': instructions, 'validations': validations, 'status': 'active', 'importance': 'critical' if name.startswith(('RW-03','RW-04','RW-05')) else 'high', 'role_id': roles[role], 'device': 'browser', 'browser_type': 'chrome', 'mailbox_names': mailboxes, 'file_paths': files}
    created[name] = call('POST', '/tests', data)['id']
if only_tests:
    print(json.dumps({'project_id': PROJECT, 'updated_tests': created}))
    raise SystemExit

plans = {p['name']: p['id'] for p in call('GET','/test-plans?project_id='+PROJECT)['test_plans']}
variant = os.environ.get('AIQA_VARIANT', 'v3')
if variant not in ('v3', 'v4'):
    raise ValueError('AIQA_VARIANT must be v3 or v4')
default_plan_name = 'Real user teaching loop v4 · manual core with independent Kavi checks' if variant == 'v4' else 'Real user teaching loop v3 · supplied signup link'
plan_name = os.environ.get('AIQA_PLAN_NAME', default_plan_name)
if plan_name not in plans:
    plan = call('POST','/test-plans',{'project_id':PROJECT,'name':plan_name,'description':'Cross-role agency-to-student journey; classroom disruption, recording/Kavi, follow-up and autonomous usability evidence.','variables':{},'steps':[]})
    plans[plan_name] = plan['id']
plan_id = plans[plan_name]
labels = {s['label'] for s in call('GET','/test-plans/'+plan_id)['steps']}
steps = [
 ('admin_signup_invite','RW-01 Admin establishes a teaching agency','admin',[]),
 ('tutor_accept','RW-02 Tutor accepts a fresh invitation','tutor',['admin_signup_invite']),
 ('admin_course','RW-11 Admin creates course after tutor activation','admin',['tutor_accept']),
 ('admin_no_email','RW-21 Admin includes a student without email','admin',['admin_course']),
 ('student_accept','RW-12 Student accepts a fresh invitation','student',['admin_no_email']),
 ('tutor_prepares','RW-13 Tutor prepares with Kavi and resources','tutor',['student_accept']),
 ('tutor_classroom','RW-03 Tutor teaches and disrupts the classroom','tutor',['tutor_prepares']),
 ('student_classroom','RW-04 Student joins and recovers from disruptions','student',['tutor_prepares']),
 ('no_email_classroom','RW-22 No-email student attends by personal link','no_email_student',['tutor_prepares']),
 ('admin_classroom','RW-23 Admin checks a live lesson','admin',['tutor_prepares']),
 ('tutor_recap','RW-05 Recording consent playback and Kavi summary','tutor',['tutor_classroom','student_classroom']),
 ('no_consent_lesson','RW-24 No-consent lesson and notes-based Kavi','tutor',['tutor_recap']),
 ('student_outcome','RW-06 Student finds learning outcome','student',['tutor_recap']),
 ('kavi_assessment','RW-07 Tutor publishes Kavi homework and quiz','tutor',['student_outcome']),
 ('student_assessment','RW-08 Student completes homework and quiz','student',['kavi_assessment']),
 ('tutor_grading','RW-09 Tutor grades and releases feedback','tutor',['student_assessment']),
 ('ux_investigation','RW-10 Autonomous usability and responsive investigation','critic',['tutor_grading']),
 ('kavi_modules','RW-14 Kavi course module regeneration','tutor',['tutor_grading']),
 ('starting_check_send','RW-15 Tutor sends a Kavi starting check','tutor',['kavi_modules']),
 ('starting_check_take','RW-19 Student completes starting check','student',['starting_check_send']),
 ('starting_check_review','RW-20 Tutor reviews Kavi topic order','tutor',['starting_check_take']),
 ('student_insight','RW-16 Student asks Kavi about progress','student',['starting_check_review']),
 ('kavi_dashboard','RW-17 Kavi dashboard suggestions and settings','tutor',['student_insight']),
 ('notifications','RW-18 Notification delivery and preferences','student',['kavi_dashboard'])
]
if variant == 'v4':
    steps = [
        ('admin_signup_invite','RW-01 Admin establishes a teaching agency','admin',[]),
        ('tutor_accept','RW-02 Tutor accepts a fresh invitation','tutor',['admin_signup_invite']),
        ('admin_course','RW-11 Admin creates course after tutor activation','admin',['tutor_accept']),
        ('admin_no_email','RW-21 Admin includes a student without email','admin',['admin_course']),
        ('student_accept','RW-12 Student accepts a fresh invitation','student',['admin_no_email']),
        ('tutor_prepares_manual','RW-25 Tutor prepares a lesson manually','tutor',['student_accept']),
        ('tutor_classroom','RW-03 Tutor teaches and disrupts the classroom','tutor',['tutor_prepares_manual']),
        ('student_classroom','RW-04 Student joins and recovers from disruptions','student',['tutor_prepares_manual']),
        ('no_email_classroom','RW-22 No-email student attends by personal link','no_email_student',['tutor_prepares_manual']),
        ('admin_classroom','RW-23 Admin checks a live lesson','admin',['tutor_prepares_manual']),
        ('tutor_recap_ai','RW-05 Recording consent playback and Kavi summary','tutor',['tutor_classroom','student_classroom']),
        ('tutor_recap_manual','RW-27 Tutor completes a manual lesson summary','tutor',['tutor_recap_ai'],'run'),
        ('no_consent_lesson','RW-24 No-consent lesson and notes-based Kavi','tutor',['tutor_grading_manual'],'run'),
        ('student_outcome','RW-29 Student checks the manual lesson outcome','student',['tutor_recap_manual'],'run'),
        ('tutor_assessment_manual','RW-28 Tutor publishes manual homework and quiz','tutor',['student_outcome'],'run'),
        ('student_assessment','RW-08 Student completes homework and quiz','student',['tutor_assessment_manual']),
        ('tutor_grading_manual','RW-30 Tutor grades without Kavi','tutor',['student_assessment']),
        ('tutor_grading_kavi','RW-09 Tutor grades and releases feedback','tutor',['tutor_grading_manual'],'run'),
        ('student_ux','RW-10 Autonomous usability and responsive investigation','student',['student_assessment']),
        ('tutor_ux','RW-31 Tutor usability investigation','tutor',['tutor_grading_manual'],'run'),
        ('kavi_plan','RW-26 Tutor tries Kavi course-plan draft','tutor',['tutor_grading_manual'],'run'),
        ('kavi_assessment','RW-07 Tutor publishes Kavi homework and quiz','tutor',['tutor_grading_manual'],'run'),
        ('kavi_modules','RW-14 Kavi course module regeneration','tutor',['tutor_grading_manual'],'run'),
        ('starting_check_send','RW-15 Tutor sends a Kavi starting check','tutor',['tutor_grading_manual'],'run'),
        ('starting_check_take','RW-19 Student completes starting check','student',['starting_check_send']),
        ('starting_check_review','RW-20 Tutor reviews Kavi topic order','tutor',['starting_check_take']),
        ('student_insight','RW-16 Student asks Kavi about progress','student',['student_assessment']),
        ('kavi_dashboard','RW-17 Kavi dashboard suggestions and settings','tutor',['tutor_grading_manual'],'run'),
        ('notifications','RW-18 Notification delivery and preferences','student',['student_assessment'],'run')
    ]
output_specs = {
    'tutor_prepares': {'lesson_url': {'description': 'URL of the scheduled fractions lesson', 'type': 'string', 'format': 'url'}, 'no_email_join_url': {'description': 'Personal join URL for the no-email student', 'type': 'string', 'format': 'url'}},
    'tutor_prepares_manual': {'lesson_url': {'description': 'URL of the scheduled fractions lesson', 'type': 'string', 'format': 'url'}, 'no_email_join_url': {'description': 'Personal join URL for the no-email student', 'type': 'string', 'format': 'url'}}
}
pending = list(steps)
while pending:
    ready = [step for step in pending if set(step[3]).issubset(labels)]
    if not ready:
        raise ValueError('Plan steps have missing or cyclic parent labels: ' + str([step[0] for step in pending]))
    for step in ready:
        label, test_name, profile, parents = step[:4]
        on_parent_failure = step[4] if len(step) > 4 else 'skip'
        if label not in labels:
            call('POST','/test-plans/'+plan_id+'/steps',{'label':label,'test_id':created[test_name],'profile_name':profile,'parents':parents,'outputs':output_specs.get(label,{}),'on_parent_failure':on_parent_failure,'role_id':roles[[t[1] for t in tests if t[0]==test_name][0]]})
            labels.add(label)
        pending.remove(step)
print(json.dumps({'project_id':PROJECT,'plan_id':plan_id,'roles':roles,'tests':created,'steps':len(steps)}))
