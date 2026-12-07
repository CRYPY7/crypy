import "server-only";
import { getTranslations } from "next-intl/server";
import type { CommonStrings } from "../shared/ui";
import { AddressPredictor, type AddressPredictorStrings } from "./widget";

export async function Workspace() {
  const t = await getTranslations("utilities");
  return (
    <AddressPredictor
      strings={t.raw("addressPredictor") as AddressPredictorStrings}
      common={t.raw("common") as CommonStrings}
    />
  );
}
