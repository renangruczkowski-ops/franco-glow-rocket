import type { ComponentType } from "react";

export interface TemplateEntry {
  component: ComponentType<any>;
  subject: string | ((data: Record<string, any>) => string);
  displayName?: string;
  previewData?: Record<string, any>;
  /** Fixed recipient — overrides caller-provided recipientEmail when set. */
  to?: string;
}

/**
 * Template registry — maps template names to their React Email components.
 * Import and register new templates here after creating them in this directory.
 *
 * Example:
 *   import { template as welcomeTemplate } from './welcome'
 *   // then add to TEMPLATES: 'welcome': welcomeTemplate
 */
import { template as orderDeliveredTemplate } from "./order-delivered";
import { template as proxyBalanceLowTemplate } from "./proxy-balance-low";
import { template as orderReplacementTemplate } from "./order-replacement";
import { template as orderCourtesyTemplate } from "./order-courtesy";
import { template as inviteLinksExpiringTemplate } from "./invite-links-expiring";

export const TEMPLATES: Record<string, TemplateEntry> = {
  "order-delivered": orderDeliveredTemplate,
  "proxy-balance-low": proxyBalanceLowTemplate,
  "order-replacement": orderReplacementTemplate,
  "order-courtesy": orderCourtesyTemplate,
  "invite-links-expiring": inviteLinksExpiringTemplate,
};
