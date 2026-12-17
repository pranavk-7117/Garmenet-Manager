import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { Business, BusinessSettings, UserRole } from "@/types/database";

export interface ActiveBusinessContext {
  userId: string;
  userEmail: string;
  fullName: string;
  businessId: string;
  role: UserRole;
  business: Business;
  settings: BusinessSettings;
}

export async function getActiveBusinessContext(): Promise<ActiveBusinessContext> {
  if (!isSupabaseConfigured()) {
    redirect("/setup");
  }
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, default_business_id")
    .eq("id", user.id)
    .maybeSingle();

  const { data: memberships } = await supabase
    .from("business_members")
    .select("business_id, role")
    .eq("user_id", user.id)
    .eq("is_active", true);

  if (!memberships || memberships.length === 0) {
    redirect("/onboarding");
  }

  const activeMembership =
    memberships.find((m) => m.business_id === profile?.default_business_id) ??
    memberships[0];

  const [{ data: business }, { data: settings }] = await Promise.all([
    supabase
      .from("businesses")
      .select("*")
      .eq("id", activeMembership.business_id)
      .single(),
    supabase
      .from("business_settings")
      .select("*")
      .eq("business_id", activeMembership.business_id)
      .single(),
  ]);

  if (!business || !settings) {
    redirect("/onboarding");
  }

  return {
    userId: user.id,
    userEmail: user.email ?? "",
    fullName: profile?.full_name ?? user.email?.split("@")[0] ?? "User",
    businessId: activeMembership.business_id,
    role: activeMembership.role as UserRole,
    business: business as Business,
    settings: settings as BusinessSettings,
  };
}
