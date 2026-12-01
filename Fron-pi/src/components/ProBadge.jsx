import { BadgeCheck } from "lucide-react";
import "./ProBadge.css";

export default function ProBadge({ isPro }) {
  if (!isPro) return null;

  return (
    <span
      className="pro-member-badge"
      role="img"
      aria-label="Membro do plano Pro"
      title="Membro do plano Pro NexHub"
    >
      <BadgeCheck size={16} aria-hidden="true" />
    </span>
  );
}
