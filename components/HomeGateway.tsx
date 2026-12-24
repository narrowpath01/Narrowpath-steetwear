"use client";

import Link from "next/link";
import Image from "next/image";
import { getOptimizedCloudinaryUrl } from "@/lib/cloudinary";

const GENDER_CARDS = [
  {
    label: "MEN",
    href: "/shop?gender=men",
    alt: "Shop Men's Streetwear",
    image: getOptimizedCloudinaryUrl(
      "https://res.cloudinary.com/lhqxzevt/image/upload/v1790840467/porsche-model.png",
      { width: 800 }
    ),
  },
  {
    label: "WOMEN",
    href: "/shop?gender=women",
    alt: "Shop Women's Streetwear",
    image: getOptimizedCloudinaryUrl(
      "https://res.cloudinary.com/lhqxzevt/image/upload/v1790840677/women-year-of-dragon-1.png",
      { width: 800 }
    ),
  },
] as const;

export default function HomeGateway() {
  return (
    <section
      className="relative w-full h-[100dvh] pt-[74px] sm:pt-[80px] md:pt-[78px] text-[#171717] overflow-hidden flex flex-col items-center justify-start select-none"
      style={{
        background:
          "linear-gradient(180deg, #F6CE3E 0%, #FAD95E 28%, #FDE896 58%, #FFF7DB 84%, #FFFDF4 100%)",
      }}
    >
      {/* Subtle diagonal diamond grid texture matching sunny editorial studio */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 opacity-75"
        style={{
          backgroundImage:
            "repeating-linear-gradient(45deg, rgba(255,255,255,0.32) 0, rgba(255,255,255,0.32) 1.25px, transparent 1.25px, transparent 86px), repeating-linear-gradient(-45deg, rgba(255,255,255,0.32) 0, rgba(255,255,255,0.32) 1.25px, transparent 1.25px, transparent 86px)",
        }}
      />

      {/* Soft sunlight studio glow behind cards */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background:
            "radial-gradient(ellipse 68% 48% at 50% 34%, rgba(255, 255, 255, 0.5) 0%, rgba(254, 243, 199, 0.18) 50%, transparent 76%)",
        }}
      />

      {/* Centered Brand Wordmark + SHOP FOR */}
      <div className="relative z-20 flex flex-col items-center text-center mt-1 sm:mt-3 md:mt-4 px-4 shrink-0">
        <div className="flex items-center justify-center gap-2">
          <svg
            aria-hidden="true"
            className="w-4 h-4 sm:w-5 sm:h-5 text-[#C28400]/80"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path d="M12 2L14.3 9.7L22 12L14.3 14.3L12 22L9.7 14.3L2 12L9.7 9.7L12 2Z" />
          </svg>
          <Image
            src="/logo-black.png"
            alt="Narrow Path"
            width={150}
            height={73}
            className="h-6 sm:h-7 md:h-8 w-auto object-contain drop-shadow-[0_1px_0_rgba(255,255,255,0.45)]"
            priority
          />
        </div>
        <h2 className="mt-1.5 sm:mt-2 text-2xl sm:text-3xl md:text-4xl lg:text-[42px] font-black uppercase tracking-[0.06em] text-[#1A1A1A] leading-none drop-shadow-[0_1px_0_rgba(255,255,255,0.6)]">
          SHOP FOR
        </h2>
      </div>

      {/* Centered Side-by-Side MEN & WOMEN Cards */}
      <div className="relative z-20 mt-4 sm:mt-5 md:mt-5 flex items-stretch justify-center gap-3.5 sm:gap-6 md:gap-7 px-4 w-full max-w-3xl shrink-0">
        {GENDER_CARDS.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="group relative w-[43.5vw] max-w-[174px] sm:max-w-[215px] md:max-w-[225px] lg:max-w-[248px] aspect-[3/4] max-h-[38dvh] sm:max-h-[42dvh] md:max-h-[43dvh] rounded-xl sm:rounded-2xl overflow-hidden bg-[#ECE4D4] border-2 border-[#FFF9E3] ring-1 ring-[#B48313]/20 shadow-[0_14px_34px_rgba(120,82,10,0.18),0_2px_8px_rgba(0,0,0,0.06)] transition-all duration-300 hover:-translate-y-1.5 hover:border-white hover:ring-[#171717]/40 hover:shadow-[0_22px_48px_rgba(120,82,10,0.28)]"
          >
            <img
              src={card.image}
              alt={card.alt}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="w-full h-full object-cover object-top brightness-[1.03] contrast-[1.03] saturate-[1.05] transition-transform duration-500 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#291E08]/25 via-transparent to-[#FFF8DF]/10 pointer-events-none" />
            <div className="absolute bottom-2.5 sm:bottom-3 left-2.5 sm:left-3 right-2.5 sm:right-3 rounded-lg bg-gradient-to-b from-[#FFFDF7] via-[#FFF6D6] to-[#FCE588] border border-white/95 py-2 sm:py-2.5 text-center shadow-[0_4px_14px_rgba(102,70,8,0.2)] transition-all duration-300 group-hover:from-[#171717] group-hover:via-[#222222] group-hover:to-[#111111] group-hover:border-[#FACC15]/50">
              <span className="block font-black uppercase tracking-[0.14em] text-xs sm:text-sm md:text-base text-[#141414] group-hover:text-[#FACC15] transition-colors duration-300">
                {card.label}
              </span>
            </div>
          </Link>
        ))}
      </div>

      {/* Editorial Statement Lockup filling mobile center cleanly + sleek desktop badge */}
      <div className="relative z-20 mt-5 sm:mt-6 md:mt-3 flex flex-col items-center text-center px-4 shrink-0">
        <p className="md:hidden font-black uppercase tracking-[0.04em] leading-[1.04] text-[22px] sm:text-2xl text-[#1A1A1A]">
          WALK BY <span className="text-[#C88A00]">FAITH</span>
          <br />
          <span className="text-[#C88A00]">NOT BY</span> SIGHT
        </p>
        <p className="mt-1.5 md:hidden text-xs font-medium tracking-[0.03em] text-[#403824]">
          Homegrown Streetwear •{" "}
          <span className="font-bold text-[#171717]">240 GSM Heavyweight</span>
        </p>

        <div className="hidden md:inline-flex items-center gap-2 rounded-full bg-white/75 backdrop-blur-sm border border-amber-900/10 px-4 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#292211] shadow-[0_2px_10px_rgba(120,82,10,0.08)]">
          <span className="text-[#B47800]">Walk By Faith</span>
          <span aria-hidden="true" className="text-[#B47800]/50">•</span>
          <span>240 GSM Homegrown Streetwear</span>
        </div>
      </div>

      {/* Bottom Panoramic Anime Collage (transparent sky, anchored flush at bottom edge) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center items-end overflow-hidden pb-0">
        <img
          src="/Home/panoramic-collage-transparent.png"
          alt="Narrow Path Anime & Streetwear Characters"
          loading="eager"
          fetchPriority="high"
          decoding="async"
          className="min-w-[680px] sm:min-w-0 w-full max-w-[1720px] h-auto object-bottom mx-auto drop-shadow-[0_-4px_18px_rgba(120,82,10,0.12)]"
        />
      </div>
    </section>
  );
}
