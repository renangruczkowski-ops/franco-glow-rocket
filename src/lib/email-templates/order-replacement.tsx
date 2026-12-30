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
  name?: string;
  orderNumber?: string | number;
  link?: string;
  /** "error": BM com erro trocada; padrão: convite expirado. */
  reason?: "error" | "expired";
  count?: number;
  /** BMs de cortesia entregues pelo atendimento junto com a troca. */
  bonusCount?: number;
}

const BRAND = "#9727CF";
const BRAND_LIGHT = "#B645EE";

const OrderReplacement = ({
  name,
  orderNumber,
  link = "https://francocontingencia.com/dashboard/ativos",
  reason = "expired",
  count = 1,
  bonusCount = 0,
}: Props) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>{`Sua troca chegou! Pedido #${orderNumber ?? "—"}`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={brand}>Franco Contingência</Text>
        <Heading style={heading}>Sua troca chegou!</Heading>
        <Text style={paragraph}>
          {name ? `Olá, ${name}. ` : "Olá. "}
          {reason === "error"
            ? `${count > 1 ? `${count} BMS` : "Uma BM"} do pedido `
            : count > 1
              ? `As ${count} BMS do pedido `
              : "O convite da BM do pedido "}
          <strong style={strong}>#{orderNumber ?? "—"}</strong>
          {reason === "error"
            ? ` ${count > 1 ? "apresentaram" : "apresentou"} erro e já ${count > 1 ? "foram trocadas" : "foi trocada"}: enviamos ${count > 1 ? `${count} novas BMS` : "uma nova BM"} como troca/reposição, sem nenhuma cobrança. ${count > 1 ? "Elas já estão" : "Ela já está"} na sua Central de ativos com a etiqueta “Troca / Reposição”.`
            : count > 1
              ? ` tinham convites expirados e já foram resolvidos: enviamos ${count} novas BMS como troca/reposição, sem nenhuma cobrança. Elas já estão na sua Central de ativos com a etiqueta “Troca / Reposição”.`
              : " tinha expirado e já foi resolvido: enviamos uma nova BM como troca/reposição, sem nenhuma cobrança. Ela já está na sua Central de ativos com a etiqueta “Troca / Reposição”."}
        </Text>
        {bonusCount > 0 && (
          <Text style={paragraph}>
            Como pedido de desculpas pela demora, você também ganhou{" "}
            <strong style={strong}>
              {bonusCount > 1 ? `${bonusCount} BMS de brinde` : "1 BM de brinde"}
            </strong>
            . Os dados estão na resposta do seu chamado no suporte.
          </Text>
        )}
        <Section style={btnWrap}>
          <Button href={link} style={button}>
            Ver minha troca
          </Button>
        </Section>
        <Hr style={hr} />
        <Text style={footnote}>
          Se algo não estiver como esperado, fale com o nosso atendimento pelo site — respondemos
          por lá.
        </Text>
      </Container>
    </Body>
  </Html>
);

export const template = {
  component: OrderReplacement,
  subject: (data: Record<string, any>) =>
    data["orderNumber"] ? `Sua troca chegou! Pedido #${data["orderNumber"]}` : "Sua troca chegou!",
  displayName: "Aviso de troca/reposição entregue",
  previewData: {
    name: "Kauana",
    orderNumber: "123",
    link: "https://francocontingencia.com/dashboard/ativos?pedido=00000000-0000-0000-0000-000000000123",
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
