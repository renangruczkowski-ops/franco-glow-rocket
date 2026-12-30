/** Regras puras de avaliações e perguntas (sem acesso ao banco). */

export type PublicReview = {
  id: string;
  rating: number;
  comment: string;
  author: string;
  createdAt: string;
};
export type PublicQuestion = {
  id: string;
  question: string;
  answer: string;
  author: string;
  createdAt: string;
  answeredAt: string | null;
};
export type ProductFeedback = {
  reviews: PublicReview[];
  average: number | null;
  count: number;
  questions: PublicQuestion[];
};

export const QUESTION_MIN = 5;
export const QUESTION_MAX = 500;
export const REVIEW_COMMENT_MAX = 1000;
export const QUESTIONS_PER_DAY = 5;

/** "Bruno Marques Luz" → "Bruno M."; nunca expõe e-mail. */
export function abbreviateName(raw: string | null | undefined): string {
  const clean = (raw ?? "")
    .replace(/@.*$/, "")
    .replace(/[._-]+/g, " ")
    .trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Cliente Franco";
  const first = parts[0]!.charAt(0).toUpperCase() + parts[0]!.slice(1).toLowerCase();
  const last = parts.length > 1 ? ` ${parts[parts.length - 1]!.charAt(0).toUpperCase()}.` : "";
  return `${first.slice(0, 20)}${last}`;
}

/** Média com uma casa decimal; null quando não há avaliações aprovadas. */
export function averageRating(ratings: number[]): number | null {
  const valid = ratings.filter((r) => Number.isInteger(r) && r >= 1 && r <= 5);
  if (valid.length === 0) return null;
  return Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10) / 10;
}

export function feedbackErrorMessage(message: string): string {
  if (message.includes("question_daily_limit"))
    return `Limite de ${QUESTIONS_PER_DAY} perguntas por dia atingido. Tente amanhã.`;
  if (message.includes("review_not_eligible"))
    return "Só é possível avaliar produtos de pedidos pagos e entregues na sua conta.";
  if (
    message.includes("duplicate key") ||
    message.includes("product_reviews_product_id_user_id_key")
  )
    return "Você já avaliou este produto.";
  if (message.includes("question_answer_required")) return "Escreva a resposta antes de publicar.";
  return "Não foi possível concluir. Tente novamente.";
}
