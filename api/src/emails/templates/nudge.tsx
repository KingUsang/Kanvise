import { Text } from '@react-email/components'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailHeading, templateStyles } from './shared'
import type { EmailFooter } from '../footer'
import type { NudgeStep } from '../../jobs/nudge-rules'

type Copy = {
  subject: string
  headline: string
  bubble: string
  lines: string[]
  button: string
  signOff: string
}

/**
 * Kavi's early-access nudges, in the voice of the archived Product Email
 * Library: hook, context, why it matters, one button. A step that repeats takes
 * the next entry. Only say what the app really does.
 */
const COPY: Record<NudgeStep, Copy[]> = {
  setup_questions: [
    {
      subject: 'We were just getting to know each other 👀',
      headline: 'You left me hanging.',
      bubble: 'Five quick questions. That’s it.',
      lines: ['You got in, and then you vanished before my questions. Rude, but I forgive you. 😂', 'Answer them and your workspace is set up around how you actually teach.'],
      button: 'Finish setting up',
      signOff: 'Waiting right here. Kavi 💛',
    },
    {
      subject: 'About a minute. I timed it. (Roughly.)',
      headline: 'One minute, then you’re in.',
      bubble: 'Shorter than finding last week’s lesson in your chats.',
      lines: ['Your Kanvise workspace is still half set up.', 'Tap through the questions and you can put your next lesson on the calendar straight after.'],
      button: 'Answer the questions',
      signOff: 'Go on. Kavi 💛',
    },
    {
      subject: 'Skip the hard thinking. Use the defaults 😌',
      headline: 'No perfect answers needed.',
      bubble: 'There’s a “defaults” button. I won’t tell.',
      lines: ['If the questions put you off, you don’t have to answer them all. Continue with defaults and carry on.', 'You came here to teach, not to fill in forms.'],
      button: 'Get me in',
      signOff: 'See you inside. Kavi 💛',
    },
    {
      subject: 'Did something get in the way?',
      headline: 'Be honest with me.',
      bubble: 'I can take it. 👀',
      lines: ['You started setting up Kanvise and stopped. If something was confusing or broken, just reply to this email.', 'A real person on our team reads it.'],
      button: 'Try again',
      signOff: 'I’ll be reading. Kavi 💛',
    },
  ],
  first_lesson: [
    {
      subject: 'Your calendar is looking very free 👀',
      headline: 'One real lesson. That’s the move.',
      bubble: 'Not a test one. The one you’re actually teaching.',
      lines: ['Think of your next lesson. Yes, that one.', 'Put it on Kanvise. You can add your student on the way, and they get the join link by email.'],
      button: 'Schedule it',
      signOff: 'Let’s see what happens. Kavi 💛',
    },
    {
      subject: 'No more “please resend the link” 😂',
      headline: 'Let your student find the lesson.',
      bubble: 'One link, in one place.',
      lines: ['You know the message. “Sir, which link?” “Ma, is class still holding?”', 'Schedule the lesson on Kanvise and your student has the time and the link without asking you.'],
      button: 'Schedule a lesson',
      signOff: 'You’ve got this. Kavi 💛',
    },
    {
      subject: 'Teaching for money? Let them pay with a link 💸',
      headline: 'Lesson and payment, together.',
      bubble: 'Chasing payment is not a subject you teach.',
      lines: ['When you schedule a lesson, choose Paid and you get a payment link to send.', 'Teaching for free? Carry straight on.'],
      button: 'Try it with one lesson',
      signOff: 'Go get it. Kavi 💛',
    },
    {
      subject: 'What’s stopping you? Genuinely asking.',
      headline: 'Tell me what’s in the way.',
      bubble: 'Your old way works. I get it.',
      lines: ['Maybe the timing is off, maybe your student prefers another app, maybe something here made no sense.', 'Reply and tell us which. We’ll help you get your first lesson in, or fix what’s annoying.'],
      button: 'Or schedule one now',
      signOff: 'I’ll be reading. Kavi 💛',
    },
  ],
  classroom_check: [
    {
      subject: 'Before your student joins, check your mic 🎙️',
      headline: 'Test your classroom.',
      bubble: '“Can you hear me?” Let’s never say it.',
      lines: ['Your first lesson is on the calendar. Look at you.', 'Take one minute to check your camera, microphone and speakers. It’s a private room: nobody can join and nothing is recorded.'],
      button: 'Test classroom',
      signOff: 'Rehearsal time. Kavi 💛',
    },
    {
      subject: 'A one-minute rehearsal 👀',
      headline: 'Walk in like you’ve been here before.',
      bubble: 'Nobody’s watching. Promise.',
      lines: ['Open the test classroom and have a look around before lesson day.', 'Much better to find a sleepy microphone now than with a student waiting.'],
      button: 'Look around',
      signOff: 'You’ll be great. Kavi 💛',
    },
  ],
  next_lesson: [
    {
      subject: 'Same time next week? 👀',
      headline: 'Keep it going.',
      bubble: 'You taught here. I saw. 😌',
      lines: ['Nothing is booked for the next seven days.', 'Add your next lesson, and set it to repeat every week so you only do this once.'],
      button: 'Schedule the next one',
      signOff: 'Don’t break the run. Kavi 💛',
    },
    {
      subject: 'Your week has a lesson-shaped gap',
      headline: 'Who are you teaching next?',
      bubble: 'Put them on the calendar before you forget.',
      lines: ['Your student shouldn’t have to ask when the next lesson is.', 'Schedule it now and they get the time and the link.'],
      button: 'Add a lesson',
      signOff: 'See you in class. Kavi 💛',
    },
    {
      subject: 'Still teaching, just not here? 👀',
      headline: 'I miss the action.',
      bubble: 'Tell me if I did something wrong.',
      lines: ['If you’ve gone back to your old way for a reason, reply and tell us what it was.', 'If you just got busy, your next lesson takes a minute to add.'],
      button: 'Add my next lesson',
      signOff: 'I’ll be around. Kavi 💛',
    },
  ],
  your_week: [
    {
      subject: 'Your teaching week is lined up 👀',
      headline: 'Here’s your week.',
      bubble: 'Coffee first. Then this.',
      lines: ['{lessons} on your calendar for the next seven days.', 'Have a quick look, and check your students have what they need.'],
      button: 'See my lessons',
      signOff: 'Have a good one. Kavi 💛',
    },
  ],
}

