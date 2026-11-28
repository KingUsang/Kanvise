import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import ForgotPasswordPage from "./page"

const resetPasswordForEmail = vi.fn()
const verifyOtp = vi.fn()
const push = vi.fn()
const refresh = vi.fn()

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { resetPasswordForEmail, verifyOtp } }),
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
}))

describe("ForgotPasswordPage", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetPasswordForEmail.mockResolvedValue({ error: null })
    verifyOtp.mockResolvedValue({ data: { session: { access_token: "recovery-session" } }, error: null })
  })

  it("fills in the email from the link in the old-address notice", async () => {
    window.history.pushState({}, "", "/auth/forgot-password?email=old%40example.com")
    render(<ForgotPasswordPage />)
    await waitFor(() => expect(screen.getByLabelText("Email address")).toHaveValue("old@example.com"))
    window.history.pushState({}, "", "/")
  })

  it("sends a recovery email then verifies its six-digit code", async () => {
    const user = userEvent.setup()
    render(<ForgotPasswordPage />)

    await user.type(screen.getByLabelText("Email address"), "student@example.com")
    await user.click(screen.getByRole("button", { name: "Send recovery code" }))

    await waitFor(() => expect(resetPasswordForEmail).toHaveBeenCalledWith("student@example.com"))
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument()

    await user.type(screen.getByLabelText("Recovery code, digit 1 of 6"), "123456")
    await user.click(screen.getByRole("button", { name: "Verify code" }))

    await waitFor(() => expect(verifyOtp).toHaveBeenCalledWith({
      email: "student@example.com",
      token: "123456",
      type: "recovery",
    }))
    expect(push).toHaveBeenCalledWith("/auth/reset-password")
    expect(refresh).toHaveBeenCalled()
  }, 10_000)

  it("re-enables the form when the recovery request throws", async () => {
    resetPasswordForEmail.mockRejectedValue(new Error("network"))
    const user = userEvent.setup()
    render(<ForgotPasswordPage />)

    await user.type(screen.getByLabelText("Email address"), "student@example.com")
    await user.click(screen.getByRole("button", { name: "Send recovery code" }))

    expect(await screen.findByText(/couldn't send a recovery code/i)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Send recovery code" })).toBeEnabled()
  })
})
