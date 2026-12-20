import SidebarPromoCard from "./SidebarPromoCard";
import { SparklesIcon } from "./animatedIcons";

/** Free-plan promotion for Sentry AI, drawn with the shared promo card. Upgrade goes to the existing Billing page. */
export default function AiUpgradeBanner() {
  return (
    <SidebarPromoCard label="Sentry AI" chip="Plan upgrade" title="Unlock Sentry AI" icon={SparklesIcon} to="/billing" action="Upgrade">
      Get intelligent equipment insights, maintenance assistance and AI-powered conversations when you upgrade your plan.
    </SidebarPromoCard>
  );
}
