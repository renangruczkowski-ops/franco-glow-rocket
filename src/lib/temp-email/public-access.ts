// The owner authorized the MailHiHi workspace for every visitor on 01/11, so the
// public mailbox is released in production as well as in preview. Publishing the
// code that carries this release stays an explicit owner action.
export const publicTempEmailEnabled = true;

export function ownsTemporaryAddress(owned: string | null | undefined, requested: string) {
  return !!owned && owned === requested.toLowerCase();
}
