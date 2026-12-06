import { headers } from "next/headers";
import { redirect } from "next/navigation";

export type User = {
  userId: string;
  displayName: string;
  email: string;
  fullName: string | null;
  // A person the owner lists: the lead of the commercials the owner gives him and view only on the rest. The proxy alone sets the caller this is read from.
  person: boolean;
};

const USER_ID_HEADER = "x-tsdpl-user-id";
const USER_EMAIL_HEADER = "x-tsdpl-user-email";
const USER_FULL_NAME_HEADER = "x-tsdpl-user-full-name";
const USER_FULL_NAME_ENCODING_HEADER =
  "x-tsdpl-user-full-name-encoding";
const PERCENT_ENCODED_UTF8 = "percent-encoded-utf-8";
// On Vercel the sign-in page is Clerk's. The names below stay, so every page that asks for sign-in reads as before.
const SIGN_IN_PATH = "/sign-in";
const SIGN_OUT_PATH = "/sign-in";
const CALLBACK_PATH = "/callback";

export async function getUser(): Promise<User | null> {
  const requestHeaders = await headers();
  const userId = requestHeaders.get(USER_ID_HEADER);
  const email = requestHeaders.get(USER_EMAIL_HEADER);
  if (!userId || !email) return null;

  const encodedFullName = requestHeaders.get(USER_FULL_NAME_HEADER);
  const fullName =
    encodedFullName &&
    requestHeaders.get(USER_FULL_NAME_ENCODING_HEADER) === PERCENT_ENCODED_UTF8
      ? safeDecodeURIComponent(encodedFullName)
      : null;

  return {
    userId,
    displayName: fullName ?? email,
    email,
    fullName,
    person: requestHeaders.get("x-tsdpl-caller") === "person",
  };
}

// For a page that is the owner's alone: a person is sent to the home page, which he may read. The proxy already shows him /no-access for these pages.
export async function requireOwnerPage(returnTo: string): Promise<User> {
  const user = await requireUser(returnTo);
  if (user.person) redirect("/production-line/inbox");
  return user;
}

export async function requireUser(
  returnTo: string,
): Promise<User> {
  const user = await getUser();
  if (user) return user;

  redirect(signInPath(returnTo));
}

export function signInPath(returnTo: string): string {
  const safeReturnTo = safeRelativeReturnPath(returnTo);
  return `${SIGN_IN_PATH}?redirect_url=${encodeURIComponent(safeReturnTo)}`;
}

export function signOutPath(returnTo = "/"): string {
  const safeReturnTo = safeRelativeReturnPath(returnTo);
  return `${SIGN_OUT_PATH}?return_to=${encodeURIComponent(safeReturnTo)}`;
}

function safeRelativeReturnPath(value: string): string {
  if (!value.startsWith("/") || value.startsWith("//")) return "/";

  let url: URL;
  try {
    url = new URL(value, "https://app.local");
  } catch {
    return "/";
  }
  if (url.origin !== "https://app.local") return "/";
  if (isReservedAuthPath(url.pathname)) return "/";

  return `${url.pathname}${url.search}${url.hash}`;
}

function isReservedAuthPath(pathname: string): boolean {
  return (
    pathname === SIGN_IN_PATH ||
    pathname === SIGN_OUT_PATH ||
    pathname === CALLBACK_PATH
  );
}

function safeDecodeURIComponent(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}
