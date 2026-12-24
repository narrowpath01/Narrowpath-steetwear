"use client";

import Link from "next/link";
import Image from "next/image";
import { getOptimizedCloudinaryUrl } from "@/lib/cloudinary";

const GENDER_CARDS = [
  {
    label: "MEN",
    href: "/?gender=men",
    alt: "Shop Men's Streetwear",
    image: getOptimizedCloudinaryUrl(
      "https://res.cloudinary.com/lhqxzevt/image/upload/v1790840467/porsche-model.png",
      { width: 800 }
    ),
  },
  {
    label: "WOMEN",
    href: "/?gender=women",
    alt: "Shop Women's Streetwear",
    image: getOptimizedCloudinaryUrl(
      "https://res.cloudinary.com/lhqxzevt/image/upload/v1790840672/women-sunflower-1.png",
      { width: 800 }
    ),
  },
] as const;

export default function HomeGateway() {
  return (
    <section className="relative w-full h-[100dvh] pt-20 md:pt-[76px] bg-black text-white overflow-hidden flex flex-col items-center justify-start select-none">
      {/* Subtle diagonal diamond grid texture matching Narrow Path black aesthetic */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 opacity-65"
        style={{
          backgroundImage:
            "repeating-linear-gradient(45deg, rgba(255,255,255,0.065) 0, rgba(255,255,255,0.065) 1px, transparent 1px, transparent 84px), repeating-linear-gradient(-45deg, rgba(255,255,255,0.065) 0, rgba(255,255,255,0.065) 1px, transparent 1px, transparent 84px)",
        }}
      />

      {/* Ambient studio glow behind cards + fade into solid black for seamless collage blend */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background:
            "radial-gradient(ellipse 65% 45% at 50% 38%, rgba(250, 204, 21, 0.11), rgba(255, 255, 255, 0.04) 45%, rgba(0, 0, 0, 0) 75%), linear-gradient(to bottom, transparent 40%, #000000 75%)",
        }}
      />

      {/* Centered Brand Wordmark + SHOP FOR */}
      <div className="relative z-20 flex flex-col items-center text-center mt-2 sm:mt-4 md:mt-5 px-4 shrink-0">
        <div className="flex items-center justify-center gap-2">
          <svg
            aria-hidden="true"
            className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300/90"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path d="M12 2L14.3 9.7L22 12L14.3 14.3L12 22L9.7 14.3L2 12L9.7 9.7L12 2Z" />
          </svg>
          <Image
            src="/logo-white.png"
            alt="Narrow Path"
            width={150}
            height={73}
            className="h-6 sm:h-7 md:h-8 w-auto object-contain mix-blend-screen"
            priority
          />
        </div>
        <h2 className="mt-1.5 sm:mt-2 text-2xl sm:text-3xl md:text-4xl lg:text-[42px] font-black uppercase tracking-[0.08em] text-white leading-none drop-shadow-[0_2px_12px_rgba(0,0,0,0.8)]">
          SHOP FOR
        </h2>
      </div>

      {/* Centered Side-by-Side MEN & WOMEN Cards */}
      <div className="relative z-20 mt-4 sm:mt-5 md:mt-6 flex items-stretch justify-center gap-3.5 sm:gap-6 md:gap-7 px-4 w-full max-w-3xl shrink-0">
        {GENDER_CARDS.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="group relative w-[43vw] max-w-[175px] sm:max-w-[215px] md:max-w-[235px] lg:max-w-[255px] aspect-[3/4] max-h-[41dvh] sm:max-h-[45dvh] rounded-xl sm:rounded-2xl overflow-hidden bg-[#ece6da] border border-white/30 shadow-[0_22px_55px_rgba(0,0,0,0.92)] transition-all duration-300 hover:-translate-y-1.5 hover:border-white/80 hover:shadow-[0_25px_65px_rgba(255,255,255,0.12)]"
          >
            <img
              src={card.image}
              alt={card.alt}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
            />
            <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/50 via-black/15 to-transparent pointer-events-none" />
            <div className="absolute bottom-2.5 sm:bottom-3 left-2.5 sm:left-3 right-2.5 sm:right-3 rounded-lg bg-gradient-to-b from-[#FFFFFF] via-[#F7F3EA] to-[#EAE2D0] border border-white/95 py-2 sm:py-2.5 text-center shadow-[0_6px_20px_rgba(0,0,0,0.45)] transition-all duration-300 group-hover:from-black group-hover:via-neutral-900 group-hover:to-black group-hover:border-white/40">
              <span className="block font-black uppercase tracking-[0.14em] text-xs sm:text-sm md:text-base text-black group-hover:text-white transition-colors duration-300">
                {card.label}
              </span>
            </div>
          </Link>
        ))}
      </div>

      {/* Bottom Panoramic Anime Collage spanning edge-to-edge */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center items-end overflow-hidden pb-16 md:pb-0">
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black to-transparent z-10"
        />
        <img
          src="/Home/Panoramic%20Anime%20Character%20Collage.png"
          alt="Narrow Path Anime & Streetwear Characters"
          loading="eager"
          fetchPriority="high"
          decoding="async"
          className="min-w-[600px] sm:min-w-0 w-full max-w-[1720px] h-auto object-bottom mx-auto"
        />
      </div>
    </section>
  );
}
