import { ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";

export function RoomTopbar({ status }: { status: string }) {
  return (
    <header className="topbar">
      <Link className="brand" href="/">
        <span className="brand-mark">
          <Sparkles size={18} />
        </span>
        <span>Natuvella</span>
      </Link>
      <div className="privacy-chip">
        <ShieldCheck size={16} />
        {status}
      </div>
    </header>
  );
}
