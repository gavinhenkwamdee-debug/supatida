import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { getCustomRingById } from "@/lib/customRings";
import { getSetting } from "@/lib/settings";
import { ADMIN_TOKEN_COOKIE, isAdminToken } from "@/lib/admin-auth";
import { DEFAULT_BLESSING_CEREMONY, type BlessingCeremonyConfig } from "@/lib/blessing-ceremony-config";
import { DEFAULT_CUSTOM_RINGS_PRESALE, isPresaleLive, type CustomRingsPresaleConfig } from "@/lib/custom-rings-presale-config";
import CustomRingConfigurator from "@/components/CustomRingConfigurator";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export default async function TheWishNoteRingPage({ params }: Params) {
  const { id } = await params;
  const [ring, blessingConfig, presale, cookieStore] = await Promise.all([
    getCustomRingById(parseInt(id)),
    getSetting<BlessingCeremonyConfig>("blessing-ceremony", DEFAULT_BLESSING_CEREMONY),
    getSetting<CustomRingsPresaleConfig>("custom-rings-presale", DEFAULT_CUSTOM_RINGS_PRESALE),
    cookies(),
  ]);
  if (!ring || !ring.enabled) notFound();
  const isAdmin = isAdminToken(cookieStore.get(ADMIN_TOKEN_COOKIE)?.value);

  return (
    <CustomRingConfigurator
      ring={ring}
      blessingConfig={blessingConfig}
      presalePercent={isPresaleLive(presale) ? presale.percent : null}
      skipTracking={isAdmin}
    />
  );
}
