import { Link } from "@tanstack/react-router";
import officialMark from "@/assets/franco-mark-official-dark.png.asset.json";

export function FrancoBrand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" aria-label="Franco Contingência — início" className="block shrink-0">
      <span className={`brand-logo ${compact ? "size-13" : "size-20"}`}>
        <img src={officialMark.url} alt="Franco Contingência" />
      </span>
    </Link>
  );
}
