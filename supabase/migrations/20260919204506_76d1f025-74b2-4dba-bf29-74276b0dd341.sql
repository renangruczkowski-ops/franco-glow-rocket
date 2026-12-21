DROP POLICY "Signed in users can view payment methods" ON public.payment_methods;
CREATE POLICY "Signed in users can view enabled payment methods"
ON public.payment_methods
FOR SELECT
TO authenticated
USING (enabled = true);