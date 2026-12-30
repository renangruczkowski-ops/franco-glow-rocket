import { getRequestUrl, useSession as openServerSession } from "@tanstack/react-start/server";
import { TempEmailError } from "./types";

export async function visitorMailboxSession(secret: string | undefined) {
  if (!secret || secret.length < 32)
    throw new TempEmailError("not_configured", "Recebimento temporariamente indisponível.");
  return openServerSession<{ address: string | null }>({
    name: "franco-mailhihi-visitor",
    password: secret,
    sessionHeader: false,
    cookie: {
      httpOnly: true,
      secure: getRequestUrl().protocol === "https:",
      sameSite: "lax",
      path: "/",
    },
  });
}
