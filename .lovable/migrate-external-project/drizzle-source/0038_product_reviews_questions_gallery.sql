CREATE TABLE public.product_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id bigint NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '' CHECK (char_length(comment) <= 1000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','hidden')),
  moderation_note text,
  moderated_by uuid,
  moderated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, user_id)
);
GRANT SELECT ON public.product_reviews TO authenticated;
GRANT ALL ON public.product_reviews TO service_role;
REVOKE TRUNCATE ON public.product_reviews FROM anon, authenticated;
ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read own reviews" ON public.product_reviews FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE INDEX product_reviews_product_status_idx ON public.product_reviews (product_id, status);

CREATE TABLE public.product_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id bigint NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  question text NOT NULL CHECK (char_length(btrim(question)) BETWEEN 5 AND 500),
  answer text CHECK (answer IS NULL OR char_length(answer) <= 2000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','published','hidden')),
  answered_by uuid,
  answered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.product_questions TO authenticated;
GRANT ALL ON public.product_questions TO service_role;
REVOKE TRUNCATE ON public.product_questions FROM anon, authenticated;
ALTER TABLE public.product_questions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read own questions" ON public.product_questions FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE INDEX product_questions_product_status_idx ON public.product_questions (product_id, status);
CREATE INDEX product_questions_user_created_idx ON public.product_questions (user_id, created_at);

-- Pergunta publicada precisa de resposta; limite de 5 perguntas por cliente por dia.
CREATE OR REPLACE FUNCTION public.guard_product_question()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF (SELECT count(*) FROM public.product_questions q WHERE q.user_id = NEW.user_id AND q.created_at > now() - interval '24 hours') >= 5 THEN
      RAISE EXCEPTION 'question_daily_limit' USING ERRCODE = 'P0001';
    END IF;
    NEW.status := 'pending'; NEW.answer := NULL; NEW.answered_by := NULL; NEW.answered_at := NULL;
  END IF;
  IF NEW.status = 'published' AND coalesce(btrim(NEW.answer), '') = '' THEN
    RAISE EXCEPTION 'question_answer_required' USING ERRCODE = 'P0001';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER guard_product_question BEFORE INSERT OR UPDATE ON public.product_questions FOR EACH ROW EXECUTE FUNCTION public.guard_product_question();

-- Avaliação só de compra real: pedido do próprio cliente, produção, pago, entregue, sem marca de teste, contendo o produto.
CREATE OR REPLACE FUNCTION public.product_review_eligible(_user uuid, _product bigint, _order uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.orders o JOIN public.order_items i ON i.order_id = o.id
    WHERE o.id = _order AND o.user_id = _user AND i.product_id = _product
      AND o.environment = 'production' AND o.payment_status = 'confirmed'
      AND o.status IN ('delivered','completed')
      AND coalesce(o.benefit_snapshot->>'test_purchase','') <> 'true'
      AND coalesce(o.benefit_snapshot->>'paid_with','') <> 'sandbox_wallet'
  )
$$;
REVOKE ALL ON FUNCTION public.product_review_eligible(uuid, bigint, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.product_review_eligible(uuid, bigint, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.guard_product_review()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT public.product_review_eligible(NEW.user_id, NEW.product_id, NEW.order_id) THEN
      RAISE EXCEPTION 'review_not_eligible' USING ERRCODE = 'P0001';
    END IF;
    NEW.status := 'pending'; NEW.moderated_by := NULL; NEW.moderated_at := NULL;
  ELSIF NEW.user_id <> OLD.user_id OR NEW.product_id <> OLD.product_id OR NEW.order_id <> OLD.order_id THEN
    RAISE EXCEPTION 'review_identity_immutable' USING ERRCODE = 'P0001';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER guard_product_review BEFORE INSERT OR UPDATE ON public.product_reviews FOR EACH ROW EXECUTE FUNCTION public.guard_product_review();

-- Vitrine: inclui fotos (tabela de imagens em ordem; senão a galeria do produto), somente https.
CREATE OR REPLACE FUNCTION public.storefront_catalog()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'categories', coalesce((
      SELECT jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name, 'description', c.description, 'icon_key', c.icon_key, 'sort_order', c.sort_order, 'aliases', to_jsonb(c.previous_slugs)) ORDER BY c.sort_order, c.name)
      FROM public.product_categories c WHERE c.active = true AND c.visible = true
    ), '[]'::jsonb),
    'products', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'category', coalesce(c.slug, p.category), 'platform', p.platform, 'name', p.name,
        'description', p.description, 'price_cents', p.price_cents, 'compare_at_cents', p.compare_at_cents,
        'stock', greatest(p.stock, 0), 'attributes', p.attributes, 'updated_at', p.updated_at, 'available', p.active,
        'gallery', coalesce(
          (SELECT jsonb_agg(im.url ORDER BY im.sort_order, im.created_at) FROM public.product_images im WHERE im.product_id = p.id AND im.url LIKE 'https://%'),
          (SELECT jsonb_agg(g) FROM unnest(p.gallery) g WHERE g LIKE 'https://%'),
          '[]'::jsonb)
      ) ORDER BY p.id)
      FROM public.products p
      LEFT JOIN public.product_categories c ON c.id = p.category_id
      WHERE p.visible = true AND p.archived_at IS NULL AND (c.id IS NULL OR (c.active = true AND c.visible = true))
    ), '[]'::jsonb)
  );
$function$;