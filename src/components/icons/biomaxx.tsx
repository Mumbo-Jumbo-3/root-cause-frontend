import Image from "next/image";
import logo from "@/app/logo.png";

export function BiomaxxLogo({
  className,
  width,
  height,
}: {
  width?: number;
  height?: number;
  className?: string;
}) {
  return (
    <Image
      src={logo}
      alt="Biomaxx"
      width={width ?? 32}
      height={height ?? 32}
      className={className}
    />
  );
}
