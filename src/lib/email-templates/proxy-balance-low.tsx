import * as React from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import type { TemplateEntry } from "./registry";

interface Props {
  balance?: string;
  empty?: boolean;
  link?: string;
}

const BRAND = "#9727CF";
const BRAND_LIGHT = "#B645EE";

const ProxyBalanceLow = ({
  balance = "—",
  empty = false,
  link = "https://francocontingencia.com/admin/proxy",
}: Props) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>
      {empty ? `Saldo da Proxy acabou: ${balance}` : `Saldo da Proxy está baixo: ${balance}`}
    </Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={brand}>Franco Contingência · Aviso interno</Text>
        <Heading style={heading}>
          {empty ? "O saldo da Proxy acabou" : "O saldo da Proxy está baixo"}
        </Heading>
        <Text style={paragraph}>
          O saldo da sua conta no fornecedor de Proxy está em{" "}
          <strong style={strong}>{balance}</strong>.{" "}
          {empty
            ? "Não dá para entregar nem 1 proxy ISP. Quem comprar agora paga e fica sem receber até você recarregar."
            : "Recarregue para as próximas compras de Proxy não ficarem sem entrega."}
        </Text>
        <Section style={btnWrap}>
          <Button href={link} style={button}>
            Abrir Proxy no Admin
          </Button>
        </Section>
        <Hr style={hr} />
        <Text style={footnote}>
          Este aviso se repete a cada 12 horas enquanto o saldo continuar baixo e para sozinho
          depois da recarga.
        </Text>
      </Container>
    </Body>
  </Html>
);

export const template = {
  component: ProxyBalanceLow,
  subject: (data: Record<string, any>) =>
    data["empty"]
      ? `Saldo da Proxy acabou (${data["balance"] ?? "—"})`
      : `Saldo da Proxy está baixo (${data["balance"] ?? "—"})`,
  displayName: "Aviso interno de saldo baixo da Proxy",
  previewData: { balance: "R$ 45,20", empty: false },
} satisfies TemplateEntry;

const main = {
  backgroundColor: "#ffffff",
  fontFamily: "Manrope, 'Segoe UI', Arial, sans-serif",
  color: "#1c1622",
};
const container = { padding: "28px 26px", maxWidth: "560px" };
const brand = {
  fontSize: "12px",
  fontWeight: "700",
  letterSpacing: "1.4px",
  textTransform: "uppercase" as const,
  color: BRAND,
  margin: "0 0 18px",
};
const heading = {
  fontSize: "26px",
  fontWeight: "700",
  lineHeight: "32px",
  margin: "0 0 14px",
  color: "#1c1622",
};
const paragraph = { fontSize: "15px", lineHeight: "24px", margin: "0 0 22px" };
const strong = { color: BRAND, fontWeight: "700" };
const btnWrap = { margin: "0 0 26px" };
const button = {
  backgroundColor: BRAND,
  backgroundImage: `linear-gradient(135deg, ${BRAND_LIGHT}, ${BRAND})`,
  borderRadius: "10px",
  color: "#ffffff",
  fontSize: "15px",
  fontWeight: "700",
  padding: "13px 22px",
  textDecoration: "none",
  display: "inline-block",
};
const hr = { border: "none", borderTop: "1px solid #eee4f7", margin: "6px 0 16px" };
const footnote = { fontSize: "13px", lineHeight: "20px", color: "#6b6470", margin: "0" };
