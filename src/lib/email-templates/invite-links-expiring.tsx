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

type Group = {
  product: string;
  count: number;
  generated: string;
  expires: string;
  expired: boolean;
  daysLeft: number;
};
interface Props {
  groups?: Group[];
  link?: string;
}

const BRAND = "#9727CF";
const BRAND_LIGHT = "#B645EE";

const InviteLinksExpiring = ({
  groups = [],
  link = "https://francocontingencia.com/admin/estoque",
}: Props) => {
  const expired = groups.filter((g) => g.expired).reduce((s, g) => s + g.count, 0);
  const soon = groups.filter((g) => !g.expired).reduce((s, g) => s + g.count, 0);
  return (
    <Html lang="pt-BR" dir="ltr">
      <Head />
      <Preview>
        {expired
          ? `${expired} BMS à venda com link já vencido`
          : `${soon} BMS com link perto de vencer`}
      </Preview>
      <Body style={main}>
        <Container style={container}>
          <Text style={brand}>Franco Contingência · Aviso interno</Text>
          <Heading style={heading}>
            {expired ? "Há BMS à venda com link vencido" : "Links de BMS perto de vencer"}
          </Heading>
          <Text style={paragraph}>
            Os links de convite da Meta valem 30 dias. Estas BMS ainda estão à venda no site e
            continuam assim até você trocar o link:
          </Text>
          {groups.map((g, i) => (
            <Text key={i} style={item}>
              <strong style={strong}>
                {g.count} BMS · {g.product}
              </strong>
              <br />
              Link gerado em {g.generated} ·{" "}
              {g.expired
                ? `venceu em ${g.expires}`
                : `vence em ${g.expires} (faltam ${g.daysLeft} dia${g.daysLeft === 1 ? "" : "s"})`}
            </Text>
          ))}
          <Section style={btnWrap}>
            <Button href={link} style={button}>
              Abrir Estoque no Admin
            </Button>
          </Section>
          <Hr style={hr} />
          <Text style={footnote}>
            Este aviso chega uma vez por dia, às 9h, enquanto houver BMS com link de 25 dias ou mais
            à venda.
          </Text>
        </Container>
      </Body>
    </Html>
  );
};

export const template = {
  component: InviteLinksExpiring,
  subject: (data: Record<string, any>) => {
    const groups = (data["groups"] ?? []) as Group[];
    const expired = groups.filter((g) => g.expired).reduce((s, g) => s + g.count, 0);
    const soon = groups.filter((g) => !g.expired).reduce((s, g) => s + g.count, 0);
    return expired
      ? `⚠️ ${expired} BMS à venda com link vencido`
      : `⏰ ${soon} BMS com link perto de vencer`;
  },
  displayName: "Aviso interno de links de BM perto de vencer",
  previewData: {
    groups: [
      {
        product: "BM Verificada Drop Ads Premium",
        count: 22,
        generated: "23/11",
        expires: "23/12",
        expired: false,
        daysLeft: 5,
      },
    ],
  },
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
const paragraph = { fontSize: "15px", lineHeight: "24px", margin: "0 0 16px" };
const item = {
  fontSize: "14px",
  lineHeight: "22px",
  margin: "0 0 12px",
  padding: "10px 12px",
  borderRadius: "10px",
  backgroundColor: "#f7f0fc",
};
const strong = { color: BRAND, fontWeight: "700" };
const btnWrap = { margin: "14px 0 26px" };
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
