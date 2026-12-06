import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown } from 'lucide-react';

function prefersReducedMotionNow(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function ScrollVideoHero() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const dismissedRef = useRef<boolean>(prefersReducedMotionNow());
  const prevBodyOverflowRef = useRef<string | null>(null);
  const unmountTimerRef = useRef<number | null>(null);

  const [isExiting, setIsExiting] = useState<boolean>(false);
  const [isDismissed, setIsDismissed] = useState<boolean>(() => prefersReducedMotionNow());

  const restoreBodyScroll = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (prevBodyOverflowRef.current !== null) {
      document.body.style.overflow = prevBodyOverflowRef.current;
      prevBodyOverflowRef.current = null;
    } else if (document.body.style.overflow === 'hidden') {
      document.body.style.overflow = '';
    }
  }, []);

  const dismissIntro = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;

    restoreBodyScroll();
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }

    setIsExiting(true);

    if (videoRef.current) {
      videoRef.current.pause();
    }

    unmountTimerRef.current = window.setTimeout(() => {
      setIsDismissed(true);
    }, 700);
  }, [restoreBodyScroll]);

  // Respect prefers-reduced-motion immediately
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) {
      dismissedRef.current = true;
      restoreBodyScroll();
      setIsDismissed(true);
      return;
    }
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        dismissedRef.current = true;
        restoreBodyScroll();
        setIsDismissed(true);
      }
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [restoreBodyScroll]);

  // Lock background scroll while intro is active and listen for scroll / swipe / key dismissal
  useEffect(() => {
    if (isDismissed || dismissedRef.current) return;

    prevBodyOverflowRef.current = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.scrollTo(0, 0);

    const video = videoRef.current;
    if (video) {
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // If autoplay is blocked by browser policy, leave skip/scroll controls active
        });
      }
    }

    const handleWheel = (event: WheelEvent) => {
      if (event.deltaY > 20) {
        dismissIntro();
      }
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length > 0) {
        touchStartYRef.current = event.touches[0].clientY;
      }
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (touchStartYRef.current === null || event.touches.length === 0) return;
      const currentY = event.touches[0].clientY;
      if (touchStartYRef.current - currentY > 30) {
        touchStartYRef.current = null;
        dismissIntro();
      }
    };

    const handleTouchEnd = () => {
      touchStartYRef.current = null;
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === 'ArrowDown' ||
        event.key === ' ' ||
        event.key === 'Spacebar' ||
        event.key === 'Escape'
      ) {
        if (event.key === 'ArrowDown' || event.key === ' ' || event.key === 'Spacebar') {
          event.preventDefault();
        }
        dismissIntro();
      }
    };

    window.addEventListener('wheel', handleWheel, { passive: true });
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('keydown', handleKeyDown);
      restoreBodyScroll();
    };
  }, [dismissIntro, isDismissed, restoreBodyScroll]);

  // Clear pending unmount timeout if component unmounts early
  useEffect(() => {
    return () => {
      if (unmountTimerRef.current !== null) {
        window.clearTimeout(unmountTimerRef.current);
      }
      restoreBodyScroll();
    };
  }, [restoreBodyScroll]);

  const handleTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    const bar = progressFillRef.current;
    if (!video || !bar || !Number.isFinite(video.duration) || video.duration <= 0) return;
    const ratio = Math.min(1, Math.max(0, video.currentTime / video.duration));
    bar.style.transform = `scaleX(${ratio})`;
  }, []);

  if (isDismissed) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="CareerPilot AI cinematic introduction"
      className={`fixed inset-0 z-50 h-dvh w-screen overflow-hidden bg-[#F5F0E8] transition-[opacity,transform] duration-700 ease-out ${
        isExiting ? 'pointer-events-none -translate-y-4 opacity-0' : 'translate-y-0 opacity-100'
      }`}
    >
      <video
        ref={videoRef}
        src="/videos/careerpilot-hero.mp4"
        poster="/videos/careerpilot-poster.jpg"
        autoPlay
        muted
        playsInline
        preload="auto"
        onEnded={dismissIntro}
        onTimeUpdate={handleTimeUpdate}
        onError={dismissIntro}
        className="h-full w-full origin-top-left scale-[1.08] object-cover object-center"
      />

      {/* Subtle Bottom Controls & Playback Progress */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col justify-end bg-gradient-to-t from-stone-950/35 via-stone-950/10 to-transparent pt-16">
        <div className="flex items-center justify-end px-4 pb-5 sm:px-8 sm:pb-7">
          <button
            type="button"
            onClick={dismissIntro}
            className="pointer-events-auto inline-flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-[#F5F0E8]/50 bg-[#F5F0E8]/85 px-4 py-2 text-xs font-semibold text-stone-900 shadow-md backdrop-blur-md transition-colors duration-200 hover:border-[#9E934E] hover:bg-[#F5F0E8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9E934E] sm:text-sm"
          >
            <span>Skip Intro</span>
            <ArrowDown className="h-4 w-4 text-[#5C5424]" aria-hidden="true" />
          </button>
        </div>

        {/* Minimal Full-Width Playback Progress Bar */}
        <div aria-hidden="true" className="h-1 w-full bg-[#F5F0E8]/30">
          <div
            ref={progressFillRef}
            className="h-full w-full origin-left scale-x-0 bg-[#9E934E] transition-transform duration-150 ease-linear"
          />
        </div>
      </div>
    </div>
  );
}

export default ScrollVideoHero;
