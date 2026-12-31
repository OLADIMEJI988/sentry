import { useState } from "react";
import OrgMark from "./OrgMark";

/** What fills the sidebar's avatar circle: the account's Google picture if it has one, otherwise the organization mark. */
export default function SidebarAvatar({ picture, orgName }: { picture?: string; orgName: string }) {
  const [failed, setFailed] = useState<string>();
  if (!picture || picture === failed)
    return <OrgMark name={orgName} className="size-4" />;
  return (
    <img
      src={picture}
      alt=""
      referrerPolicy="no-referrer" // Google's image host can refuse requests that carry another site's address
      onError={() => setFailed(picture)}
      className="size-full rounded-full object-cover"
    />
  );
}
