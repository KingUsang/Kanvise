export type KanviseUser = {
  id: string
  supabase_auth_id: string
  role: string
  school_id: string | null
  kanvise_user_id: string
  first_name?: string
  last_name?: string
}

export type MembershipRole = 'admin' | 'tutor' | 'learner'

// The view a request acts in. A person can ask for a narrower view than their
// membership allows (an admin who teaches can ask for the tutor view), never a
// wider one.
export type RequestView = 'admin' | 'tutor'

export type AccountContext = {
  id: string
  membershipId: string
  // The role the request is authorised as: the verified active view. Every
  // role check reads this, so the tutor view cannot reach an admin-only route.
  role: MembershipRole
  // The role stored on the membership, before any narrowing.
  membershipRole: MembershipRole
  // Admin-only flag: this admin also teaches (20 DM-01).
  canTeach: boolean
}

// For routers behind tenantMiddleware, which rejects requests without a school.
export type TenantUser = KanviseUser & { school_id: string }

export type AppVariables = {
  user: KanviseUser
  jwt_payload: any
  account?: AccountContext
  tenant?: {
    id: string
    // other tenant fields if needed
  }
}

export type TenantVariables = AppVariables & { user: TenantUser }
