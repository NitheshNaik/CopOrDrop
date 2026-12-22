import * as motion from "motion/react-client";
import { SystemStatus } from "@/components/system-status";

const fadeUp = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
};

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col px-6 py-16 sm:px-10 sm:py-24">
      <motion.header {...fadeUp} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
        <p className="text-xs font-medium uppercase tracking-[0.25em] text-muted-foreground">
          Personal Atelier · <span className="tabular-nums">Vol. 01</span>
        </p>
        <h1 className="mt-6 text-6xl font-light leading-[0.95] sm:text-8xl">
          Cop<span className="italic text-oxblood">or</span>Drop
        </h1>
        <p className="mt-6 max-w-md text-base leading-relaxed text-muted-foreground">
          A private wardrobe and stylist for Indian, Western and Indo-Western dressing — measured,
          weather-aware, and decided by the numbers first.
        </p>
      </motion.header>

      <motion.div
        className="mt-auto pt-20"
        {...fadeUp}
        transition={{ duration: 0.7, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
      >
        <SystemStatus />
      </motion.div>
    </main>
  );
}
