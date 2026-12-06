import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import WaitlistForm from "./WaitlistForm"

const trackLandingEvent = vi.fn()
vi.mock("@/lib/landing-analytics", () => ({
  trackLandingEvent: (...args: unknown[]) => trackLandingEvent(...args),
}))

const fetchMock = vi.fn()

function reply(status: number, body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }))
}

async function fillIn() {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText("Your name"), "Ada Obi")
  await user.type(screen.getByLabelText("Email"), "ada@example.com")
  await user.type(screen.getByLabelText("Your tutoring name"), "Ada Obi Tutoring")
  await user.click(screen.getByLabelText("Small groups"))
  return user
}

describe("WaitlistForm", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal("fetch", fetchMock)
  })
  afterEach(() => vi.unstubAllGlobals())

  it("explains each missing field and sends nothing", async () => {
    const user = userEvent.setup()
    render(<WaitlistForm />)
    await user.click(screen.getByRole("button", { name: "Get early access" }))

    expect(screen.getByText("Add your name so we know who to invite.")).toBeVisible()
    expect(screen.getByText("Add your email so we can send your invite.")).toBeVisible()
    expect(screen.getByText("Add the name you tutor under. Your own name is fine.")).toBeVisible()
    expect(screen.getByLabelText("Your name")).toHaveAttribute("aria-invalid", "true")
    expect(screen.getByLabelText("Your name")).toHaveFocus()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("rejects an email without an ending", async () => {
    const user = userEvent.setup()
    render(<WaitlistForm />)
    await user.type(screen.getByLabelText("Email"), "ada@example")
    await user.click(screen.getByRole("button", { name: "Get early access" }))
    expect(screen.getByText("Check your email address. It needs an @ and an ending like .com.")).toBeVisible()
  })

  it("joins through the waitlist proxy and shows the place in line", async () => {
    fetchMock.mockReturnValue(reply(201, { message: "Successfully joined the waitlist!", position: 1247, already_joined: false }))
    render(<WaitlistForm />)
    const user = await fillIn()
    await user.click(screen.getByRole("button", { name: "Get early access" }))

    expect(await screen.findByText("You're #1,247")).toBeVisible()
    expect(screen.getByRole("status")).toHaveFocus()
    expect(fetchMock).toHaveBeenCalledWith("/api/waitlist", expect.objectContaining({ method: "POST" }))
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      contact_name: "Ada Obi",
      contact_email: "ada@example.com",
      centre_name: "Ada Obi Tutoring",
      wants_beta_testing: true,
    })
    expect(trackLandingEvent).toHaveBeenCalledWith("waitlist_form_started")
    expect(trackLandingEvent).toHaveBeenCalledWith("waitlist_completed", { tutor_type: "groups", already_joined: false })
  })

  it("treats an email that is already on the list as joined", async () => {
    fetchMock.mockReturnValue(reply(409, { message: "You're already on the list!", position: 12, already_joined: true }))
    render(<WaitlistForm />)
    const user = await fillIn()
    await user.click(screen.getByRole("button", { name: "Get early access" }))

    expect(await screen.findByText("You're #12")).toBeVisible()
    expect(screen.getByText(/You had already joined, so your place is unchanged/)).toBeVisible()
  })

  it("asks people to wait when the API rate-limits them", async () => {
    fetchMock.mockReturnValue(reply(429, { error: "Too many requests. Please try again later.", code: "RATE_LIMITED" }))
    render(<WaitlistForm />)
    const user = await fillIn()
    await user.click(screen.getByRole("button", { name: "Get early access" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("Too many tries from this connection.")
    expect(screen.getByRole("button", { name: "Get early access" })).toBeEnabled()
  })

  it("keeps what was typed when the network fails", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"))
    render(<WaitlistForm />)
    const user = await fillIn()
    await user.click(screen.getByRole("button", { name: "Get early access" }))

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Check your connection and try again."))
    expect(screen.getByLabelText("Email")).toHaveValue("ada@example.com")
  })
})
