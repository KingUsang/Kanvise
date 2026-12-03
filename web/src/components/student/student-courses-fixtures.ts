import type { StudentCourseCard, StudentCoursePage } from '@/lib/student-courses'

const CHEN = { id: 's1', name: 'Chen Maths' }
const BRIGHT = { id: 's2', name: 'Bright Minds Academy' }
const MICHAEL = { id: 't1', first_name: 'Michael', last_name: 'Chen' }

export const STUDENT_COURSES: StudentCourseCard[] = [
  { id: 'c1', name: 'Algebra 1 Small Group', subject: 'Maths', colour: 'indigo', account: CHEN, tutors: [MICHAEL], progress: { covered: 12, total: 32 }, next_topic: 'Factorising' },
  { id: 'c2', name: 'GCSE Geometry', subject: 'Maths', colour: 'teal', account: CHEN, tutors: [MICHAEL], progress: null, next_topic: null },
  { id: 'c3', name: 'Physics: Forces', subject: 'Physics', colour: 'amber', account: BRIGHT, tutors: [{ id: 't2', first_name: 'Bea', last_name: 'Bright' }, { id: 't3', first_name: 'Sam', last_name: 'Okoro' }], progress: { covered: 0, total: 14 }, next_topic: 'Speed and velocity' },
]

export const STUDENT_COURSES_ONE_TUTOR = STUDENT_COURSES.filter((course) => course.account.id === 's1')

export const STUDENT_COURSE_PAGE: StudentCoursePage = {
  course: { id: 'c1', name: 'Algebra 1 Small Group', subject: 'Maths', colour: 'indigo', account: CHEN, tutors: [MICHAEL] },
  plan: {
    covered: 12,
    total: 32,
    next_topic: 'Factorising',
    modules: [
      {
        id: 'm1', title: 'Expressions', description: 'Working with letters and numbers.', topics: [
          { id: 'p1', title: 'Simplifying expressions', status: 'knows_it' },
          { id: 'p2', title: 'Expanding brackets', status: 'taught' },
          { id: 'p3', title: 'Factorising', status: 'next' },
          { id: 'p4', title: 'Substitution', status: 'none' },
        ],
      },
      {
        id: 'm2', title: 'Equations', description: null, topics: [
          { id: 'p5', title: 'Solving linear equations', status: 'taught' },
          { id: 'p6', title: 'Simultaneous equations', status: 'none' },
        ],
      },
    ],
  },
  resources: [
    { kind: 'file', file: { id: 'f1', title: 'Algebra revision notes', file_name: 'algebra.pdf', file_type: 'pdf', kind: 'pdf', size_bytes: 482000, created_at: '2026-11-20T10:00:00Z' } },
    { kind: 'folder', folder: { id: 'g1', name: 'Worksheets', files: [
      { id: 'f2', title: 'Brackets worksheet', file_name: 'brackets.docx', file_type: 'docx', kind: 'document', size_bytes: 91000, created_at: '2026-11-22T10:00:00Z' },
      { id: 'f3', title: 'Factorising practice', file_name: 'factorising.pdf', file_type: 'pdf', kind: 'pdf', size_bytes: 210000, created_at: '2026-11-25T10:00:00Z' },
    ] } },
  ],
}

export const STUDENT_COURSE_NO_PLAN: StudentCoursePage = { ...STUDENT_COURSE_PAGE, plan: null }
export const STUDENT_COURSE_NO_FILES: StudentCoursePage = { ...STUDENT_COURSE_PAGE, resources: [] }
