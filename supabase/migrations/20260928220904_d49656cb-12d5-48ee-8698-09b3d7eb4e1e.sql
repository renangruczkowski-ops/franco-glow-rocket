CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  requested_name text := coalesce(nullif(btrim(new.raw_user_meta_data->>'username'), ''), split_part(new.email, '@', 1));
  candidate text := requested_name;
  conflicting_constraint text;
  attempt integer;
BEGIN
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
$$;