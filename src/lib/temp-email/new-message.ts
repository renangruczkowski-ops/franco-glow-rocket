export function hasNewMessage(
  previous: ReadonlySet<string> | null,
  current: readonly { id: string }[],
): boolean {
  return previous !== null && current.some((message) => !previous.has(message.id));
}
