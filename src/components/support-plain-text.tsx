/** Render untrusted support text as a React text node, never as HTML. */
export function SupportPlainText({ text }: { text: string | null | undefined }) {
  return <>{text ?? ""}</>;
}
