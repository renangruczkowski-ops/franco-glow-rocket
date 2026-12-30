import { useState } from "react";
import { bannerImage } from "@/lib/banner-images";

type Props = { source: string; title: string; id: string; onReady: (id: string) => void };

export function HomeBannerImage({ source, title, id, onReady }: Props) {
  const [shown, setShown] = useState<{
    src: string;
    srcSet?: string;
    width?: number;
    height?: number;
    title: string;
  } | null>(null);
  const image = bannerImage(source);
  return (
    <>
      {shown && (
        <img
          {...shown}
          alt={shown.title}
          aria-hidden="true"
          sizes="(min-width: 1280px) 620px, (min-width: 1024px) 50vw, calc(100vw - 40px)"
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
      <img
        key={source}
        {...image}
        alt={title}
        sizes="(min-width: 1280px) 620px, (min-width: 1024px) 50vw, calc(100vw - 40px)"
        loading="eager"
        fetchPriority="high"
        decoding="async"
        onLoad={() => {
          setShown({ ...image, title });
          onReady(id);
        }}
        className="relative h-full w-full object-cover animate-in fade-in duration-1000 motion-reduce:animate-none"
      />
    </>
  );
}
