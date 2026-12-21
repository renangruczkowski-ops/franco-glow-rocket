CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  requested_name text := coalesce(nullif(btrim(new.raw_user_meta_data->>'username'), ''), split_part(new.email, '@', 1));
  candidate text;
  conflicting_constraint text;
  attempt integer;
BEGIN
  -- Adequa o nome ao formato exigido por profiles_username_format (^[a-zA-Z0-9._-]{3,30}$),
  -- evitando falha de cadastro quando o nome digitado ou o prefixo do e-mail foge do padrao.
  requested_name := left(regexp_replace(requested_name, '[^a-zA-Z0-9._-]', '', 'g'), 30);
  IF length(requested_name) < 3 THEN
    requested_name := requested_name || substr(md5(new.id::text), 1, 3);
  END IF;
  candidate := requested_name;
  FOR attempt IN 0..9 LOOP
    BEGIN
      INSERT INTO public.profiles (user_id, username, email, phone, cpf)
      VALUES (
        new.id,
        candidate,
        new.email,
        coalesce(new.raw_user_meta_data->>'phone', ''),
        nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'cpf', ''), '[^0-9]', '', 'g'), '')
      )
      ON CONFLICT (user_id) DO NOTHING;
      RETURN new;
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS conflicting_constraint = CONSTRAINT_NAME;
      IF conflicting_constraint <> 'profiles_username_key' THEN
        RAISE;
      END IF;
      candidate := left(requested_name, 20) || '_' || substr(md5(new.id::text || ':' || attempt::text), 1, 8);
    END;
  END LOOP;
  RAISE EXCEPTION 'Unable to allocate a unique profile username';
END;
$function$;