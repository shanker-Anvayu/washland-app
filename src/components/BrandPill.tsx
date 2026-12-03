import Image from "next/image"

/** Trimmed Washland logo on a white pill — crisp and high-contrast on any dark/gradient bar. */
export default function BrandPill({ height = 40, className = "" }: { height?: number; className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full bg-white px-3 py-1.5 shadow-sm ring-1 ring-white/20 ${className}`}
    >
      <Image
        src="/logo-trimmed.png"
        alt="Washland"
        width={690}
        height={188}
        unoptimized
        priority
        style={{ height, width: "auto" }}
      />
    </span>
  )
}
