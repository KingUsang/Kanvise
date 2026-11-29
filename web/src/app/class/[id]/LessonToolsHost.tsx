'use client'

/**
 * The slot for the Lesson tools content (07 CR-03). ClassroomLayout decides where it
 * shows (docked beside the room, or in a sheet). The lesson card, Lesson plan, Last
 * lesson, Notes, Students and the admin line arrive here in the Lesson tools step.
 */
export default function LessonToolsHost({ classId }: { classId: string }) {
  return (
    <section data-lesson-tools={classId} aria-label="Lesson tools content">
      <h2 className="text-base font-semibold text-[#180d62]">Lesson tools</h2>
    </section>
  )
}
