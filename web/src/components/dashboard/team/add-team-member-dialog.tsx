'use client'

import { useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { addTeamMember, existingPersonOf, type AddPersonValues } from '@/lib/team-api'
import { addFailureMessage, emptyPerson, NameAndEmailFields, validatePerson, type PersonErrors } from '@/components/dashboard/tutors/tutor-dialogs'

/** Add team member (TM-08): an admin invitation. */
type Props = { open: boolean; agencyName: string; onClose: () => void; onAdded: () => void }

export function AddTeamMemberDialog(props: Props) {
  return props.open ? <AddTeamMemberForm {...props} /> : null
}

function AddTeamMemberForm({ open, agencyName, onClose, onAdded }: Props) {
  const [values, setValues] = useState<AddPersonValues>(() => emptyPerson())
  const [errors, setErrors] = useState<PersonErrors>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  async function submit() {
    const found = validatePerson(values)
    setErrors(found)
    setFailure(null)
    if (Object.keys(found).length) return
    setPending(true)
    try {
      await addTeamMember(values)
      onAdded()
      onClose()
    } catch (error) {
      setFailure(existingPersonOf(error) ? `${addFailureMessage(error, '')}` : addFailureMessage(error, "We couldn't add this team member. Try again."))
    } finally {
      setPending(false)
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      busy={pending}
      title="Add team member"
      subtitle={`Team members can manage everything in ${agencyName || 'your agency'}, including every course, lesson and student.`}
      footer={<><Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button><Button variant="primary" pending={pending} onClick={() => void submit()}>Add team member</Button></>}
    >
      <form onSubmit={(event) => { event.preventDefault(); void submit() }} noValidate className="space-y-4">
        {failure ? <Alert>{failure}</Alert> : null}
        <NameAndEmailFields values={values} errors={errors} onChange={(patch) => setValues((current) => ({ ...current, ...patch }))} autoFocus agencyName={agencyName} />
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true">Add team member</button>
      </form>
    </ModalDialog>
  )
}
