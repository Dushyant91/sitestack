import React from 'react';

interface TechIconProps {
  id: string;
  name: string;
  className?: string;
}

export const TechIcon: React.FC<TechIconProps> = ({ id, name, className = 'w-7 h-7' }) => {
  switch (id) {
    case 'react':
      return (
        <div className={`${className} rounded-lg bg-[#00d8ff]/15 dark:bg-[#00d8ff]/10 border border-[#00d8ff]/35 dark:border-[#00d8ff]/20 flex items-center justify-center text-[#0284c7] dark:text-[#00d8ff] font-bold text-xs`}>
          ⚛
        </div>
      );
    case 'nextjs':
      return (
        <div className={`${className} rounded-lg bg-zinc-900 dark:bg-black border border-zinc-700 dark:border-zinc-800 flex items-center justify-center text-white font-mono font-bold text-xs shadow-inner`}>
          N
        </div>
      );
    case 'vue':
      return (
        <div className={`${className} rounded-lg bg-[#42b883]/15 dark:bg-[#42b883]/10 border border-[#42b883]/30 dark:border-[#42b883]/20 flex items-center justify-center text-[#2f855a] dark:text-[#42b883] font-bold text-xs`}>
          V
        </div>
      );
    case 'angular':
      return (
        <div className={`${className} rounded-lg bg-[#dd0031]/10 border border-[#dd0031]/25 flex items-center justify-center text-[#c3002f] dark:text-[#dd0031] font-bold text-xs`}>
          A
        </div>
      );
    case 'wordpress':
      return (
        <div className={`${className} rounded-lg bg-[#21759b]/15 border border-[#21759b]/30 flex items-center justify-center text-[#21759b] dark:text-[#3897c2] font-bold text-xs`}>
          W
        </div>
      );
    case 'shopify':
      return (
        <div className={`${className} rounded-lg bg-[#95bf47]/20 dark:bg-[#95bf47]/15 border border-[#95bf47]/40 dark:border-[#95bf47]/30 flex items-center justify-center text-[#557a19] dark:text-[#95bf47] font-bold text-xs`}>
          S
        </div>
      );
    case 'webflow':
      return (
        <div className={`${className} rounded-lg bg-[#4353ff]/15 border border-[#4353ff]/30 flex items-center justify-center text-[#4353ff] dark:text-[#6b78ff] font-bold text-xs`}>
          W
        </div>
      );
    case 'wix':
      return (
        <div className={`${className} rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-100 font-bold text-xs`}>
          Wx
        </div>
      );
    case 'woocommerce':
      return (
        <div className={`${className} rounded-lg bg-[#96588a]/15 border border-[#96588a]/30 flex items-center justify-center text-[#7f4373] dark:text-[#b774aa] font-bold text-xs`}>
          Wc
        </div>
      );
    case 'stripe':
      return (
        <div className={`${className} rounded-lg bg-[#635bff]/15 border border-[#635bff]/30 flex items-center justify-center text-[#5046e5] dark:text-[#7a73ff] font-bold text-xs`}>
          S
        </div>
      );
    case 'razorpay':
      return (
        <div className={`${className} rounded-lg bg-[#0284c7]/15 dark:bg-[#0c2340]/40 border border-[#0284c7]/30 flex items-center justify-center text-[#0369a1] dark:text-[#38bdf8] font-bold text-xs`}>
          R
        </div>
      );
    case 'google-analytics':
      return (
        <div className={`${className} rounded-lg bg-[#e37400]/15 border border-[#e37400]/30 flex items-center justify-center text-[#c05600] dark:text-[#f59e0b] font-bold text-xs`}>
          GA
        </div>
      );
    case 'google-tag-manager':
      return (
        <div className={`${className} rounded-lg bg-[#246fdb]/15 border border-[#246fdb]/30 flex items-center justify-center text-[#1d5ec4] dark:text-[#4c8ef7] font-bold text-xs`}>
          GTM
        </div>
      );
    case 'hotjar':
      return (
        <div className={`${className} rounded-lg bg-[#fd3a5c]/15 border border-[#fd3a5c]/30 flex items-center justify-center text-[#d92145] dark:text-[#fd3a5c] font-bold text-xs`}>
          H
        </div>
      );
    case 'meta-pixel':
      return (
        <div className={`${className} rounded-lg bg-[#0081fb]/15 border border-[#0081fb]/30 flex items-center justify-center text-[#0064d1] dark:text-[#3b9eff] font-bold text-xs`}>
          M
        </div>
      );
    case 'hubspot':
      return (
        <div className={`${className} rounded-lg bg-[#ff7a59]/15 border border-[#ff7a59]/30 flex items-center justify-center text-[#d95232] dark:text-[#ff7a59] font-bold text-xs`}>
          HS
        </div>
      );
    case 'intercom':
      return (
        <div className={`${className} rounded-lg bg-[#1f8eed]/15 border border-[#1f8eed]/30 flex items-center justify-center text-[#0f70c7] dark:text-[#3ba0f5] font-bold text-xs`}>
          I
        </div>
      );
    case 'jquery':
      return (
        <div className={`${className} rounded-lg bg-[#0769ad]/15 border border-[#0769ad]/30 flex items-center justify-center text-[#0769ad] dark:text-[#3393d6] font-bold text-xs`}>
          jQ
        </div>
      );
    case 'bootstrap':
      return (
        <div className={`${className} rounded-lg bg-[#7952b3]/15 border border-[#7952b3]/30 flex items-center justify-center text-[#613d99] dark:text-[#9c78d4] font-bold text-xs`}>
          B
        </div>
      );
    case 'tailwindcss':
      return (
        <div className={`${className} rounded-lg bg-[#38bdf8]/15 border border-[#38bdf8]/35 dark:border-[#38bdf8]/30 flex items-center justify-center text-[#0284c7] dark:text-[#38bdf8] font-bold text-xs`}>
          ≈
        </div>
      );
    case 'cloudflare':
      return (
        <div className={`${className} rounded-lg bg-[#f38020]/15 border border-[#f38020]/30 flex items-center justify-center text-[#c95d06] dark:text-[#f38020] font-bold text-xs`}>
          CF
        </div>
      );
    case 'vercel':
      return (
        <div className={`${className} rounded-lg bg-zinc-900 border border-zinc-700 dark:border-zinc-800 flex items-center justify-center text-white font-bold text-xs`}>
          ▲
        </div>
      );
    case 'netlify':
      return (
        <div className={`${className} rounded-lg bg-[#00c7b7]/15 border border-[#00c7b7]/35 dark:border-[#00c7b7]/30 flex items-center justify-center text-[#00897d] dark:text-[#00c7b7] font-bold text-xs`}>
          ◆
        </div>
      );
    default:
      return (
        <div className={`${className} rounded-lg bg-zinc-100 border border-zinc-300 text-zinc-700 dark:bg-zinc-800 dark:border-zinc-700/60 dark:text-zinc-300 flex items-center justify-center font-bold text-xs`}>
          {name.charAt(0).toUpperCase()}
        </div>
      );
  }
};
