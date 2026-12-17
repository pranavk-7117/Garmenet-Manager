-- Optional SQL reference for seeding Indian garment shop categories & expense types.
-- Note: New businesses created via the UI (/onboarding) automatically receive these defaults
-- via public.bootstrap_business_tx(...).

-- Example: To verify financial year helper in SQL
-- Indian Financial Year runs April 1 to March 31.
CREATE OR REPLACE FUNCTION public.get_indian_fy_range(p_date DATE DEFAULT CURRENT_DATE)
RETURNS TABLE(fy_start DATE, fy_end DATE, fy_label TEXT)
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_year INTEGER := EXTRACT(YEAR FROM p_date);
  v_month INTEGER := EXTRACT(MONTH FROM p_date);
  v_start_year INTEGER;
BEGIN
  IF v_month >= 4 THEN
    v_start_year := v_year;
  ELSE
    v_start_year := v_year - 1;
  END IF;
  fy_start := make_date(v_start_year, 4, 1);
  fy_end := make_date(v_start_year + 1, 3, 31);
  fy_label := 'FY ' || v_start_year::TEXT || '-' || RIGHT((v_start_year + 1)::TEXT, 2);
  RETURN NEXT;
END;
$$;
