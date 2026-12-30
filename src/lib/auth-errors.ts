/**
 * Traduz erros de autenticação para português sem revelar se um e-mail está cadastrado.
 * Mensagens já em português (validações do próprio site) passam como estão.
 */
type Ctx = "login" | "signup" | "reset" | "update" | "mfa" | "oauth";

const GENERIC: Record<Ctx, string> = {
  login: "E-mail ou senha inválidos.",
  signup: "Não foi possível criar a conta. Se você já tem cadastro, entre ou recupere sua senha.",
  reset: "Não foi possível enviar o link agora. Tente novamente em instantes.",
  update: "Não foi possível alterar a senha. Abra novamente o link recebido por e-mail.",
  mfa: "Código inválido ou expirado.",
  oauth: "Não foi possível entrar com o Google. Tente novamente.",
};

const RULES: Array<[RegExp, string | ((c: Ctx) => string)]> = [
  [
    /invalid login credentials|invalid_credentials|user not found|invalid email or password/i,
    () => GENERIC.login,
  ],
  [
    /already registered|user_already_exists|email_exists|already been registered/i,
    () => GENERIC.signup,
  ],
  [
    /email not confirmed|email_not_confirmed/i,
    "Confirme seu e-mail pelo link enviado antes de entrar.",
  ],
  [
    /rate limit|too many requests|over_.*rate_limit|security purposes/i,
    "Muitas tentativas. Aguarde alguns minutos e tente novamente.",
  ],
  [
    /weak_password|password should be|password is too weak|pwned|leaked/i,
    "Senha fraca. Use pelo menos 8 caracteres, misturando letras, números e símbolos, e evite senhas conhecidas.",
  ],
  [/same_password|should be different/i, "A nova senha precisa ser diferente da atual."],
  [/invalid.*email|email_address_invalid|unable to validate email/i, "Informe um e-mail válido."],
  [/signups? not allowed|signup_disabled/i, "Novos cadastros estão temporariamente desativados."],
  [
    /session.*(missing|expired|not found)|jwt expired|refresh_token|auth session missing/i,
    "Sua sessão expirou. Abra o link novamente ou entre de novo.",
  ],
  [
    /otp_expired|token has expired|invalid.*(totp|code|otp)|mfa_verification_failed/i,
    () => GENERIC.mfa,
  ],
  [
    /network|failed to fetch|load failed/i,
    "Sem conexão com o servidor. Verifique sua internet e tente novamente.",
  ],
];

const LOOKS_PT = /[ãõçáéíóúâêô]|não|informe|senha|código|cadastro|conta|verifica/i;

export function translateAuthError(error: unknown, ctx: Ctx): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error && "message" in error
        ? String((error as { message: unknown }).message)
        : "";
  const code =
    typeof error === "object" && error && "code" in error
      ? String((error as { code: unknown }).code ?? "")
      : "";
  const text = `${code} ${raw}`;
  for (const [re, out] of RULES)
    if (re.test(text)) return typeof out === "function" ? out(ctx) : out;
  if (raw && LOOKS_PT.test(raw)) return raw;
  return GENERIC[ctx];
}
