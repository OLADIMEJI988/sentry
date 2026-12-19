import { Link } from "react-router-dom";
import { btn } from "./ui";

/** Free-plan promotion for Sentry AI. Same card treatment as the Local mode banner; Upgrade goes to the existing Billing page. */
export default function AiUpgradeBanner() {
  return (
    <div role="group" aria-label="Sentry AI" className="rounded-xl border border-border bg-bg p-3">
      <div className="text-sm font-medium text-text">Unlock Sentry AI</div>
      <p className="mt-1 text-xs text-text-muted">
        Get intelligent equipment insights, maintenance assistance and AI-powered conversations when you upgrade your plan.
      </p>
      <Link to="/billing" className={`${btn("primary", "sm")} mt-2.5 min-h-0 w-full`}>
        Upgrade
      </Link>
    </div>
  );
}
