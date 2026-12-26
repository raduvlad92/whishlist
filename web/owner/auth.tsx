import * as clerk from "./clerkAuth.tsx";
import * as local from "./localAuth.tsx";

/**
 * How organisers sign in. A build for the internet names a Clerk application and contains only
 * the Clerk version. Without one, on a developer's machine and in tests, any name will do.
 */
export const {
  AuthProvider,
  SignInForm,
  useDeleteSignIn,
  useRemoveAccount,
  useSignOut,
  useToken,
  useWho,
} = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY ? clerk : local;
