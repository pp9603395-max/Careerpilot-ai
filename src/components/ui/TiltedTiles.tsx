import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from '@phosphor-icons/react';
import { cn } from '../../utils/cn';
import softwareEngImg from '../../assets/images/career_software_eng_1796041408279.jpg';
import aiMlImg from '../../assets/images/career_ai_ml_1796041409920.jpg';
import dataAnalyticsImg from '../../assets/images/career_data_analytics_1796041408713.jpg';
import cloudDevopsImg from '../../assets/images/career_cloud_devops_1796041411195.jpg';
import cybersecurityImg from '../../assets/images/career_cybersecurity_1796041417471.jpg';
import designMobileImg from '../../assets/images/career_design_mobile_1796041411462.jpg';
import type { CareerCategory, CareerRole } from '../../types/career';

export interface TiltedTileItem {
  id: string;
  title: string;
  category: string;
  subtitle: string;
  image: string;
  href: string;
  accentClass: string;
}

const CATEGORY_ARTWORK: Record<CareerCategory, { image: string; accentClass: string }> = {
  'Software Engineering': { image: softwareEngImg, accentClass: 'text-indigo-300' },
  'AI & Machine Learning': { image: aiMlImg, accentClass: 'text-emerald-300' },
  'Data & Analytics': { image: dataAnalyticsImg, accentClass: 'text-sky-300' },
  'Cloud & Infrastructure': { image: cloudDevopsImg, accentClass: 'text-blue-300' },
  Cybersecurity: { image: cybersecurityImg, accentClass: 'text-amber-300' },
  'Design & Product': { image: designMobileImg, accentClass: 'text-violet-300' },
  'Mobile & Emerging Tech': { image: designMobileImg, accentClass: 'text-teal-300' },
};

export function mapCareersToTiltedTiles(careers: CareerRole[]): TiltedTileItem[] {
  return careers.map((career) => {
    const visual = CATEGORY_ARTWORK[career.category] || {
      image: softwareEngImg,
      accentClass: 'text-indigo-300',
    };
    return {
      id: career.careerId,
      title: career.title,
      category: career.category,
      subtitle: `${career.essentialSkills.length} core skills · ~${career.estimatedLearningDuration.typicalWeeksAt10Hrs} wks`,
      image: visual.image,
      href: `/careers/${career.careerId}`,
      accentClass: visual.accentClass,
    };
  });
}

interface TiltedTilesProps {
  items: TiltedTileItem[];
  className?: string;
  tiltAngleDeg?: number;
  columnCount?: number;
}

export function TiltedTiles({
  items,
  className,
  tiltAngleDeg = -11,
  columnCount = 4,
}: TiltedTilesProps) {
  const [paused, setPaused] = useState(false);

  const columns = useMemo(() => {
    const safeCols = Math.max(2, Math.min(4, columnCount));
    const buckets: TiltedTileItem[][] = Array.from({ length: safeCols }, () => []);
    items.forEach((item, idx) => {
      buckets[idx % safeCols].push(item);
    });
    return buckets;
  }, [items, columnCount]);

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border border-sidebar-line bg-sidebar',
        className
      )}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      aria-label="Interactive career paths gallery"
    >
      {/* Edge vignette masks */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 z-20 h-14 bg-gradient-to-b from-sidebar via-sidebar/75 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-16 bg-gradient-to-t from-sidebar via-sidebar/80 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 left-0 z-20 w-10 bg-gradient-to-r from-sidebar to-transparent sm:w-16"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 z-20 w-10 bg-gradient-to-l from-sidebar to-transparent sm:w-16"
        aria-hidden="true"
      />

      {/* Tilted Perspective Stage */}
      <div className="relative h-[clamp(420px,62vh,580px)] overflow-hidden">
        <div
          className="absolute -inset-x-6 -inset-y-16 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-4"
          style={{
            transform: `perspective(1200px) rotateX(10deg) rotateZ(${tiltAngleDeg}deg) scale(1.02)`,
            transformOrigin: 'center center',
          }}
        >
          {columns.map((colItems, colIdx) => {
            const reverse = colIdx % 2 === 1;
            const durationSec = 36 + colIdx * 5;
            const loopItems = [...colItems, ...colItems];

            return (
              <div
                key={colIdx}
                className={cn(
                  'flex flex-col gap-3.5 will-change-transform sm:gap-4',
                  colIdx === 2 && 'hidden sm:flex',
                  colIdx === 3 && 'hidden lg:flex',
                  reverse ? 'tilted-tiles-track-reverse' : 'tilted-tiles-track'
                )}
                style={{
                  animationDuration: `${durationSec}s`,
                  animationPlayState: paused ? 'paused' : 'running',
                }}
              >
                {loopItems.map((item, idx) => (
                  <Link
                    key={`${item.id}-${idx}`}
                    to={item.href}
                    tabIndex={idx >= colItems.length ? -1 : 0}
                    aria-hidden={idx >= colItems.length ? true : undefined}
                    className="group relative block aspect-[4/4.5] overflow-hidden rounded-xl border border-white/15 bg-sidebar-elevated transition-all duration-300 hover:z-10 hover:scale-[1.03] hover:border-primary focus-visible:z-10 focus-visible:border-primary"
                  >
                    <img
                      src={item.image}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
                    />
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-transparent"
                      aria-hidden="true"
                    />

                    <div className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-sidebar/80 text-white/85 transition-colors group-hover:border-primary group-hover:bg-primary group-hover:text-primary-fg">
                      <ArrowUpRight size={14} weight="bold" aria-hidden="true" />
                    </div>

                    <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4">
                      <p className={cn('text-[11px] font-semibold tracking-wide', item.accentClass)}>
                        {item.category}
                      </p>
                      <h3 className="mt-1 font-display text-sm font-bold leading-snug text-white sm:text-base">
                        {item.title}
                      </h3>
                      <p className="mt-1 font-mono text-[11px] text-slate-300 tabular-nums">
                        {item.subtitle}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}