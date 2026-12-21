ALTER TABLE public.partners
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS download_url text,
  ADD COLUMN IF NOT EXISTS trial_url text,
  ADD COLUMN IF NOT EXISTS buy_url text;
ALTER TABLE public.partners
  ADD CONSTRAINT partners_https_urls CHECK (
    (logo_url IS NULL OR logo_url ~ '^https://[^\s<>"]+$') AND
    (download_url IS NULL OR download_url ~ '^https://[^\s<>"]+$') AND
    (trial_url IS NULL OR trial_url ~ '^https://[^\s<>"]+$') AND
    (buy_url IS NULL OR buy_url ~ '^https://[^\s<>"]+$') AND
    (banner_url IS NULL OR banner_url = '' OR banner_url ~ '^https://[^\s<>"]+$') AND
    (partner_url IS NULL OR partner_url = '' OR partner_url ~ '^https://[^\s<>"]+$')
  );
INSERT INTO public.partners (name, slug, status, eyebrow, headline, description, benefits, tutorial_videos, faq, sort_order)
SELECT 'Lauth', 'lauth', 'draft', 'Parceria Franco', NULL, NULL, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 2
WHERE NOT EXISTS (SELECT 1 FROM public.partners WHERE slug = 'lauth');