export function nudgeCopy(step: NudgeStep, angle: number): Copy {
  const options = COPY[step]
  return options[angle % options.length]
}

export type NudgeEmailProps = {
  firstName: string
  step: NudgeStep
  angle: number
  lessonCount: number
  actionUrl: string
  logoUrl: string
  footer: EmailFooter
}

export function NudgeEmail({ firstName, step, angle, lessonCount, actionUrl, logoUrl, footer }: NudgeEmailProps) {
  const copy = nudgeCopy(step, angle)
  const lessons = lessonCount === 1 ? 'One lesson' : `${lessonCount} lessons`
  return (
    <BrandedLayout preview={copy.bubble} logoUrl={logoUrl} footer={footer}>
      <EmailHeading eyebrow="KAVI">{copy.headline}</EmailHeading>
      <Text style={templateStyles.copy}>Hey {firstName}!</Text>
      <Text style={{ ...templateStyles.copy, fontWeight: 700 }}>{copy.bubble}</Text>
      {copy.lines.map((line) => <Text key={line} style={templateStyles.copy}>{line.replace('{lessons}', lessons)}</Text>)}
      <EmailButton href={actionUrl}>{copy.button} →</EmailButton>
      <Text style={templateStyles.copy}>{copy.signOff}</Text>
    </BrandedLayout>
  )
}
