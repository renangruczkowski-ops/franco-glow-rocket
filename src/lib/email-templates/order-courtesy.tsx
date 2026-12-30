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
  /** Motivo do brinde — sempre mostrado ao cliente. */
  reason?: string;
  /** Pedido que originou o brinde (ex.: troca atrasada). */
  forOrder?: string | number;
  /** O que foi dado de brinde, ex.: "1 BM · Rc Servicos Odontologicos LTDA". */
  itemLabel?: string;
  link?: string;
}

const BRAND = "#9727CF";
const BRAND_LIGHT = "#B645EE";
const GOLD = "#C9932E";

const OrderCourtesy = ({
  name,
  orderNumber,
  reason = "Cortesia da equipe Franco Contingência",
  forOrder,
  itemLabel,
  link = "https://francocontingencia.com/dashboard/ativos",
}: Props) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>{`🎁 Você ganhou um brinde da Franco Contingência!`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Section style={hero}>
          <Text style={giftIcon}>🎁</Text>
          <Text style={kicker}>Presente da equipe Franco</Text>
          <Heading style={heading}>Você ganhou um brinde!</Heading>
          <Text style={heroText}>Sem nenhuma cobrança — é por nossa conta.</Text>
        </Section>
        <Text style={paragraph}>
          {name ? `Olá, ${name}. ` : "Olá. "}
          Preparamos um presente especial para você{itemLabel ? ": " : "."}
          {itemLabel && <strong style={strong}>{itemLabel}</strong>}
          {itemLabel ? "." : ""}
        </Text>
        <Section style={reasonBox}>
          <Text style={reasonLabel}>Motivo do brinde</Text>
          <Text style={reasonText}>{reason}</Text>
          {forOrder && !reason.includes(`#${forOrder}`) ? (
            <Text style={reasonMeta}>Referente ao pedido #{forOrder}</Text>
          ) : null}
        </Section>
        <Text style={paragraph}>
          O brinde já está na sua conta, no pedido{" "}
          <strong style={strong}>#{orderNumber ?? "—"}</strong>, dentro da Central de ativos com o
          selo “Brinde”. Obrigado pela paciência e pela confiança!
        </Text>
        <Section style={btnWrap}>
          <Button href={link} style={button}>
            Ver meu brinde
          </Button>
        </Section>
        <Hr style={hr} />
        <Text style={footnote}>
          Qualquer dúvida, fale com o nosso atendimento pelo site — respondemos por lá.
        </Text>
      </Container>
    </Body>
  </Html>
);

export const template = {
  component: OrderCourtesy,
  subject: "🎁 Você ganhou um brinde da Franco Contingência!",
  displayName: "Aviso de brinde (cortesia)",
  previewData: {
    name: "Marcos",
    orderNumber: "162",
    reason: "Pedido de desculpas pela demora na troca das BMS do pedido #159",
    forOrder: "159",
    itemLabel: "1 BM · Rc Servicos Odontologicos LTDA",
  },
} satisfies TemplateEntry;

const main = {
  backgroundColor: "#ffffff",
  fontFamily: "Manrope, 'Segoe UI', Arial, sans-serif",
  color: "#1c1622",
};
const container = { padding: "24px 22px", maxWidth: "560px" };
const hero = {
  borderRadius: "16px",
  padding: "26px 22px 20px",
  textAlign: "center" as const,
  backgroundColor: "#fbf4ff",
  backgroundImage: `linear-gradient(135deg, #fff6e3 0%, #f6e8ff 55%, #f1dcff 100%)`,
  border: `2px solid ${GOLD}`,
  margin: "0 0 22px",
};
const giftIcon = { fontSize: "44px", lineHeight: "48px", margin: "0 0 6px" };
const kicker = {
  fontSize: "11px",
  fontWeight: "800",
  letterSpacing: "1.6px",
  textTransform: "uppercase" as const,
  color: GOLD,
  margin: "0 0 6px",
};
const heading = {
  fontSize: "28px",
  fontWeight: "800",
  lineHeight: "34px",
  margin: "0 0 6px",
  color: BRAND,
};
const heroText = { fontSize: "14px", lineHeight: "20px", margin: "0", color: "#4a3d55" };
const paragraph = { fontSize: "15px", lineHeight: "24px", margin: "0 0 18px" };
const strong = { color: BRAND, fontWeight: "700" };
const reasonBox = {
  borderLeft: `4px solid ${GOLD}`,
  backgroundColor: "#fff9ec",
  borderRadius: "8px",
  padding: "12px 16px",
  margin: "0 0 20px",
};
const reasonLabel = {
  fontSize: "11px",
  fontWeight: "800",
  letterSpacing: "1.2px",
  textTransform: "uppercase" as const,
  color: "#8a6420",
  margin: "0 0 4px",
};
const reasonText = {
  fontSize: "15px",
  lineHeight: "22px",
  fontWeight: "700",
  margin: "0",
  color: "#1c1622",
};
const reasonMeta = { fontSize: "12px", lineHeight: "18px", margin: "4px 0 0", color: "#6b6470" };
const btnWrap = { margin: "0 0 24px", textAlign: "center" as const };
const button = {
  backgroundColor: BRAND,
  backgroundImage: `linear-gradient(135deg, ${BRAND_LIGHT}, ${BRAND})`,
  borderRadius: "10px",
  color: "#ffffff",
  fontSize: "15px",
  fontWeight: "700",
  padding: "13px 26px",
  textDecoration: "none",
  display: "inline-block",
};
const hr = { border: "none", borderTop: "1px solid #eee4f7", margin: "6px 0 16px" };
const footnote = { fontSize: "13px", lineHeight: "20px", color: "#6b6470", margin: "0" };
