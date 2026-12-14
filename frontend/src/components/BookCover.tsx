"use client";

import React, { useState } from "react";
import Image from "next/image";
import { getSafeBookCover } from "@/lib/color";

interface BookCoverProps {
  seed: string;
  title: string;
  author?: string;
  callNumber?: string;
  year?: number;
  isbn?: string;
  coverColor?: string | null;
  size?: "sm" | "md" | "lg";
  priority?: boolean;
  className?: string;
}

const COVER_IMAGES = [
  "/covers/cover-1.jpg",
  "/covers/cover-2.jpg",
  "/covers/cover-3.jpg",
  "/covers/cover-4.jpg",
  "/covers/cover-5.jpg",
  "/covers/cover-6.jpg",
];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function BookCover({
  seed,
  title,
  author,
  callNumber,
  year,
  isbn,
  coverColor,
  size = "md",
  priority = false,
  className = "",
}: BookCoverProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const cover = getSafeBookCover(coverColor);
  const coverSrc = COVER_IMAGES[hashSeed(seed || title) % COVER_IMAGES.length];

  const sizeConfig = {
    sm: {
      box: "w-[82px] aspect-[2/3] rounded-lg",
      w: 164,
      h: 246,
      spine: "w-2",
      pad: "p-2 pl-3.5",
      call: "text-[9.5px]",
      title: "text-[11.5px] line-clamp-2",
      author: "hidden",
      footer: "text-[9.5px]",
    },
    md: {
      box: "w-full max-w-[196px] aspect-[2/3] rounded-xl",
      w: 392,
      h: 588,
      spine: "w-3",
      pad: "p-3.5 pl-5",
      call: "text-[11px]",
      title: "text-base line-clamp-3",
      author: "mt-1 text-xs line-clamp-1",
      footer: "text-[10.5px]",
    },
    lg: {
      box: "w-full max-w-[236px] aspect-[2/3] rounded-xl",
      w: 472,
      h: 708,
      spine: "w-3.5",
      pad: "p-4 pl-6",
      call: "text-xs",
      title: "text-lg line-clamp-3",
      author: "mt-1 text-xs line-clamp-2",
      footer: "text-[11px]",
    },
  }[size];

  return (
    <div
      className={`cover-frame relative flex shrink-0 flex-col justify-between overflow-hidden shadow-sm ${sizeConfig.box} ${className}`}
      style={{ backgroundColor: cover.bg, color: "#ffffff" }}
    >
      {!imgFailed ? (
        <Image
          src={coverSrc}
          alt={`Sampul buku ${title}`}
          width={sizeConfig.w}
          height={sizeConfig.h}
          priority={priority}
          fetchPriority={priority ? "high" : "auto"}
          onError={() => setImgFailed(true)}
          className="cover-zoom-img absolute inset-0 h-full w-full object-cover"
        />
      ) : null}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: imgFailed
            ? "none"
            : "linear-gradient(180deg, rgba(12,16,28,0.74) 0%, rgba(12,16,28,0.16) 36%, rgba(12,16,28,0.75) 66%, rgba(12,16,28,0.94) 100%)",
        }}
      />

      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 left-0 z-10 bg-black/28 ${sizeConfig.spine}`}
      />

      <span aria-hidden="true" className="cover-sheen" />

      <div
        className={`relative z-10 flex h-full flex-col justify-between ${sizeConfig.pad}`}
        style={{ color: imgFailed ? cover.fg : "#ffffff" }}
      >
        <span className={`font-callnum truncate font-semibold leading-tight opacity-95 ${sizeConfig.call}`}>
          {callNumber || "DLMS"}
        </span>

        <div>
          <p className={`font-display font-bold leading-snug ${sizeConfig.title}`}>{title}</p>
          {author ? (
            <p className={`opacity-90 ${sizeConfig.author}`}>{author}</p>
          ) : null}
          <p className={`font-callnum mt-1 truncate opacity-85 ${sizeConfig.footer}`}>
            {size === "sm" ? year || "" : isbn || year || ""}
          </p>
        </div>
      </div>
    </div>
  );
}
