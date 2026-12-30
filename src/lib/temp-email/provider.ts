/**
 * Contrato do fornecedor de e-mail temporário (somente recebimento).
 * Hoje só existe o fornecedor de demonstração em memória; um fornecedor real
 * deverá implementar esta mesma interface no servidor, sem mudar a tela.
 */
export type TempMessage = {
  id: string;
  from: string;
  subject: string;
  body: string;
  receivedAt: string;
  read: boolean;
};

export interface TempEmailProvider {
  readonly isDemo: boolean;
  generateAddress(): string;
  listMessages(address: string): TempMessage[];
  /** Só existe no fornecedor de demonstração. */
  addDemoMessage?(address: string): TempMessage;
  markRead(address: string, id: string): void;
}

export const DEMO_DOMAIN = "exemplo.invalid";

function randomLocal(len = 10) {
  const chars = "abcdefghijkmnpqrstuvwxyz23456789";
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => chars[n % chars.length]).join("");
}

const SAMPLES = [
  {
    from: "remetente@exemplo.invalid",
    subject: "Seu código de verificação (demonstração)",
    body: "Olá!\n\nSeu código fictício é 123456.\n\nEsta é uma mensagem de demonstração gerada pela própria loja.",
  },
  {
    from: "boas-vindas@exemplo.invalid",
    subject: "Bem-vindo (demonstração)",
    body: "Esta mensagem é fictícia e serve apenas para testar a caixa de entrada.",
  },
  {
    from: "aviso@exemplo.invalid",
    subject: "Confirme seu cadastro (demonstração)",
    body: "Link fictício: https://exemplo.invalid/confirmar\n\nNenhum e-mail real foi recebido.",
  },
];

export function createDemoProvider(): TempEmailProvider {
  const boxes = new Map<string, TempMessage[]>();
  let n = 0;
  return {
    isDemo: true,
    generateAddress: () => `${randomLocal()}@${DEMO_DOMAIN}`,
    listMessages: (a) =>
      [...(boxes.get(a) ?? [])].sort((x, y) => y.receivedAt.localeCompare(x.receivedAt)),
    addDemoMessage(a) {
      const s = SAMPLES[n++ % SAMPLES.length]!;
      const m: TempMessage = {
        id: `demo-${Date.now()}-${n}`,
        ...s,
        receivedAt: new Date().toISOString(),
        read: false,
      };
      boxes.set(a, [...(boxes.get(a) ?? []), m]);
      return m;
    },
    markRead(a, id) {
      boxes.set(
        a,
        (boxes.get(a) ?? []).map((m) => (m.id === id ? { ...m, read: true } : m)),
      );
    },
  };
}
