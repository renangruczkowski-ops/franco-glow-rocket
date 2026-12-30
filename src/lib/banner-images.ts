import metaOriginal from "@/assets/banner_01_meta_ads_wide.png.asset.json";
import metaSmall from "@/assets/banner_01_meta_ads_wide-768.webp.asset.json";
import metaLarge from "@/assets/banner_01_meta_ads_wide-1536.webp.asset.json";
import proxyOriginal from "@/assets/banner_02_proxies_wide.png.asset.json";
import proxySmall from "@/assets/banner_02_proxies_wide-768.webp.asset.json";
import proxyLarge from "@/assets/banner_02_proxies_wide-1536.webp.asset.json";
import adsOriginal from "@/assets/banner_03_google_tiktok_wide.png.asset.json";
import adsSmall from "@/assets/banner_03_google_tiktok_wide-768.webp.asset.json";
import adsLarge from "@/assets/banner_03_google_tiktok_wide-1536.webp.asset.json";
import clientOriginal from "@/assets/banner_04_area_cliente_wide.png.asset.json";
import clientSmall from "@/assets/banner_04_area_cliente_wide-768.webp.asset.json";
import clientLarge from "@/assets/banner_04_area_cliente_wide-1536.webp.asset.json";
import bmsOriginal from "@/assets/banner_bms_com_gastos_wide.png.asset.json";
import bmsSmall from "@/assets/banner_bms_com_gastos_wide-768.webp.asset.json";
import bmsLarge from "@/assets/banner_bms_com_gastos_wide-1536.webp.asset.json";

const variants = [
  [metaOriginal, metaSmall, metaLarge],
  [proxyOriginal, proxySmall, proxyLarge],
  [adsOriginal, adsSmall, adsLarge],
  [clientOriginal, clientSmall, clientLarge],
  [bmsOriginal, bmsSmall, bmsLarge],
] as const;

// Match immutable source URLs, not banner IDs: future Admin image edits remain authoritative.
export function bannerImage(source: string) {
  const pathname = source.startsWith("https://") ? new URL(source).pathname : source;
  const match = variants.find(([original]) => original.url === pathname);
  if (!match) return { src: source };
  const [, small, large] = match;
  return {
    src: large.url,
    srcSet: `${small.url} 768w, ${large.url} 1536w`,
    width: 1536,
    height: 1024,
  };
}
