"use client";

import Image from "next/image";
import { useState } from "react";

function ImageWithFallback({ src, alt, sizes, small }: { src: string; alt: string; sizes: string; small?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (failed) return small ? <span className="dish-plate-mark" aria-hidden="true" /> : <span className="dish-plate-art" aria-hidden="true"><span /></span>;
  return <Image src={src} alt={alt} fill sizes={sizes} className="object-cover" onError={() => setFailed(true)} />;
}

export function DishImage({ src, alt = "", sizes, small = false }: { src: string; alt?: string; sizes: string; small?: boolean }) {
  return <ImageWithFallback key={src} src={src} alt={alt} sizes={sizes} small={small} />;
}
